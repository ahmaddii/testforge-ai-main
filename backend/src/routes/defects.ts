import { Router, Request, Response } from 'express';
import { supabase } from '../lib/supabase';
import { authenticate } from '../middleware/auth';
import { getAccessibleOwnerIds, getProjectWithAccess, getPrimaryOwnerId } from '../lib/access';
import { SlackService } from '../services/slack';
import fs from 'fs';
import path from 'path';

const router = Router();

const fallbackDir = path.resolve(__dirname, '../../data');
const fallbackFile = path.join(fallbackDir, 'defects.json');
const metaFile = path.join(fallbackDir, 'defect_meta.json');

type DefectMeta = {
  assignee?: string | null;
  resolution_notes?: string | null;
  resolved_at?: string | null;
  evidence_urls?: string[];
};

const getDefectMetaMap = (): Record<string, DefectMeta> => {
  try {
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    if (!fs.existsSync(metaFile)) return {};
    return JSON.parse(fs.readFileSync(metaFile, 'utf-8'));
  } catch {
    return {};
  }
};

const saveDefectMetaMap = (map: Record<string, DefectMeta>) => {
  try {
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    fs.writeFileSync(metaFile, JSON.stringify(map, null, 2));
  } catch (err) {
    console.error('Failed to save defect meta:', err);
  }
};

const getFallbackDefects = () => {
  try {
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    if (!fs.existsSync(fallbackFile)) {
      const initialDefects: any[] = [];
      fs.writeFileSync(fallbackFile, JSON.stringify(initialDefects, null, 2));
      return initialDefects;
    }
    return JSON.parse(fs.readFileSync(fallbackFile, 'utf-8'));
  } catch {
    return [];
  }
};

const saveFallbackDefects = (defects: any[]) => {
  try {
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    fs.writeFileSync(fallbackFile, JSON.stringify(defects, null, 2));
  } catch (err) {
    console.error('Failed to save fallback defects:', err);
  }
};

const enrichDefect = (d: any, metaMap: Record<string, DefectMeta>) => {
  if (!d) return d;
  let reqId = d.requirement_id || null;
  let desc = d.description || '';
  const reqMatch = desc.match(/<!--REQ:(.*?)-->/);
  if (reqMatch) {
    reqId = reqMatch[1];
    desc = desc.replace(reqMatch[0], '').trim();
  }
  const meta = metaMap[d.id] || {};
  return {
    ...d,
    requirement_id: reqId,
    description: desc,
    assignee: d.assignee ?? meta.assignee ?? null,
    resolution_notes: d.resolution_notes ?? meta.resolution_notes ?? '',
    resolved_at: d.resolved_at ?? meta.resolved_at ?? null,
    evidence_urls: Array.isArray(d.evidence_urls) && d.evidence_urls.length > 0
      ? d.evidence_urls
      : (meta.evidence_urls || []),
  };
};

/**
 * GET /defects
 */
router.get('/', authenticate, async (req: Request, res: Response) => {
  const ownerIds = await getAccessibleOwnerIds(req.user!.id);
  const metaMap = getDefectMetaMap();
  const { data, error } = await supabase
    .from('defects')
    .select('*')
    .in('user_id', ownerIds)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('SQL Error in GET /defects (Supabase):', error);
    const fallback = getFallbackDefects();
    return res.json(fallback.map((d: any) => enrichDefect(d, metaMap)));
  }

  res.json((data || []).map((d: any) => enrichDefect(d, metaMap)));
});

/**
 * POST /defects
 */
router.post('/', authenticate, async (req: Request, res: Response) => {
  const {
    test_case_id,
    requirement_id,
    title,
    description,
    severity,
    status,
    assignee,
    resolution_notes,
    evidence_urls,
  } = req.body;

  let ownerId = await getPrimaryOwnerId(req.user!.id);
  let validProjectId = req.body.project_id;
  if (validProjectId) {
    const { project } = await getProjectWithAccess(validProjectId, req.user!.id);
    if (project) {
      ownerId = project.user_id;
    } else {
      validProjectId = null;
    }
  }

  let finalDesc = description || '';
  if (requirement_id) {
    finalDesc += `\n\n<!--REQ:${requirement_id}-->`;
  }

  const normalizedEvidence: string[] = Array.isArray(evidence_urls)
    ? evidence_urls.filter((u) => typeof u === 'string' && u.trim().length > 0)
    : [];

  const resolvedAt =
    status === 'Fixed' || status === 'Closed' ? new Date().toISOString() : null;

  const baseDefect = {
    project_id: validProjectId,
    test_case_id: test_case_id || null,
    title: title || 'New Defect',
    description: finalDesc,
    severity: severity || 'Major',
    status: status || 'Open',
    user_id: ownerId,
    created_at: new Date().toISOString(),
  };

  // Try inserting with extended columns first (if SQL migration was applied)
  const fullPayload = {
    ...baseDefect,
    assignee: assignee || null,
    resolution_notes: resolution_notes || null,
    resolved_at: resolvedAt,
    evidence_urls: normalizedEvidence,
  };

  let inserted: any = null;
  let insertErr: any = null;

  const firstAttempt = await supabase.from('defects').insert(fullPayload).select().single();
  if (!firstAttempt.error && firstAttempt.data) {
    inserted = firstAttempt.data;
  } else {
    // Retry with base columns so it never fails if extended columns haven't been migrated yet
    const secondAttempt = await supabase.from('defects').insert(baseDefect).select().single();
    inserted = secondAttempt.data;
    insertErr = secondAttempt.error;
  }

  const metaMap = getDefectMetaMap();

  if (insertErr || !inserted) {
    console.error('SQL Error in POST /defects (Supabase):', insertErr);
    const defects = getFallbackDefects();
    const created = {
      id: `defect-${Date.now()}`,
      ...fullPayload,
    };
    metaMap[created.id] = {
      assignee: assignee || null,
      resolution_notes: resolution_notes || '',
      resolved_at: resolvedAt,
      evidence_urls: normalizedEvidence,
    };
    saveDefectMetaMap(metaMap);
    saveFallbackDefects([created, ...defects]);
    return res.status(201).json(enrichDefect(created, metaMap));
  }

  metaMap[inserted.id] = {
    assignee: assignee || null,
    resolution_notes: resolution_notes || '',
    resolved_at: resolvedAt,
    evidence_urls: normalizedEvidence,
  };
  saveDefectMetaMap(metaMap);

  res.status(201).json(enrichDefect(inserted, metaMap));

  if (validProjectId) {
    getProjectWithAccess(validProjectId, req.user!.id).then(({ project }) => {
      if (project?.slack_webhook_url) {
        SlackService.notifyDefectReported(
          project.slack_webhook_url,
          project.name,
          title,
          severity
        ).catch((err) => console.error('Slack Notify Error:', err));
      }
    });
  }
});

/**
 * PATCH /defects/:id
 */
router.patch('/:id', authenticate, async (req: Request, res: Response) => {
  const { id } = req.params;
  const ownerIds = await getAccessibleOwnerIds(req.user!.id);

  const metaMap = getDefectMetaMap();
  const prevMeta = metaMap[id] || {};
  const nextMeta: DefectMeta = { ...prevMeta };
  let metaChanged = false;

  if (req.body?.assignee !== undefined) {
    nextMeta.assignee = req.body.assignee || null;
    metaChanged = true;
  }
  if (req.body?.resolution_notes !== undefined) {
    nextMeta.resolution_notes = req.body.resolution_notes || '';
    metaChanged = true;
  }
  if (Array.isArray(req.body?.evidence_urls)) {
    nextMeta.evidence_urls = req.body.evidence_urls;
    metaChanged = true;
  }
  if (req.body?.status === 'Fixed' || req.body?.status === 'Closed') {
    nextMeta.resolved_at = req.body.resolved_at || prevMeta.resolved_at || new Date().toISOString();
    metaChanged = true;
  } else if (req.body?.status === 'Open' || req.body?.status === 'In Progress') {
    nextMeta.resolved_at = null;
    metaChanged = true;
  }

  if (metaChanged) {
    metaMap[id] = nextMeta;
    saveDefectMetaMap(metaMap);
  }

  const baseUpdates: Record<string, any> = {};
  if (req.body?.title !== undefined) baseUpdates.title = req.body.title;
  if (req.body?.description !== undefined) baseUpdates.description = req.body.description;
  if (req.body?.severity !== undefined) baseUpdates.severity = req.body.severity;
  if (req.body?.status !== undefined) baseUpdates.status = req.body.status;

  const fullUpdates: Record<string, any> = {
    ...baseUpdates,
    ...(req.body?.assignee !== undefined ? { assignee: nextMeta.assignee } : {}),
    ...(req.body?.resolution_notes !== undefined ? { resolution_notes: nextMeta.resolution_notes } : {}),
    ...(Array.isArray(req.body?.evidence_urls) ? { evidence_urls: nextMeta.evidence_urls } : {}),
    ...(req.body?.status !== undefined ? { resolved_at: nextMeta.resolved_at } : {}),
  };

  let updatedData: any = null;
  let updateErr: any = null;

  if (Object.keys(fullUpdates).length > 0) {
    const firstAttempt = await supabase
      .from('defects')
      .update(fullUpdates)
      .eq('id', id)
      .in('user_id', ownerIds)
      .select()
      .single();

    if (!firstAttempt.error && firstAttempt.data) {
      updatedData = firstAttempt.data;
    } else if (Object.keys(baseUpdates).length > 0) {
      const secondAttempt = await supabase
        .from('defects')
        .update(baseUpdates)
        .eq('id', id)
        .in('user_id', ownerIds)
        .select()
        .single();
      updatedData = secondAttempt.data;
      updateErr = secondAttempt.error;
    } else {
      const fetchCurrent = await supabase
        .from('defects')
        .select('*')
        .eq('id', id)
        .in('user_id', ownerIds)
        .single();
      updatedData = fetchCurrent.data;
      updateErr = fetchCurrent.error;
    }
  } else {
    const fetchCurrent = await supabase
      .from('defects')
      .select('*')
      .eq('id', id)
      .in('user_id', ownerIds)
      .single();
    updatedData = fetchCurrent.data;
    updateErr = fetchCurrent.error;
  }

  if (updateErr || !updatedData) {
    const defects = getFallbackDefects();
    const updated = defects.map((d: any) => (d.id === id ? { ...d, ...fullUpdates } : d));
    saveFallbackDefects(updated);
    const target = updated.find((d: any) => d.id === id);
    return res.json(enrichDefect(target || { id, ...fullUpdates }, metaMap));
  }

  res.json(enrichDefect(updatedData, metaMap));
});

/**
 * DELETE /defects/:id
 */
router.delete('/:id', authenticate, async (req: Request, res: Response) => {
  const { id } = req.params;
  const ownerIds = await getAccessibleOwnerIds(req.user!.id);

  const metaMap = getDefectMetaMap();
  if (metaMap[id]) {
    delete metaMap[id];
    saveDefectMetaMap(metaMap);
  }

  const { error } = await supabase
    .from('defects')
    .delete()
    .eq('id', id)
    .in('user_id', ownerIds);

  if (error) {
    const defects = getFallbackDefects();
    const updated = defects.filter((d: any) => d.id !== id);
    saveFallbackDefects(updated);
    return res.json({ message: 'Defect deleted' });
  }
  res.json({ message: 'Defect deleted' });
});

export default router;
