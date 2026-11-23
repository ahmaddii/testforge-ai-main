import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { supabase } from '../lib/supabase';
import { getAccessibleOwnerIds } from '../lib/access';
import { getUserMetadata } from './notifications';

const router = Router();

const inviteSchema = z.object({
  email: z.string().email(),
  role: z.enum(['Member', 'Manager']).default('Member'),
  project_id: z.string().uuid().optional().nullable(),
});

async function logTeamEvent(
  ownerId: string,
  actorUserId: string,
  actorFallbackEmail: string,
  title: string,
  message: string,
  type: 'info' | 'success' | 'warning' = 'info',
) {
  try {
    const meta = await getUserMetadata(actorUserId);
    const actorName = meta.name || actorFallbackEmail.split('@')[0] || 'Team Member';
    const actorEmail = meta.email || actorFallbackEmail || '';
    const actorTag = `<!--ACTOR:${JSON.stringify({
      actor_name: actorName,
      actor_email: actorEmail,
      actor_avatar: meta.avatar || '',
    })}-->`;

    await Promise.all([
      supabase.from('activity_logs').insert({
        action: `${actorName} ${message}`,
        category: 'Security',
        details: actorTag,
        user_id: ownerId,
        created_at: new Date().toISOString(),
      }),
      supabase.from('notifications').insert({
        title,
        message: JSON.stringify({
          text: `${actorName} ${message}`,
          actor_name: actorName,
          actor_avatar: meta.avatar || '',
          actor_email: actorEmail,
          actor_id: actorUserId,
          action: title,
        }),
        type,
        user_id: ownerId,
        read: false,
        created_at: new Date().toISOString(),
      }),
    ]);
  } catch (err) {
    console.warn('[Team Event Log] Non-blocking error:', err);
  }
}

async function canManageWorkspaceMember(userId: string, targetOwnerId: string): Promise<boolean> {
  if (targetOwnerId === userId) return true;
  const { data } = await supabase
    .from('team_members')
    .select('id')
    .eq('owner_id', targetOwnerId)
    .eq('member_id', userId)
    .eq('role', 'Manager')
    .eq('status', 'active')
    .limit(1)
    .maybeSingle();
  return Boolean(data?.id);
}

router.get('/', authenticate, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const email = (req.user?.email || '').trim().toLowerCase();
  const accessibleOwners = await getAccessibleOwnerIds(userId);
  const ownerFilter = accessibleOwners.join(',');

  const orClauses = [`owner_id.in.(${ownerFilter})`, `member_id.eq.${userId}`];
  if (email) orClauses.push(`email.ilike.${email}`);

  const { data, error } = await supabase
    .from('team_members')
    .select('*')
    .or(orClauses.join(','))
    .order('created_at', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });

  // Present one row per owner + email, keeping the newest row as the editable entry.
  const rows = Array.from(
    (data || []).reduce((members: Map<string, any>, row: any) => {
      const key = `${row.owner_id || ''}:${(row.email || '').trim().toLowerCase()}`;
      if (!members.has(key)) members.set(key, row);
      return members;
    }, new Map<string, any>()).values(),
  );

  // Enrich with owner metadata and member metadata
  const ownerIds = Array.from(new Set(rows.map((r: any) => r.owner_id).filter(Boolean)));
  const memberIds = Array.from(new Set(rows.map((r: any) => r.member_id).filter(Boolean)));
  const allUserIds = Array.from(new Set([...ownerIds, ...memberIds]));
  const userMetaById: Record<string, { email: string; name: string; avatar: string }> = {};

  await Promise.all(
    allUserIds.map(async (uid) => {
      const meta = await getUserMetadata(uid);
      userMetaById[uid] = meta;
    }),
  );

  // Enrich with project name if project_id exists
  const projectIds = Array.from(new Set(rows.map((r: any) => r.project_id).filter(Boolean)));
  const projectNameById: Record<string, string> = {};
  if (projectIds.length > 0) {
    const { data: projectRows } = await supabase.from('projects').select('id, name').in('id', projectIds);
    for (const p of projectRows || []) {
      projectNameById[p.id] = p.name;
    }
  }

  const enriched = rows.map((r: any) => {
    const ownerMeta = userMetaById[r.owner_id];
    const memberMeta = r.member_id ? userMetaById[r.member_id] : null;
    return {
      ...r,
      owner_email: ownerMeta?.email || null,
      member_name: memberMeta?.name || (r.email ? r.email.split('@')[0] : 'Team Member'),
      member_avatar: memberMeta?.avatar || null,
      project_name: r.project_id ? (projectNameById[r.project_id] || 'Specific Project') : 'All Projects',
    };
  });

  // Include synthetic "Owner" entry per workspace owner so colleagues see who owns the workspace.
  const syntheticOwners: any[] = [];
  for (const ownerId of ownerIds) {
    const ownerMeta = userMetaById[ownerId];
    const ownerEmail = ownerMeta?.email || null;
    if (!ownerEmail) continue;

    const hasOwnerRow = enriched.some((r: any) => r.owner_id === ownerId && r.email?.toLowerCase() === ownerEmail.toLowerCase());
    if (!hasOwnerRow) {
      syntheticOwners.push({
        id: `owner-${ownerId}`,
        owner_id: ownerId,
        member_id: ownerId,
        email: ownerEmail,
        member_name: ownerMeta?.name || ownerEmail.split('@')[0] || 'Workspace Owner',
        member_avatar: ownerMeta?.avatar || null,
        role: 'Owner',
        status: 'active',
        invited_by: ownerId,
        accepted_at: null,
        created_at: null,
        owner_email: ownerEmail,
        project_name: 'All Projects',
        synthetic: true,
      });
    }
  }

  res.json([...syntheticOwners, ...enriched]);
});

router.post('/invite', authenticate, async (req: Request, res: Response) => {
  try {
    const { email, role, project_id } = inviteSchema.parse(req.body);
    const callerId = req.user!.id;
    const callerEmail = (req.user?.email || '').trim().toLowerCase();
    const frontendUrl =
      (process.env.FRONTEND_URL || process.env.SITE_URL || 'http://localhost:8080').replace(/\/+$/, '');

    if (callerEmail === email.toLowerCase()) {
      return res.status(400).json({ error: 'You cannot invite yourself.' });
    }

    // Determine workspace owner target: caller as Owner, or caller as active Manager
    const { data: activeMembership, error: membershipErr } = await supabase
      .from('team_members')
      .select('id, owner_id, role')
      .eq('member_id', callerId)
      .eq('status', 'active')
      .limit(1)
      .maybeSingle();

    if (membershipErr) return res.status(500).json({ error: membershipErr.message });

    let targetOwnerId = callerId;
    if (activeMembership && activeMembership.owner_id !== callerId) {
      if (activeMembership.role !== 'Manager') {
        return res.status(403).json({ error: 'Only the workspace Owner or a QA Manager can invite team members.' });
      }
      targetOwnerId = activeMembership.owner_id;
    }

    const { data: existingMember, error: existingErr } = await supabase
      .from('team_members')
      .select('id, status')
      .eq('owner_id', targetOwnerId)
      .ilike('email', email.trim())
      .limit(1)
      .maybeSingle();

    if (existingErr) return res.status(500).json({ error: existingErr.message });
    if (existingMember) {
      return res.status(409).json({
        error: existingMember.status === 'pending'
          ? 'An invitation for this email is already pending.'
          : 'This person is already a member of the workspace.',
      });
    }

    const insertPayload: any = {
      owner_id: targetOwnerId,
      email: email.toLowerCase(),
      role,
      status: 'pending',
      invited_by: callerId,
    };
    if (project_id) {
      insertPayload.project_id = project_id;
    }

    let { data, error } = await supabase
      .from('team_members')
      .insert(insertPayload)
      .select()
      .single();

    if (error && error.message.includes('project_id')) {
      delete insertPayload.project_id;
      const retry = await supabase.from('team_members').insert(insertPayload).select().single();
      data = retry.data;
      error = retry.error;
    }

    if (error) return res.status(500).json({ error: error.message });

    // Invitation email through Supabase Auth (handles existing accounts gracefully)
    let emailSent = false;
    let alreadyRegistered = false;
    let emailError: string | null = null;
    try {
      const { error: inviteErr } = await (supabase.auth.admin as any).inviteUserByEmail(email, {
        data: { invited_workspace_owner: targetOwnerId },
        redirectTo: `${frontendUrl}/auth/callback?next=/set-password`,
      });
      if (inviteErr) {
        const msg = String(inviteErr.message || '').toLowerCase();
        if (msg.includes('already') && (msg.includes('registered') || msg.includes('exists'))) {
          alreadyRegistered = true;
        } else {
          emailError = inviteErr.message || 'Failed to send invite email';
        }
      } else {
        emailSent = true;
      }
    } catch (e: any) {
      const msg = String(e?.message || '').toLowerCase();
      if (msg.includes('already') && (msg.includes('registered') || msg.includes('exists'))) {
        alreadyRegistered = true;
      } else {
        emailError = e?.message || 'Failed to send invite email';
      }
    }

    void logTeamEvent(
      targetOwnerId,
      callerId,
      callerEmail,
      'Team Member Invited',
      `invited ${email.toLowerCase()} as ${role === 'Manager' ? 'QA Manager' : 'Employee'}`,
      'info',
    );

    res.status(201).json({
      ...data,
      email_sent: emailSent,
      already_registered: alreadyRegistered,
      email_error: emailError,
      invite_link: `${frontendUrl}/app/team`,
    });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: 'Failed to invite team member' });
  }
});

router.post('/:inviteId/accept', authenticate, async (req: Request, res: Response) => {
  const { inviteId } = req.params;
  const userId = req.user!.id;
  const userEmail = (req.user?.email || '').toLowerCase();

  const { data: invite, error: inviteErr } = await supabase
    .from('team_members')
    .select('*')
    .eq('id', inviteId)
    .single();

  if (inviteErr || !invite) return res.status(404).json({ error: 'Invite not found' });
  if ((invite.email || '').toLowerCase() !== userEmail) return res.status(403).json({ error: 'Invite email mismatch' });

  const { data, error } = await supabase
    .from('team_members')
    .update({ member_id: userId, status: 'active', accepted_at: new Date().toISOString() })
    .eq('id', inviteId)
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });

  void logTeamEvent(
    invite.owner_id,
    userId,
    userEmail,
    'Team Invite Accepted',
    `accepted the workspace invitation and joined the team`,
    'success',
  );

  res.json(data);
});

// PATCH /team/:id - Update member role or assigned project (Owner or active Manager)
router.patch('/:id', authenticate, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;
    const callerEmail = (req.user?.email || '').toLowerCase();
    const { role, project_id } = req.body;

    const { data: member, error: fetchErr } = await supabase
      .from('team_members')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchErr || !member) return res.status(404).json({ error: 'Team member not found' });

    const allowed =
      member.owner_id === userId ||
      member.invited_by === userId ||
      (await canManageWorkspaceMember(userId, member.owner_id));

    if (!allowed) {
      return res.status(403).json({ error: 'You do not have permission to modify this team member' });
    }

    const updatePayload: any = {};
    if (role && (role === 'Member' || role === 'Manager')) {
      updatePayload.role = role;
    }
    if (project_id !== undefined) {
      updatePayload.project_id = project_id || null;
    }

    let { data, error } = await supabase
      .from('team_members')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single();

    if (error && error.message.includes('project_id')) {
      delete updatePayload.project_id;
      const retry = await supabase.from('team_members').update(updatePayload).eq('id', id).select().single();
      data = retry.data;
      error = retry.error;
    }

    if (error) return res.status(500).json({ error: error.message });

    void logTeamEvent(
      member.owner_id,
      userId,
      callerEmail,
      'Team Access Updated',
      `updated workspace access settings for ${member.email}`,
      'info',
    );

    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to update team member' });
  }
});

// DELETE /team/:id - Revoke invitation or remove member from workspace
router.delete('/:id', authenticate, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;
    const callerEmail = (req.user?.email || '').toLowerCase();

    const { data: member, error: fetchErr } = await supabase
      .from('team_members')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchErr || !member) return res.status(404).json({ error: 'Team member not found' });

    const allowed =
      member.owner_id === userId ||
      member.invited_by === userId ||
      (await canManageWorkspaceMember(userId, member.owner_id));

    if (!allowed) {
      return res.status(403).json({ error: 'You do not have permission to remove this member' });
    }

    const { error } = await supabase
      .from('team_members')
      .delete()
      .eq('id', id);

    if (error) return res.status(500).json({ error: error.message });

    void logTeamEvent(
      member.owner_id,
      userId,
      callerEmail,
      'Team Member Removed',
      `removed ${member.email} from the workspace`,
      'warning',
    );

    res.json({ success: true, message: 'Team member removed from workspace' });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to remove team member' });
  }
});

export default router;
