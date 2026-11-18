ALTER TABLE profiles ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1
  CHECK (email_verified IN (0, 1));

CREATE TABLE email_verification_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX email_verification_tokens_expiry_idx ON email_verification_tokens(expires_at);
