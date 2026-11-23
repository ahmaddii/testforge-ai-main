import { Router, Request, Response } from 'express';
import { supabase } from '../lib/supabase';
import { authenticate } from '../middleware/auth';
import { getAccessibleOwnerIds, getPrimaryOwnerId, getProjectWithAccess } from '../lib/access';
import fs from 'fs';
import path from 'path';

const router = Router();

const fallbackDir = path.resolve(__dirname, '../../data');
const fallbackFile = path.join(fallbackDir, 'test_plans.json');
const metaFile = path.join(fallbackDir, 'test_plan_meta.json');

type TestPlanMeta = {
  test_case_ids?: string[];
  release_id?: string | null;
};

const getPlanMetaMap = (): Record<string, TestPlanMeta> => {
  try {
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    if (!fs.existsSync(metaFile)) return {};
    return JSON.parse(fs.readFileSync(metaFile, 'utf-8'));
  } catch {
    return {};
  }
};

const savePlanMetaMap = (map: Record<string, TestPlanMeta>) => {
  try {
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    fs.writeFileSync(metaFile, JSON.stringify(map, null, 2));
  } catch (err) {
    console.error('Failed to save test plan meta:', err);
  }
};

const attachPlanMeta = (plan: any, metaMap: Record<string, TestPlanMeta>) => {
  if (!plan) return plan;
  const meta = metaMap[plan.id] || {};
  return {
    ...plan,
    test_case_ids: Array.isArray(plan.test_case_ids) ? plan.test_case_ids : (meta.test_case_ids || []),
    release_id: plan.release_id ?? meta.release_id ?? null,
  };
};

const getFallbackTestPlans = () => {
  try {
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    if (!fs.existsSync(fallbackFile)) {
      const initialPlans: any[] = [];
      fs.writeFileSync(fallbackFile, JSON.stringify(initialPlans, null, 2));
      return initialPlans;
    }
    return JSON.parse(fs.readFileSync(fallbackFile, 'utf-8'));
  } catch {
    return [];
  }
};

const saveFallbackTestPlans = (plans: any[]) => {
  try {
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    fs.writeFileSync(fallbackFile, JSON.stringify(plans, null, 2));
  } catch (err) {
    console.error('Failed to save fallback test plans:', err);
  }
};

// GET /api/test-plans
router.get('/', authenticate, async (req: Request, res: Response) => {
  const ownerIds = await getAccessibleOwnerIds(req.user!.id);
  const metaMap = getPlanMetaMap();
  const { data, error } = await supabase
    .from('test_plans')
    .select('*')
    .in('user_id', ownerIds)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('SQL Error in GET /test-plans (Supabase):', error);
    const fallback = getFallbackTestPlans();
    return res.json(fallback.map((p: any) => attachPlanMeta(p, metaMap)));
  }

  res.json((data || []).map((p: any) => attachPlanMeta(p, metaMap)));
});

// POST /api/test-plans
router.post('/', authenticate, async (req: Request, res: Response) => {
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

  const testCaseIds: string[] = Array.isArray(req.body.test_case_ids) ? req.body.test_case_ids : [];
  const releaseId: string | null = req.body.release_id || req.body.target_release_id || null;

  const newPlan = {
    project_id: validProjectId,
    name: req.body.name || 'Core QA Plan',
    sprint: req.body.sprint || 'Sprint 1',
    start_date: req.body.start_date || new Date().toISOString().split('T')[0],
    end_date: req.body.end_date || new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    status: req.body.status || 'Planned',
    total_cases: testCaseIds.length,
    passed: req.body.passed ?? 0,
    failed: req.body.failed ?? 0,
    untested: testCaseIds.length,
    user_id: ownerId,
    created_at: new Date().toISOString()
  };

  const { data, error } = await supabase
    .from('test_plans')
    .insert(newPlan)
    .select()
    .single();

  if (error) {
    console.error('SQL Error in POST /test-plans (Supabase):', error);
    const plans = getFallbackTestPlans();
    const created = { id: `tp-${Date.now()}`, ...newPlan, test_case_ids: testCaseIds, release_id: releaseId };
    const metaMap = getPlanMetaMap();
    metaMap[created.id] = { test_case_ids: testCaseIds, release_id: releaseId };
    savePlanMetaMap(metaMap);
    saveFallbackTestPlans([created, ...plans]);
    return res.status(201).json(created);
  }

  const metaMap = getPlanMetaMap();
  metaMap[data.id] = { test_case_ids: testCaseIds, release_id: releaseId };
  savePlanMetaMap(metaMap);

  res.status(201).json(attachPlanMeta(data, metaMap));
});

// PATCH /api/test-plans/:id
router.patch('/:id', authenticate, async (req: Request, res: Response) => {
  const { id } = req.params;
  const metaMap = getPlanMetaMap();
  const currentMeta = metaMap[id] || {};
  let metaChanged = false;

  if (Array.isArray(req.body?.test_case_ids)) {
    currentMeta.test_case_ids = req.body.test_case_ids;
    metaChanged = true;
  }
  if (req.body?.release_id !== undefined || req.body?.target_release_id !== undefined) {
    currentMeta.release_id = (req.body.release_id ?? req.body.target_release_id) || null;
    metaChanged = true;
  }
  if (metaChanged) {
    metaMap[id] = currentMeta;
    savePlanMetaMap(metaMap);
  }

  const allowedDbFields = ['project_id', 'name', 'sprint', 'start_date', 'end_date', 'status', 'total_cases', 'passed', 'failed', 'untested'];
  const dbUpdates: Record<string, any> = {};
  for (const key of allowedDbFields) {
    if (req.body?.[key] !== undefined) {
      dbUpdates[key] = req.body[key];
    }
  }
  if (Array.isArray(req.body?.test_case_ids) && dbUpdates.total_cases === undefined) {
    dbUpdates.total_cases = req.body.test_case_ids.length;
  }

  if (Object.keys(dbUpdates).length === 0) {
    const { data, error } = await supabase
      .from('test_plans')
      .select('*')
      .eq('id', id)
      .single();
    if (error || !data) {
      const plans = getFallbackTestPlans();
      const target = plans.find((p: any) => p.id === id);
      return res.json(attachPlanMeta(target || { id }, metaMap));
    }
    return res.json(attachPlanMeta(data, metaMap));
  }

  const { data, error } = await supabase
    .from('test_plans')
    .update(dbUpdates)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    console.error('SQL Error in PATCH /test-plans (Supabase):', error);
    const plans = getFallbackTestPlans();
    const updated = plans.map((p: any) => p.id === id ? { ...p, ...dbUpdates } : p);
    saveFallbackTestPlans(updated);
    return res.json(attachPlanMeta(updated.find((p: any) => p.id === id) || { id, ...dbUpdates }, metaMap));
  }

  res.json(attachPlanMeta(data, metaMap));
});

// DELETE /api/test-plans/:id
router.delete('/:id', authenticate, async (req: Request, res: Response) => {
  const { id } = req.params;
  const metaMap = getPlanMetaMap();
  if (metaMap[id]) {
    delete metaMap[id];
    savePlanMetaMap(metaMap);
  }

  const { error } = await supabase
    .from('test_plans')
    .delete()
    .eq('id', id);

  if (error) {
    const plans = getFallbackTestPlans();
    const updated = plans.filter((p: any) => p.id !== id);
    saveFallbackTestPlans(updated);
    return res.json({ success: true });
  }

  res.json({ success: true });
});

export default router;
