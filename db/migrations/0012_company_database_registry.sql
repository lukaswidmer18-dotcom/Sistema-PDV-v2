ALTER TABLE companies ADD COLUMN d1_binding_name TEXT;
ALTER TABLE companies ADD COLUMN d1_provisioned INTEGER NOT NULL DEFAULT 0 CHECK (d1_provisioned IN (0,1));

CREATE TABLE IF NOT EXISTS auth_users (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  username TEXT NOT NULL,
  username_key TEXT NOT NULL UNIQUE,
  email TEXT,
  role TEXT NOT NULL CHECK (role IN ('admin','admin_terceiro','supervisor','promotor','promotor_terceiro','diretoria')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  password_hash TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0,1)),
  temporary_password_expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS auth_users_company_idx ON auth_users(company_id);
INSERT OR IGNORE INTO auth_users (id,company_id,username,username_key,email,role,active,password_hash,must_change_password,temporary_password_expires_at,created_at)
SELECT id,company_id,username,username_key,email,role,active,password_hash,must_change_password,temporary_password_expires_at,created_at FROM users;

CREATE TABLE IF NOT EXISTS company_provision_runs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  status TEXT NOT NULL CHECK (status IN ('started','completed','failed')),
  detail TEXT,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS company_provision_runs_company_idx ON company_provision_runs(company_id,started_at);
