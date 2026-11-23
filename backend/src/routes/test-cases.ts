import { Router, Request, Response } from 'express';
import { supabase } from '../lib/supabase';
import { authenticate } from '../middleware/auth';
import { getAccessibleOwnerIds, getProjectWithAccess, getPrimaryOwnerId } from '../lib/access';
import { normalizeTestType, normalizeTestPriority } from './generate';
import fs from 'fs';
import path from 'path';

const router = Router();

const fallbackDir = path.resolve(__dirname, '../../data');
const fallbackFile = path.join(fallbackDir, 'test_cases.json');
const metaFile = path.join(fallbackDir, 'test_case_meta.json');

type TestCaseMeta = {
  approval_status?: 'Draft' | 'Approved' | 'Rejected';
};

const getTestCaseMetaMap = (): Record<string, TestCaseMeta> => {
  try {
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    if (!fs.existsSync(metaFile)) return {};
    return JSON.parse(fs.readFileSync(metaFile, 'utf-8'));
  } catch {
    return {};
  }
};

const saveTestCaseMetaMap = (map: Record<string, TestCaseMeta>) => {
  try {
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    fs.writeFileSync(metaFile, JSON.stringify(map, null, 2));
  } catch (err) {
    console.error('Failed to save test case meta:', err);
  }
};

const normalizeApprovalStatus = (val: any): 'Draft' | 'Approved' | 'Rejected' => {
  if (val === 'Approved' || val === 'Rejected' || val === 'Draft') return val;
  return 'Draft';
};

const attachMeta = (row: any, metaMap: Record<string, TestCaseMeta>) => {
  if (!row) return row;
  const meta = metaMap[row.id];
  return {
    ...row,
    approval_status: normalizeApprovalStatus(row.approval_status || meta?.approval_status),
  };
};

const getFallbackTestCases = () => {
  try {
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    if (!fs.existsSync(fallbackFile)) {
      const initial: any[] = [];
      fs.writeFileSync(fallbackFile, JSON.stringify(initial, null, 2));
      return initial;
    }
    return JSON.parse(fs.readFileSync(fallbackFile, 'utf-8'));
  } catch {
    return [];
  }
};

const saveFallbackTestCases = (cases: any[]) => {
  try {
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    fs.writeFileSync(fallbackFile, JSON.stringify(cases, null, 2));
  } catch (err) {
    console.error('Failed to save fallback test cases:', err);
  }
};

// Get all test cases accessible to the user
router.get('/', authenticate, async (req: Request, res: Response) => {
  const ownerIds = await getAccessibleOwnerIds(req.user!.id);
  const metaMap = getTestCaseMetaMap();
  const { data, error } = await supabase
    .from('test_cases')
    .select('*')
    .in('user_id', ownerIds)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('SQL Error in GET /test-cases (Supabase):', error);
    const fallback = getFallbackTestCases();
    return res.json(fallback.map((r: any) => attachMeta(r, metaMap)));
  }
  res.json((data || []).map((r: any) => attachMeta(r, metaMap)));
});

// Get test cases for a project
router.get('/:projectId', authenticate, async (req: Request, res: Response) => {
  const { projectId } = req.params;
  const ownerIds = await getAccessibleOwnerIds(req.user!.id);
  const metaMap = getTestCaseMetaMap();
  const { data, error } = await supabase
    .from('test_cases')
    .select('*')
    .eq('project_id', projectId)
    .in('user_id', ownerIds)
    .order('created_at', { ascending: false });

  if (error) {
    const fallback = getFallbackTestCases();
    const filtered = fallback.filter((t: any) => t.project_id === projectId);
    return res.json(filtered.map((r: any) => attachMeta(r, metaMap)));
  }
  res.json((data || []).map((r: any) => attachMeta(r, metaMap)));
});

// Update a test case (e.g. status, priority, BDD steps, approval_status)
router.patch('/:id', authenticate, async (req: Request, res: Response) => {
  const { id } = req.params;
  const ownerIds = await getAccessibleOwnerIds(req.user!.id);

  // Persist approval_status in server-side meta store so it never fails if DB column doesn't exist
  const metaMap = getTestCaseMetaMap();
  let updatedApproval: 'Draft' | 'Approved' | 'Rejected' | undefined;
  if (req.body?.approval_status !== undefined) {
    updatedApproval = normalizeApprovalStatus(req.body.approval_status);
    metaMap[id] = { ...(metaMap[id] || {}), approval_status: updatedApproval };
    saveTestCaseMetaMap(metaMap);
  }

  // Only send valid Supabase test_cases columns to avoid schema errors
  const allowedDbFields = ['project_id', 'module', 'title', 'steps', 'expected', 'type', 'priority', 'status'];
  const dbUpdates: Record<string, any> = {};
  for (const key of allowedDbFields) {
    if (req.body?.[key] !== undefined) {
      dbUpdates[key] = req.body[key];
    }
  }
  if (dbUpdates.type !== undefined) {
    dbUpdates.type = normalizeTestType(dbUpdates.type, dbUpdates.title, dbUpdates.expected);
  }
  if (dbUpdates.priority !== undefined) {
    dbUpdates.priority = normalizeTestPriority(dbUpdates.priority);
  }

  // If only approval_status was updated, fetch the current row from Supabase and return merged
  if (Object.keys(dbUpdates).length === 0) {
    const { data, error } = await supabase
      .from('test_cases')
      .select('*')
      .eq('id', id)
      .in('user_id', ownerIds)
      .single();

    if (error || !data) {
      const fallback = getFallbackTestCases();
      const updated = fallback.map((t: any) =>
        t.id === id ? { ...t, approval_status: updatedApproval ?? t.approval_status } : t
      );
      saveFallbackTestCases(updated);
      const target = updated.find((t: any) => t.id === id);
      return res.json(attachMeta(target || { id, ...req.body }, metaMap));
    }
    return res.json(attachMeta(data, metaMap));
  }

  const { data, error } = await supabase
    .from('test_cases')
    .update(dbUpdates)
    .eq('id', id)
    .in('user_id', ownerIds)
    .select()
    .single();

  if (error) {
    console.error('SQL Error in PATCH /test-cases (Supabase):', error);
    const fallback = getFallbackTestCases();
    const updated = fallback.map((t: any) => t.id === id ? { ...t, ...dbUpdates, ...(updatedApproval ? { approval_status: updatedApproval } : {}) } : t);
    saveFallbackTestCases(updated);
    const target = updated.find((t: any) => t.id === id);
    return res.json(attachMeta(target || { id, ...dbUpdates }, metaMap));
  }
  res.json(attachMeta(data, metaMap));
});

// Delete a test case
router.delete('/:id', authenticate, async (req: Request, res: Response) => {
  const { id } = req.params;
  const ownerIds = await getAccessibleOwnerIds(req.user!.id);

  // Clean up meta
  const metaMap = getTestCaseMetaMap();
  if (metaMap[id]) {
    delete metaMap[id];
    saveTestCaseMetaMap(metaMap);
  }

  const { error } = await supabase
    .from('test_cases')
    .delete()
    .eq('id', id)
    .in('user_id', ownerIds);

  if (error) {
    const fallback = getFallbackTestCases();
    const updated = fallback.filter((t: any) => t.id !== id);
    saveFallbackTestCases(updated);
    return res.status(204).send();
  }
  res.status(204).send();
});

// Create a test case
router.post('/', authenticate, async (req: Request, res: Response) => {
  let ownerId = await getPrimaryOwnerId(req.user!.id);
  let validProjectId = req.body?.project_id;
  if (validProjectId) {
    const { project } = await getProjectWithAccess(validProjectId, req.user!.id);
    if (project) {
      ownerId = project.user_id;
    } else {
      validProjectId = null;
    }
  }

  const approvalStatus = normalizeApprovalStatus(req.body?.approval_status);

  // Clean DB payload (omit non-UUID temporary IDs & non-schema fields so Supabase insert always succeeds)
  const dbCase: Record<string, any> = {
    project_id: validProjectId,
    user_id: ownerId,
    module: req.body?.module || 'General',
    title: req.body?.title || 'Untitled test case',
    steps: Array.isArray(req.body?.steps) ? req.body.steps.join('\n') : (req.body?.steps || ''),
    expected: req.body?.expected || '',
    type: normalizeTestType(req.body?.type, req.body?.title, req.body?.expected),
    priority: normalizeTestPriority(req.body?.priority),
    status: (req.body?.status === 'Passed' || req.body?.status === 'Failed') ? req.body.status : 'Pending',
    created_at: req.body?.created_at || new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('test_cases')
    .insert(dbCase)
    .select()
    .single();

  if (error) {
    console.error('SQL Error in POST /test-cases (Supabase):', error);
    const fallbackCase = {
      id: `tc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ...dbCase,
      approval_status: approvalStatus,
    };
    const metaMap = getTestCaseMetaMap();
    metaMap[fallbackCase.id] = { approval_status: approvalStatus };
    saveTestCaseMetaMap(metaMap);
    const fallback = getFallbackTestCases();
    saveFallbackTestCases([fallbackCase, ...fallback]);
    return res.status(201).json(fallbackCase);
  }

  // Persist approval_status in meta map keyed by the real Supabase UUID
  const metaMap = getTestCaseMetaMap();
  metaMap[data.id] = { approval_status: approvalStatus };
  saveTestCaseMetaMap(metaMap);

  res.status(201).json(attachMeta(data, metaMap));
});

export default router;
