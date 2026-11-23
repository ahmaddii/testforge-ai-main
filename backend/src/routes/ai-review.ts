import { Router, Request, Response } from 'express';
import { supabase } from '../lib/supabase';
import { authenticate } from '../middleware/auth';
import { getAccessibleOwnerIds, getProjectWithAccess } from '../lib/access';
import { reviewAndOptimizeTestCases } from '../services/gemini';
import fs from 'fs';
import path from 'path';

const router = Router();

const fallbackDir = path.resolve(__dirname, '../../data');
const fallbackFile = path.join(fallbackDir, 'ai_reviews.json');

const getFallbackReviews = (): any[] => {
  try {
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    if (!fs.existsSync(fallbackFile)) {
      fs.writeFileSync(fallbackFile, JSON.stringify([], null, 2));
      return [];
    }
    return JSON.parse(fs.readFileSync(fallbackFile, 'utf-8'));
  } catch {
    return [];
  }
};

const saveFallbackReviews = (items: any[]) => {
  try {
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    fs.writeFileSync(fallbackFile, JSON.stringify(items, null, 2));
  } catch (err) {
    console.error('Failed to save fallback AI reviews:', err);
  }
};

/** Deterministic token-overlap duplicate detection to supplement Gemini */
function detectLocalDuplicates(testCases: any[]) {
  const tokenize = (s: string) =>
    new Set(
      (s || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2)
    );

  const pairs: Array<{
    primary_id: string;
    primary_title: string;
    duplicate_id: string;
    duplicate_title: string;
    similarity: number;
    reason: string;
  }> = [];

  for (let i = 0; i < testCases.length; i++) {
    for (let j = i + 1; j < testCases.length; j++) {
      const a = testCases[i];
      const b = testCases[j];
      const setA = tokenize(`${a.title} ${a.expected}`);
      const setB = tokenize(`${b.title} ${b.expected}`);
      if (setA.size === 0 || setB.size === 0) continue;
      let intersection = 0;
      setA.forEach((w) => {
        if (setB.has(w)) intersection++;
      });
      const union = new Set([...setA, ...setB]).size;
      const sim = Math.round((intersection / union) * 100);
      if (sim >= 65) {
        pairs.push({
          primary_id: a.id,
          primary_title: a.title,
          duplicate_id: b.id,
          duplicate_title: b.title,
          similarity: sim,
          reason: `High lexical overlap (${sim}%) in scenario title and expected outcome.`,
        });
      }
    }
  }
  return pairs;
}

// GET /api/ai-review — list saved reviews
router.get('/', authenticate, async (req: Request, res: Response) => {
  const ownerIds = await getAccessibleOwnerIds(req.user!.id);
  const { data, error } = await supabase
    .from('ai_reviews')
    .select('*')
    .in('user_id', ownerIds)
    .order('created_at', { ascending: false });

  if (error) {
    const fallback = getFallbackReviews();
    return res.json(fallback.filter((r) => ownerIds.includes(r.user_id)));
  }

  res.json(data || []);
});

// POST /api/ai-review/analyze — run full Gemini AI review on a project's test cases
router.post('/analyze', authenticate, async (req: Request, res: Response) => {
  try {
    const { project_id: projectId } = req.body;
    if (!projectId) {
      return res.status(400).json({ error: 'project_id is required' });
    }

    const { project } = await getProjectWithAccess(projectId, req.user!.id);
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const ownerId = project.user_id;

    // Fetch project's test cases and requirements
    const [{ data: tcData }, { data: reqData }] = await Promise.all([
      supabase.from('test_cases').select('*').eq('project_id', projectId).eq('user_id', ownerId),
      supabase.from('requirements').select('*').eq('project_id', projectId).eq('user_id', ownerId),
    ]);

    const testCases = tcData || [];
    const requirements = reqData || [];

    if (testCases.length === 0 && requirements.length === 0) {
      return res.status(400).json({
        error: 'Add at least one requirement or test case to this project before running AI Review.',
      });
    }

    const aiResult = await reviewAndOptimizeTestCases({
      projectName: project.name,
      requirements,
      testCases,
    });

    // Merge any deterministic duplicates Gemini didn't already list
    const localDups = detectLocalDuplicates(testCases);
    const mergedDups = [...aiResult.duplicates];
    for (const ld of localDups) {
      const exists = mergedDups.some(
        (d) =>
          (d.primary_id === ld.primary_id && d.duplicate_id === ld.duplicate_id) ||
          (d.primary_id === ld.duplicate_id && d.duplicate_id === ld.primary_id)
      );
      if (!exists) mergedDups.push(ld);
    }

    const recordPayload = {
      user_id: ownerId,
      project_id: projectId,
      quality_score: aiResult.quality_score,
      summary: aiResult.summary,
      duplicates: mergedDups,
      quality_issues: aiResult.quality_issues,
      missing_scenarios: aiResult.missing_scenarios,
      improvements: aiResult.improvements,
      reviewed_count: testCases.length,
      created_at: new Date().toISOString(),
    };

    const { data: saved, error: saveError } = await supabase
      .from('ai_reviews')
      .insert(recordPayload)
      .select()
      .single();

    if (saveError || !saved) {
      const fallbackRecord = { id: `rev-${Date.now()}`, ...recordPayload };
      const all = getFallbackReviews();
      saveFallbackReviews([fallbackRecord, ...all]);
      return res.status(201).json(fallbackRecord);
    }

    res.status(201).json(saved);
  } catch (err: any) {
    console.error('AI Review Error:', err);
    res.status(500).json({ error: err?.message || 'Failed to complete AI review.' });
  }
});

// DELETE /api/ai-review/:id
router.delete('/:id', authenticate, async (req: Request, res: Response) => {
  const { id } = req.params;
  const ownerIds = await getAccessibleOwnerIds(req.user!.id);

  const { error } = await supabase
    .from('ai_reviews')
    .delete()
    .eq('id', id)
    .in('user_id', ownerIds);

  if (error) {
    const all = getFallbackReviews();
    saveFallbackReviews(all.filter((r) => !(r.id === id && ownerIds.includes(r.user_id))));
  }

  res.status(204).send();
});

export default router;

