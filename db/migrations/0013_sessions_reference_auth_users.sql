DROP INDEX IF EXISTS sessions_token_hash_idx;
DROP INDEX IF EXISTS sessions_expires_at_idx;

ALTER TABLE sessions RENAME TO sessions_legacy;

CREATE TABLE sessions_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES auth_users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO sessions_new (id,user_id,token_hash,expires_at,created_at)
SELECT s.id,s.user_id,s.token_hash,s.expires_at,s.created_at
FROM sessions_legacy s JOIN auth_users u ON u.id=s.user_id;

DROP TABLE sessions_legacy;
ALTER TABLE sessions_new RENAME TO sessions;

CREATE INDEX sessions_token_hash_idx ON sessions(token_hash);
CREATE INDEX sessions_expires_at_idx ON sessions(expires_at);
