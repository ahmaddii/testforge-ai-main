-- 1. Module 5: AI Test Review & Optimization History Table
CREATE TABLE IF NOT EXISTS ai_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
  quality_score INTEGER DEFAULT 0,
  summary TEXT DEFAULT '',
  duplicates JSONB DEFAULT '[]'::jsonb,
  quality_issues JSONB DEFAULT '[]'::jsonb,
  missing_scenarios JSONB DEFAULT '[]'::jsonb,
  improvements JSONB DEFAULT '[]'::jsonb,
  reviewed_count INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE ai_reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their ai_reviews" ON ai_reviews FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert ai_reviews" ON ai_reviews FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete ai_reviews" ON ai_reviews FOR DELETE USING (auth.uid() = user_id);

-- 2. Module 6: Defect Assignment, Resolution & Evidence Columns (safe idempotent upgrade)
ALTER TABLE defects ADD COLUMN IF NOT EXISTS assignee VARCHAR(255);
ALTER TABLE defects ADD COLUMN IF NOT EXISTS resolution_notes TEXT;
ALTER TABLE defects ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE defects ADD COLUMN IF NOT EXISTS evidence_urls JSONB DEFAULT '[]'::jsonb;

