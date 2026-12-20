CREATE TABLE IF NOT EXISTS tutors (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL,
  user_id TEXT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'pending_sync')),
  teachmenow_user_id TEXT,
  invite_email_status TEXT NOT NULL DEFAULT 'pending',
  invite_email_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE(institution_id, email)
);

CREATE INDEX IF NOT EXISTS idx_tutors_institution ON tutors(institution_id);
CREATE INDEX IF NOT EXISTS idx_tutors_email ON tutors(email);

ALTER TABLE learners ADD COLUMN invite_email_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE learners ADD COLUMN invite_email_error TEXT;
