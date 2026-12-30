import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  target_role TEXT NOT NULL DEFAULT 'Software Development Engineer',
  graduation_year INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS revoked_tokens (
  jti TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  jti TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS resumes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  filename TEXT,
  content TEXT NOT NULL,
  job_description TEXT NOT NULL DEFAULT '',
  ats_score INTEGER NOT NULL,
  match_score INTEGER NOT NULL,
  extracted_skills_json TEXT NOT NULL,
  missing_skills_json TEXT NOT NULL,
  matched_skills_json TEXT NOT NULL,
  strengths_json TEXT NOT NULL,
  recommendations_json TEXT NOT NULL,
  section_scores_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('aptitude', 'cs')),
  topic TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  prompt TEXT NOT NULL,
  options_json TEXT NOT NULL,
  correct_index INTEGER NOT NULL,
  explanation TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assessment_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('aptitude', 'cs')),
  topic_filter TEXT,
  total_questions INTEGER NOT NULL,
  correct_count INTEGER NOT NULL,
  score_percent REAL NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  answers_json TEXT NOT NULL,
  topic_breakdown_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS coding_problems (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  topic TEXT NOT NULL,
  description TEXT NOT NULL,
  constraints_json TEXT NOT NULL,
  examples_json TEXT NOT NULL,
  fn_name TEXT NOT NULL,
  starter_code TEXT NOT NULL,
  test_cases_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS coding_submissions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  problem_id TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'javascript',
  code TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('accepted', 'wrong_answer', 'runtime_error', 'timeout')),
  passed_count INTEGER NOT NULL,
  total_count INTEGER NOT NULL,
  score_percent REAL NOT NULL,
  runtime_ms INTEGER NOT NULL DEFAULT 0,
  results_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (problem_id) REFERENCES coding_problems(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS readiness_snapshots (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  overall_score REAL NOT NULL,
  resume_score REAL NOT NULL,
  coding_score REAL NOT NULL,
  aptitude_score REAL NOT NULL,
  cs_score REAL NOT NULL,
  consistency_score REAL NOT NULL,
  band TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_resumes_user ON resumes(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_attempts_user_cat ON assessment_attempts(user_id, category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_submissions_user_prob ON coding_submissions(user_id, problem_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_snapshots_user ON readiness_snapshots(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_questions_cat_topic ON questions(category, topic);
CREATE INDEX IF NOT EXISTS idx_revoked_exp ON revoked_tokens(expires_at);
`;

export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }
  db.exec(SCHEMA_SQL);
  return db;
}
