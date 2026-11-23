CREATE TABLE IF NOT EXISTS bdd_scenarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
  feature VARCHAR(255) NOT NULL,
  title VARCHAR(500) NOT NULL,
  gherkin TrEXT NOT NULL,
  given_step TEXT DEFAULT '',
  when_step TEXT DEFAULT '',
  then_step TEXT DEFAULT '',
  priority VARCHAR(50) DEFAULT 'High',
  status VARCHAR(50) DEFAULT 'Pending',
  approval_status VARCHAR(50) DEFAULT 'Draft',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE bdd_scenarios ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their bdd_scenarios" ON bdd_scenarios FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert bdd_scenarios" ON bdd_scenarios FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update bdd_scenarios" ON bdd_scenarios FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete bdd_scenarios" ON bdd_scenarios FOR DELETE USING (auth.uid() = user_id);

