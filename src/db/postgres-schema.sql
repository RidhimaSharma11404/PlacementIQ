-- PostgreSQL 15+ production schema mirror for Placement Intelligence Platform.
-- Run this against PostgreSQL when migrating from the local SQLite dev adapter.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  target_role TEXT NOT NULL DEFAULT 'Software Development Engineer',
  graduation_year INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS revoked_tokens (
  jti TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  jti TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS resumes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  filename TEXT,
  content TEXT NOT NULL,
  job_description TEXT NOT NULL DEFAULT '',
  ats_score INTEGER NOT NULL,
  match_score INTEGER NOT NULL,
  extracted_skills_json JSONB NOT NULL,
  missing_skills_json JSONB NOT NULL,
  matched_skills_json JSONB NOT NULL,
  strengths_json JSONB NOT NULL,
  recommendations_json JSONB NOT NULL,
  section_scores_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('aptitude', 'cs')),
  topic TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  prompt TEXT NOT NULL,
  options_json JSONB NOT NULL,
  correct_index INTEGER NOT NULL,
  explanation TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assessment_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('aptitude', 'cs')),
  topic_filter TEXT,
  total_questions INTEGER NOT NULL,
  correct_count INTEGER NOT NULL,
  score_percent NUMERIC(5,2) NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  answers_json JSONB NOT NULL,
  topic_breakdown_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coding_problems (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  topic TEXT NOT NULL,
  description TEXT NOT NULL,
  constraints_json JSONB NOT NULL,
  examples_json JSONB NOT NULL,
  fn_name TEXT NOT NULL,
  starter_code TEXT NOT NULL,
  test_cases_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS coding_submissions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  problem_id TEXT NOT NULL REFERENCES coding_problems(id) ON DELETE CASCADE,
  language TEXT NOT NULL DEFAULT 'javascript',
  code TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('accepted', 'wrong_answer', 'runtime_error', 'timeout')),
  passed_count INTEGER NOT NULL,
  total_count INTEGER NOT NULL,
  score_percent NUMERIC(5,2) NOT NULL,
  runtime_ms INTEGER NOT NULL DEFAULT 0,
  results_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS readiness_snapshots (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  overall_score NUMERIC(5,2) NOT NULL,
  resume_score NUMERIC(5,2) NOT NULL,
  coding_score NUMERIC(5,2) NOT NULL,
  aptitude_score NUMERIC(5,2) NOT NULL,
  cs_score NUMERIC(5,2) NOT NULL,
  consistency_score NUMERIC(5,2) NOT NULL,
  band TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resumes_user ON resumes(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_attempts_user_cat ON assessment_attempts(user_id, category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_submissions_user_prob ON coding_submissions(user_id, problem_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_snapshots_user ON readiness_snapshots(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_questions_cat_topic ON questions(category, topic);
