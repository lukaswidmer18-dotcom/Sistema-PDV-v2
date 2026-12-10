PRAGMA foreign_keys=OFF;

CREATE TABLE users_v2 (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  username TEXT NOT NULL UNIQUE,
  username_key TEXT UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'admin_terceiro', 'supervisor', 'promotor', 'promotor_terceiro', 'diretoria')),
  active INTEGER NOT NULL DEFAULT 1,
  password_hash TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  temporary_password_expires_at TEXT,
  first_access_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO users_v2 (id, company_id, username, username_key, role, active, password_hash, must_change_password, temporary_password_expires_at, first_access_at, created_at)
SELECT id, company_id, username, COALESCE(username_key, lower(trim(username))), role, active, password_hash, must_change_password, temporary_password_expires_at, first_access_at, created_at
FROM users;
DROP TABLE users;
ALTER TABLE users_v2 RENAME TO users;
CREATE INDEX users_company_id_idx ON users(company_id);
CREATE UNIQUE INDEX users_username_key_idx ON users(username_key);

CREATE TABLE IF NOT EXISTS pdvs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  clifor TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  neighborhood TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL DEFAULT '',
  network TEXT NOT NULL DEFAULT '',
  latitude REAL,
  longitude REAL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, clifor)
);
CREATE INDEX IF NOT EXISTS pdvs_company_idx ON pdvs(company_id);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  sku TEXT NOT NULL DEFAULT '',
  suggested_price REAL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, sku)
);
CREATE INDEX IF NOT EXISTS products_company_idx ON products(company_id);

CREATE TABLE IF NOT EXISTS product_pdvs (
  product_id TEXT NOT NULL REFERENCES products(id),
  pdv_id TEXT NOT NULL REFERENCES pdvs(id),
  PRIMARY KEY (product_id, pdv_id)
);

CREATE TABLE IF NOT EXISTS routes (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  promoter_id TEXT NOT NULL REFERENCES users(id),
  route_date TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(promoter_id, route_date)
);
CREATE INDEX IF NOT EXISTS routes_company_date_idx ON routes(company_id, route_date);

CREATE TABLE IF NOT EXISTS route_stops (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  pdv_id TEXT NOT NULL REFERENCES pdvs(id),
  order_index INTEGER NOT NULL,
  UNIQUE(route_id, pdv_id),
  UNIQUE(route_id, order_index)
);

CREATE TABLE IF NOT EXISTS visits (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  promoter_id TEXT NOT NULL REFERENCES users(id),
  pdv_id TEXT NOT NULL REFERENCES pdvs(id),
  route_stop_id TEXT REFERENCES route_stops(id),
  status TEXT NOT NULL CHECK (status IN ('IN_PROGRESS', 'COMPLETED', 'INCOMPLETE', 'NOT_ATTENDED')),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  start_latitude REAL,
  start_longitude REAL,
  end_latitude REAL,
  end_longitude REAL,
  boxes_generated INTEGER,
  no_products_found INTEGER NOT NULL DEFAULT 0,
  sequence_justification TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS visits_company_date_idx ON visits(company_id, started_at);
CREATE INDEX IF NOT EXISTS visits_promoter_status_idx ON visits(promoter_id, status);

PRAGMA foreign_keys=ON;
