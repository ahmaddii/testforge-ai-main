import { Router, Request, Response } from 'express';
import { supabase } from '../lib/supabase';
import { authenticate } from '../middleware/auth';
import { getAccessibleOwnerIds, getPrimaryOwnerId } from '../lib/access';

import { getUserMetadata } from './notifications';

const router = Router();

/**
 * GET /messages
 * Fetch team chat messages for the shared workspace
 */
router.get('/', authenticate, async (req: Request, res: Response) => {
  const ownerIds = await getAccessibleOwnerIds(req.user!.id);
  
  const { data, error } = await supabase
    .from('messages')
    .select(`
      id,
      content,
      user_id,
      created_at
    `)
    .in('workspace_owner_id', ownerIds)
    .order('created_at', { ascending: true })
    .limit(100);
  
  if (error) return res.status(500).json({ error: error.message });

  const rows = data || [];
  
  // Enrich with real user profile metadata (full_name, avatar_url, email)
  const userIds = Array.from(new Set(rows.map((r: any) => r.user_id)));
  const userMetaById: Record<string, { name: string; avatar: string; email: string }> = {};
  await Promise.all(
    userIds.map(async (uid) => {
      userMetaById[uid] = await getUserMetadata(uid);
    }),
  );

  const enriched = rows.map((r: any) => {
    const meta = userMetaById[r.user_id];
    return {
      ...r,
      profiles: {
        email: meta?.email || 'Team Member',
        full_name: meta?.name || meta?.email?.split('@')[0] || 'Team Member',
        avatar_url: meta?.avatar || '',
      },
    };
  });

  res.json(enriched);
});

/**
 * POST /messages
 * Send a new chat message to the shared workspace
 */
router.post('/', authenticate, async (req: Request, res: Response) => {
  try {
    const { content } = req.body;
    if (!content) return res.status(400).json({ error: 'Message content is required' });

    const workspaceOwnerId = await getPrimaryOwnerId(req.user!.id);

    const { data, error } = await supabase
      .from('messages')
      .insert({
        content,
        user_id: req.user!.id,
        workspace_owner_id: workspaceOwnerId
      })
      .select()
      .single();
    
    if (error) return res.status(500).json({ error: error.message });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to send message' });
  }
});

export default router;
