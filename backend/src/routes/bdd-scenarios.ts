import { Router, Request, Response } from 'express';
import { supabase } from '../lib/supabase';
import { authenticate } from '../middleware/auth';
import { getAccessibleOwnerIds, getPrimaryOwnerId, getProjectWithAccess } from '../lib/access';
import fs from 'fs';
import path from 'path';

const router = Router();

const dataDir = path.resolve(__dirname, '../../data');
const dataFile = path.join(dataDir, 'bdd_scenarios.json');

export interface BDDScenarioRecord {
  id: string;
  project_id: string | null;
  user_id: string;
  feature: string;
  title: string;
  gherkin: string;
  given?: string;
  when?: string;
  then?: string;
  priority: 'High' | 'Medium' | 'Low';
  status: 'Pending' | 'Passed' | 'Failed';
  approval_status: 'Draft' | 'Approved' | 'Rejected';
  created_at: string;
}

const readFallback = (): BDDScenarioRecord[] => {
  try {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    if (!fs.existsSync(dataFile)) {
      fs.writeFileSync(dataFile, JSON.stringify([], null, 2));
      return [];
    }
    return JSON.parse(fs.readFileSync(dataFile, 'utf-8'));
  } catch {
    return [];
  }
};

const writeFallback = (items: BDDScenarioRecord[]) => {
  try {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(dataFile, JSON.stringify(items, null, 2));
  } catch (err) {
    console.error('Failed to save fallback BDD scenarios:', err);
  }
};

const mapRowFromDb = (row: any): BDDScenarioRecord => ({
  id: row.id,
  project_id: row.project_id ?? null,
  user_id: row.user_id,
  feature: row.feature || 'General Feature',
  title: row.title || 'Untitled BDD Scenario',
  gherkin: row.gherkin || '',
  given: row.given_step ?? row.given ?? '',
  when: row.when_step ?? row.when ?? '',
  then: row.then_step ?? row.then ?? '',
  priority: ['High', 'Medium', 'Low'].includes(row.priority) ? row.priority : 'High',
  status: ['Pending', 'Passed', 'Failed'].includes(row.status) ? row.status : 'Pending',
  approval_status: ['Draft', 'Approved', 'Rejected'].includes(row.approval_status) ? row.approval_status : 'Draft',
  created_at: row.created_at || new Date().toISOString(),
});

// GET /api/bdd-scenarios
router.get('/', authenticate, async (req: Request, res: Response) => {
  const ownerIds = await getAccessibleOwnerIds(req.user!.id);
  const { data, error } = await supabase
    .from('bdd_scenarios')
    .select('*')
    .in('user_id', ownerIds)
    .order('created_at', { ascending: false });

  if (error) {
    // Table may not exist in Supabase yet — seamlessly use server-side JSON store
    const all = readFallback();
    const filtered = all.filter((s) => ownerIds.includes(s.user_id));
    return res.json(filtered);
  }

  res.json((data || []).map(mapRowFromDb));
});

// POST /api/bdd-scenarios
router.post('/', authenticate, async (req: Request, res: Response) => {
  let ownerId = await getPrimaryOwnerId(req.user!.id);
  let validProjectId: string | null = req.body?.project_id || null;
  if (validProjectId) {
    const { project } = await getProjectWithAccess(validProjectId, req.user!.id);
    if (project) {
      ownerId = project.user_id;
    }
  }

  const feature = req.body?.feature || 'General Feature';
  const title = req.body?.title || 'Untitled BDD Scenario';
  const given = req.body?.given || '';
  const when = req.body?.when || '';
  const then = req.body?.then || '';
  const gherkin =
    req.body?.gherkin ||
    `Feature: ${feature}\n  Scenario: ${title}\n    Given ${given || 'the system is ready'}\n    When ${when || 'the user performs an action'}\n    Then ${then || 'the expected outcome is observed'}`;

  const priority: 'High' | 'Medium' | 'Low' = ['High', 'Medium', 'Low'].includes(req.body?.priority)
    ? req.body.priority
    : 'High';
  const status: 'Pending' | 'Passed' | 'Failed' = ['Pending', 'Passed', 'Failed'].includes(req.body?.status)
    ? req.body.status
    : 'Pending';
  const approval_status: 'Draft' | 'Approved' | 'Rejected' = ['Draft', 'Approved', 'Rejected'].includes(
    req.body?.approval_status
  )
    ? req.body.approval_status
    : 'Draft';

  const dbRow = {
    project_id: validProjectId,
    user_id: ownerId,
    feature,
    title,
    gherkin,
    given_step: given,
    when_step: when,
    then_step: then,
    priority,
    status,
    approval_status,
    created_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('bdd_scenarios')
    .insert(dbRow)
    .select()
    .single();

  if (error) {
    const record: BDDScenarioRecord = {
      id: `bdd-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      project_id: validProjectId,
      user_id: ownerId,
      feature,
      title,
      gherkin,
      given,
      when,
      then,
      priority,
      status,
      approval_status,
      created_at: dbRow.created_at,
    };
    const all = readFallback();
    writeFallback([record, ...all]);
    return res.status(201).json(record);
  }

  res.status(201).json(mapRowFromDb(data));
});

// PATCH /api/bdd-scenarios/:id
router.patch('/:id', authenticate, async (req: Request, res: Response) => {
  const { id } = req.params;
  const ownerIds = await getAccessibleOwnerIds(req.user!.id);

  const dbUpdates: Record<string, any> = {};
  if (req.body?.feature !== undefined) dbUpdates.feature = req.body.feature;
  if (req.body?.title !== undefined) dbUpdates.title = req.body.title;
  if (req.body?.gherkin !== undefined) dbUpdates.gherkin = req.body.gherkin;
  if (req.body?.given !== undefined) dbUpdates.given_step = req.body.given;
  if (req.body?.when !== undefined) dbUpdates.when_step = req.body.when;
  if (req.body?.then !== undefined) dbUpdates.then_step = req.body.then;
  if (req.body?.priority !== undefined) dbUpdates.priority = req.body.priority;
  if (req.body?.status !== undefined) dbUpdates.status = req.body.status;
  if (req.body?.approval_status !== undefined) dbUpdates.approval_status = req.body.approval_status;

  const { data, error } = await supabase
    .from('bdd_scenarios')
    .update(dbUpdates)
    .eq('id', id)
    .in('user_id', ownerIds)
    .select()
    .single();

  if (error) {
    const all = readFallback();
    let updatedRecord: BDDScenarioRecord | null = null;
    const next: BDDScenarioRecord[] = all.map((s) => {
      if (s.id === id && ownerIds.includes(s.user_id)) {
        const merged: BDDScenarioRecord = { ...s, ...req.body, id: s.id, user_id: s.user_id };
        updatedRecord = merged;
        return merged;
      }
      return s;
    });
    if (!updatedRecord) {
      return res.status(404).json({ error: 'BDD scenario not found' });
    }
    writeFallback(next);
    return res.json(updatedRecord);
  }

  res.json(mapRowFromDb(data));
});

// DELETE /api/bdd-scenarios/:id
router.delete('/:id', authenticate, async (req: Request, res: Response) => {
  const { id } = req.params;
  const ownerIds = await getAccessibleOwnerIds(req.user!.id);

  const { error } = await supabase
    .from('bdd_scenarios')
    .delete()
    .eq('id', id)
    .in('user_id', ownerIds);

  if (error) {
    const all = readFallback();
    const next = all.filter((s) => !(s.id === id && ownerIds.includes(s.user_id)));
    writeFallback(next);
    return res.status(204).send();
  }

  res.status(204).send();
});

export default router;
