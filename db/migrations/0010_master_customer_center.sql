CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  contact_name TEXT,
  contact_email TEXT,
  phone TEXT,
  plan_name TEXT,
  billing_status TEXT NOT NULL DEFAULT 'manual' CHECK (billing_status IN ('manual','paid','pending','overdue')),
  billing_notes TEXT,
  next_billing_at TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

ALTER TABLE companies ADD COLUMN customer_id TEXT REFERENCES customers(id);
ALTER TABLE companies ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended'));
ALTER TABLE companies ADD COLUMN plan_name TEXT;
CREATE INDEX IF NOT EXISTS companies_customer_id_idx ON companies(customer_id);

INSERT INTO customers (id,name)
SELECT 'legacy-' || id,name FROM companies;
UPDATE companies SET customer_id='legacy-' || id WHERE customer_id IS NULL;

CREATE TABLE IF NOT EXISTS master_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  username_key TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS master_bootstrap_claim (
  singleton INTEGER PRIMARY KEY CHECK (singleton=1),
  master_user_id TEXT NOT NULL UNIQUE REFERENCES master_users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS master_sessions (
  id TEXT PRIMARY KEY,
  master_user_id TEXT NOT NULL REFERENCES master_users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS master_sessions_token_hash_idx ON master_sessions(token_hash);

CREATE TABLE IF NOT EXISTS support_sessions (
  id TEXT PRIMARY KEY,
  master_user_id TEXT NOT NULL REFERENCES master_users(id),
  company_id TEXT NOT NULL REFERENCES companies(id),
  reason TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at TEXT
);
CREATE INDEX IF NOT EXISTS support_sessions_token_hash_idx ON support_sessions(token_hash);
CREATE INDEX IF NOT EXISTS support_sessions_master_idx ON support_sessions(master_user_id,created_at);

CREATE TABLE IF NOT EXISTS master_audit_log (
  id TEXT PRIMARY KEY,
  master_user_id TEXT NOT NULL REFERENCES master_users(id),
  customer_id TEXT REFERENCES customers(id),
  company_id TEXT REFERENCES companies(id),
  support_session_id TEXT REFERENCES support_sessions(id),
  action TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS master_audit_master_created_idx ON master_audit_log(master_user_id,created_at);
CREATE INDEX IF NOT EXISTS master_audit_company_created_idx ON master_audit_log(company_id,created_at);
