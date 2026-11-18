CREATE TABLE profiles_new (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 100),
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  province TEXT NOT NULL CHECK (length(trim(province)) BETWEEN 2 AND 80),
  role TEXT NOT NULL DEFAULT 'youth' CHECK (role IN ('youth', 'staff', 'admin')),
  created_at TEXT NOT NULL
);

INSERT INTO profiles_new (id, full_name, email, password_salt, password_hash, province, role, created_at)
SELECT id, full_name, email, password_salt, password_hash, province, role, created_at FROM profiles;

DROP TABLE profiles;
ALTER TABLE profiles_new RENAME TO profiles;

ALTER TABLE requests ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal'
  CHECK (priority IN ('low', 'normal', 'high', 'urgent'));
ALTER TABLE requests ADD COLUMN assigned_to TEXT REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE requests ADD COLUMN resolution TEXT NOT NULL DEFAULT '';

CREATE INDEX requests_assignee_status_idx ON requests(assigned_to, status, created_at DESC);

CREATE TABLE request_updates (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  visibility TEXT NOT NULL CHECK (visibility IN ('public', 'internal')),
  content TEXT NOT NULL CHECK (length(trim(content)) BETWEEN 1 AND 4000),
  created_at TEXT NOT NULL
);

CREATE INDEX request_updates_request_created_idx ON request_updates(request_id, created_at DESC);

CREATE TABLE request_history (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  field TEXT,
  old_value TEXT,
  new_value TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX request_history_request_created_idx ON request_history(request_id, created_at DESC);
