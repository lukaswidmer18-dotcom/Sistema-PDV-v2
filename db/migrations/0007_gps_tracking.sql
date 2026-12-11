ALTER TABLE visits ADD COLUMN start_accuracy REAL;
ALTER TABLE visits ADD COLUMN end_accuracy REAL;

CREATE TABLE journeys (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  location_notice_accepted_at TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at TEXT,
  start_latitude REAL,
  start_longitude REAL,
  start_accuracy REAL,
  end_latitude REAL,
  end_longitude REAL,
  end_accuracy REAL
);
CREATE INDEX journeys_company_active_idx ON journeys(company_id, ended_at, started_at);
CREATE UNIQUE INDEX journeys_one_active_per_user_idx ON journeys(user_id) WHERE ended_at IS NULL;

CREATE TABLE live_locations (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  journey_id TEXT NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
  latitude REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy REAL,
  received_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX live_locations_company_idx ON live_locations(company_id, received_at);

CREATE TABLE location_access_log (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  viewer_id TEXT NOT NULL REFERENCES users(id),
  subject_id TEXT NOT NULL REFERENCES users(id),
  accessed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX location_access_company_time_idx ON location_access_log(company_id, accessed_at);
