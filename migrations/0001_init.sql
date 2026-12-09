-- TeachMeNow IELTS Institutional Programme Database Schema (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS institutions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  org_type TEXT NOT NULL DEFAULT 'Registered Charity / Educational Trust',
  country TEXT NOT NULL DEFAULT 'United Kingdom',
  contact_email TEXT NOT NULL,
  seat_limit INTEGER NOT NULL DEFAULT 100,
  join_code TEXT NOT NULL UNIQUE,
  teachmenow_org_id TEXT,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('institution_admin', 'coordinator', 'learner')),
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_users_institution ON users(institution_id);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

CREATE TABLE IF NOT EXISTS learners (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL,
  user_id TEXT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  student_ref TEXT DEFAULT '',
  cohort TEXT NOT NULL DEFAULT 'Autumn 2026',
  cefr_level TEXT NOT NULL DEFAULT 'B1',
  target_band TEXT NOT NULL DEFAULT '6.5',
  pathway TEXT NOT NULL DEFAULT 'academic_animation' CHECK (pathway IN ('bridge_to_academic', 'academic_animation', 'academic_text')),
  assigned_courses_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending_sync' CHECK (status IN ('pending_sync', 'active', 'paused', 'completed')),
  teachmenow_user_id TEXT,
  teachmenow_enrolment_id TEXT,
  last_synced_at TEXT,
  lessons_completed INTEGER NOT NULL DEFAULT 0,
  total_lessons INTEGER NOT NULL DEFAULT 58,
  progress_pct INTEGER NOT NULL DEFAULT 0,
  current_unit TEXT NOT NULL DEFAULT 'Unit 1 - Start using English',
  mock_a_json TEXT,
  mock_b_json TEXT,
  notes TEXT DEFAULT '',
  invite_code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE(institution_id, email)
);

CREATE INDEX IF NOT EXISTS idx_learners_institution ON learners(institution_id);
CREATE INDEX IF NOT EXISTS idx_learners_email ON learners(email);
CREATE INDEX IF NOT EXISTS idx_learners_tmn_user ON learners(teachmenow_user_id);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL,
  learner_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('mentor_thread', 'speaking_room', 'tutor_sync')),
  title TEXT NOT NULL,
  topic_tag TEXT NOT NULL DEFAULT 'General IELTS',
  ielts_part TEXT NOT NULL DEFAULT 'Mentor Check-in',
  prompt_text TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'archived')),
  created_by_user_id TEXT,
  message_count INTEGER NOT NULL DEFAULT 0,
  last_message_at TEXT NOT NULL,
  last_summarised_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
  FOREIGN KEY (learner_id) REFERENCES learners(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_conversations_institution ON conversations(institution_id);
CREATE INDEX IF NOT EXISTS idx_conversations_learner ON conversations(learner_id);

CREATE TABLE IF NOT EXISTS conversation_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  sender_user_id TEXT,
  sender_name TEXT NOT NULL,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('institution_admin', 'coordinator', 'learner', 'teachmenow_tutor', 'system')),
  input_mode TEXT NOT NULL DEFAULT 'text' CHECK (input_mode IN ('text', 'voice_transcript', 'webhook')),
  body TEXT NOT NULL,
  word_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON conversation_messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS conversation_summaries (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  message_count_covered INTEGER NOT NULL DEFAULT 0,
  summary_text TEXT NOT NULL,
  key_topics_json TEXT NOT NULL DEFAULT '[]',
  strengths_json TEXT NOT NULL DEFAULT '[]',
  repair_priorities_json TEXT NOT NULL DEFAULT '[]',
  recommended_lessons_json TEXT NOT NULL DEFAULT '[]',
  action_items_json TEXT NOT NULL DEFAULT '[]',
  model_used TEXT NOT NULL DEFAULT 'heuristic',
  synced_to_teachmenow INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_summaries_conversation ON conversation_summaries(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS sync_events (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL,
  learner_id TEXT,
  direction TEXT NOT NULL CHECK (direction IN ('outbound', 'inbound')),
  event_type TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  external_event_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('delivered', 'simulated', 'received', 'failed')),
  http_status INTEGER,
  signature_verified INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  response_json TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
  FOREIGN KEY (learner_id) REFERENCES learners(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_sync_events_institution ON sync_events(institution_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_events_ext_id ON sync_events(external_event_id) WHERE external_event_id IS NOT NULL;
