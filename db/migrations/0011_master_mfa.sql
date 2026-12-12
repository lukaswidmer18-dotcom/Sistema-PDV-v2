ALTER TABLE master_users ADD COLUMN mfa_enabled INTEGER NOT NULL DEFAULT 0 CHECK (mfa_enabled IN (0,1));
ALTER TABLE master_users ADD COLUMN mfa_secret_ciphertext TEXT;
ALTER TABLE master_users ADD COLUMN mfa_pending_ciphertext TEXT;
ALTER TABLE master_users ADD COLUMN last_totp_step INTEGER;
ALTER TABLE master_sessions ADD COLUMN mfa_verified INTEGER NOT NULL DEFAULT 0 CHECK (mfa_verified IN (0,1));

CREATE TABLE IF NOT EXISTS master_recovery_codes (
  id TEXT PRIMARY KEY,
  master_user_id TEXT NOT NULL REFERENCES master_users(id),
  code_hash TEXT NOT NULL UNIQUE,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS master_recovery_user_idx ON master_recovery_codes(master_user_id,used_at);
