CREATE TABLE regions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, name),
  UNIQUE(id, company_id)
);

CREATE INDEX regions_company_active_idx ON regions(company_id, active, name);
CREATE UNIQUE INDEX users_id_company_idx ON users(id, company_id);
CREATE UNIQUE INDEX pdvs_id_company_idx ON pdvs(id, company_id);
CREATE UNIQUE INDEX products_id_company_idx ON products(id, company_id);

CREATE TRIGGER product_pdvs_company_insert
BEFORE INSERT ON product_pdvs
WHEN NOT EXISTS (
  SELECT 1 FROM products pr JOIN pdvs p ON p.id = NEW.pdv_id
  WHERE pr.id = NEW.product_id AND pr.company_id = p.company_id
)
BEGIN
  SELECT RAISE(ABORT, 'Product and PDV must belong to the same company');
END;

ALTER TABLE users ADD COLUMN region_id TEXT REFERENCES regions(id);
ALTER TABLE pdvs ADD COLUMN region_id TEXT REFERENCES regions(id);

CREATE TABLE journeys (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  promoter_id TEXT NOT NULL,
  region_id TEXT NOT NULL,
  local_date TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  started_at TEXT NOT NULL,
  started_latitude REAL,
  started_longitude REAL,
  ended_at TEXT,
  ended_latitude REAL,
  ended_longitude REAL,
  ended_by_system INTEGER NOT NULL DEFAULT 0 CHECK (ended_by_system IN (0, 1)),
  end_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(id, company_id),
  FOREIGN KEY (promoter_id, company_id) REFERENCES users(id, company_id),
  FOREIGN KEY (region_id, company_id) REFERENCES regions(id, company_id),
  CHECK ((ended_at IS NULL AND ended_latitude IS NULL AND ended_longitude IS NULL AND ended_by_system = 0)
    OR ended_at IS NOT NULL),
  CHECK (ended_by_system = 0 OR (ended_at IS NOT NULL AND end_reason IS NOT NULL))
);

CREATE UNIQUE INDEX journeys_one_open_per_promoter_idx
  ON journeys(promoter_id) WHERE ended_at IS NULL;
CREATE INDEX journeys_company_date_idx ON journeys(company_id, local_date, promoter_id);

CREATE TRIGGER journeys_region_matches_promoter_insert
BEFORE INSERT ON journeys
WHEN NOT EXISTS (
  SELECT 1 FROM users u JOIN regions r ON r.id = NEW.region_id AND r.company_id = NEW.company_id
  WHERE u.id = NEW.promoter_id AND u.company_id = NEW.company_id AND u.active = 1
    AND u.region_id = NEW.region_id AND r.active = 1 AND r.time_zone = NEW.time_zone
)
BEGIN
  SELECT RAISE(ABORT, 'Journey region and time zone must match promoter');
END;

CREATE TABLE checklist_versions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  state TEXT NOT NULL CHECK (state IN ('DRAFT', 'PUBLISHED')),
  is_current INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1)),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  published_at TEXT,
  UNIQUE(company_id, version_number),
  UNIQUE(id, company_id),
  FOREIGN KEY (created_by, company_id) REFERENCES users(id, company_id),
  CHECK ((state = 'DRAFT' AND published_at IS NULL AND is_current = 0)
    OR (state = 'PUBLISHED' AND published_at IS NOT NULL))
);

CREATE UNIQUE INDEX checklist_one_current_per_company_idx
  ON checklist_versions(company_id) WHERE is_current = 1;

CREATE TABLE checklist_items (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  checklist_version_id TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position > 0),
  label TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 240),
  answer_type TEXT NOT NULL CHECK (answer_type IN ('photo', 'text', 'yes_no', 'multiple_choice')),
  required INTEGER NOT NULL DEFAULT 1 CHECK (required IN (0, 1)),
  min_photos INTEGER,
  max_photos INTEGER,
  choices_json TEXT,
  photo_required INTEGER NOT NULL DEFAULT 0 CHECK (photo_required IN (0, 1)),
  UNIQUE(checklist_version_id, position),
  UNIQUE(id, company_id),
  UNIQUE(id, company_id, checklist_version_id),
  FOREIGN KEY (checklist_version_id, company_id) REFERENCES checklist_versions(id, company_id),
  CHECK ((answer_type = 'photo' AND min_photos IS NOT NULL AND max_photos IS NOT NULL
      AND min_photos >= 0 AND max_photos >= min_photos)
    OR (answer_type <> 'photo' AND min_photos IS NULL AND max_photos IS NULL)),
  CHECK ((answer_type = 'multiple_choice' AND choices_json IS NOT NULL)
    OR (answer_type <> 'multiple_choice' AND choices_json IS NULL))
);

CREATE INDEX checklist_items_version_idx ON checklist_items(company_id, checklist_version_id, position);

CREATE TRIGGER checklist_published_content_immutable
BEFORE UPDATE ON checklist_versions
WHEN OLD.state = 'PUBLISHED' AND (
  NEW.id <> OLD.id OR NEW.company_id <> OLD.company_id OR NEW.version_number <> OLD.version_number
  OR NEW.state <> OLD.state OR NEW.created_by <> OLD.created_by OR NEW.created_at <> OLD.created_at
  OR NEW.published_at IS NOT OLD.published_at
)
BEGIN
  SELECT RAISE(ABORT, 'Published checklist versions are immutable');
END;

CREATE TRIGGER checklist_published_version_no_delete
BEFORE DELETE ON checklist_versions
WHEN OLD.state = 'PUBLISHED'
BEGIN
  SELECT RAISE(ABORT, 'Published checklist versions cannot be deleted');
END;

CREATE TRIGGER checklist_items_published_no_insert
BEFORE INSERT ON checklist_items
WHEN EXISTS (
  SELECT 1 FROM checklist_versions v
  WHERE v.id = NEW.checklist_version_id AND v.company_id = NEW.company_id AND v.state = 'PUBLISHED'
)
BEGIN
  SELECT RAISE(ABORT, 'Published checklist items are immutable');
END;

CREATE TRIGGER checklist_items_published_no_update
BEFORE UPDATE ON checklist_items
WHEN EXISTS (
  SELECT 1 FROM checklist_versions v
  WHERE v.id = OLD.checklist_version_id AND v.company_id = OLD.company_id AND v.state = 'PUBLISHED'
  UNION ALL
  SELECT 1 FROM checklist_versions v
  WHERE v.id = NEW.checklist_version_id AND v.company_id = NEW.company_id AND v.state = 'PUBLISHED'
)
BEGIN
  SELECT RAISE(ABORT, 'Published checklist items are immutable');
END;

CREATE TRIGGER checklist_items_published_no_delete
BEFORE DELETE ON checklist_items
WHEN EXISTS (
  SELECT 1 FROM checklist_versions v
  WHERE v.id = OLD.checklist_version_id AND v.company_id = OLD.company_id AND v.state = 'PUBLISHED'
)
BEGIN
  SELECT RAISE(ABORT, 'Published checklist items are immutable');
END;

ALTER TABLE visits ADD COLUMN journey_id TEXT REFERENCES journeys(id);
ALTER TABLE visits ADD COLUMN local_date TEXT;
ALTER TABLE visits ADD COLUMN time_zone TEXT;
ALTER TABLE visits ADD COLUMN checklist_version_id TEXT REFERENCES checklist_versions(id);
ALTER TABLE visits ADD COLUMN route_snapshot_json TEXT;
ALTER TABLE visits ADD COLUMN started_at_client TEXT;
ALTER TABLE visits ADD COLUMN completed_at_client TEXT;
ALTER TABLE visits ADD COLUMN incomplete_reason TEXT;
ALTER TABLE visits ADD COLUMN annulled_at TEXT;
ALTER TABLE visits ADD COLUMN annulled_by TEXT REFERENCES users(id);
ALTER TABLE visits ADD COLUMN annulment_reason TEXT;

CREATE UNIQUE INDEX visits_id_company_idx ON visits(id, company_id);
CREATE UNIQUE INDEX visits_one_completed_per_pdv_day_idx
  ON visits(company_id, promoter_id, pdv_id, local_date)
  WHERE status = 'COMPLETED' AND local_date IS NOT NULL AND annulled_at IS NULL;

CREATE TABLE visit_review_flags (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  visit_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  audience TEXT NOT NULL CHECK (audience IN ('ADMIN', 'SUPERVISOR', 'BOTH')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT,
  UNIQUE(visit_id, reason),
  FOREIGN KEY (visit_id, company_id) REFERENCES visits(id, company_id)
);

CREATE INDEX visit_review_flags_queue_idx
  ON visit_review_flags(company_id, audience, active, created_at);

CREATE TRIGGER users_region_company_insert
BEFORE INSERT ON users
WHEN NEW.region_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM regions WHERE id = NEW.region_id AND company_id = NEW.company_id)
BEGIN
  SELECT RAISE(ABORT, 'Region must belong to user company');
END;

CREATE TRIGGER users_region_company_update
BEFORE UPDATE OF region_id, company_id ON users
WHEN NEW.region_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM regions WHERE id = NEW.region_id AND company_id = NEW.company_id)
BEGIN
  SELECT RAISE(ABORT, 'Region must belong to user company');
END;

CREATE TRIGGER pdvs_region_company_insert
BEFORE INSERT ON pdvs
WHEN NEW.region_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM regions WHERE id = NEW.region_id AND company_id = NEW.company_id)
BEGIN
  SELECT RAISE(ABORT, 'Region must belong to PDV company');
END;

CREATE TRIGGER pdvs_region_company_update
BEFORE UPDATE OF region_id, company_id ON pdvs
WHEN NEW.region_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM regions WHERE id = NEW.region_id AND company_id = NEW.company_id)
BEGIN
  SELECT RAISE(ABORT, 'Region must belong to PDV company');
END;

CREATE TRIGGER route_stops_region_insert
BEFORE INSERT ON route_stops
WHEN NOT EXISTS (
  SELECT 1 FROM routes r
  JOIN users u ON u.id = r.promoter_id AND u.company_id = r.company_id
  JOIN pdvs p ON p.id = NEW.pdv_id AND p.company_id = r.company_id
  WHERE r.id = NEW.route_id AND u.region_id IS p.region_id
)
BEGIN
  SELECT RAISE(ABORT, 'Route promoter and PDV must share a region');
END;

CREATE TRIGGER route_stops_region_update
BEFORE UPDATE OF route_id, pdv_id ON route_stops
WHEN NOT EXISTS (
  SELECT 1 FROM routes r
  JOIN users u ON u.id = r.promoter_id AND u.company_id = r.company_id
  JOIN pdvs p ON p.id = NEW.pdv_id AND p.company_id = r.company_id
  WHERE r.id = NEW.route_id AND u.region_id IS p.region_id
)
BEGIN
  SELECT RAISE(ABORT, 'Route promoter and PDV must share a region');
END;

CREATE TRIGGER visits_scope_insert
BEFORE INSERT ON visits
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.promoter_id AND company_id = NEW.company_id)
  OR NOT EXISTS (SELECT 1 FROM pdvs WHERE id = NEW.pdv_id AND company_id = NEW.company_id)
  OR NOT EXISTS (
    SELECT 1 FROM users u JOIN pdvs p ON p.id = NEW.pdv_id AND p.company_id = u.company_id
    WHERE u.id = NEW.promoter_id AND u.company_id = NEW.company_id AND u.region_id IS p.region_id
  )
  OR (NEW.journey_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM journeys WHERE id = NEW.journey_id AND company_id = NEW.company_id AND promoter_id = NEW.promoter_id
  ))
  OR (NEW.checklist_version_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM checklist_versions WHERE id = NEW.checklist_version_id AND company_id = NEW.company_id
  ))
  OR (NEW.route_stop_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM route_stops rs JOIN routes r ON r.id = rs.route_id
    WHERE rs.id = NEW.route_stop_id AND rs.pdv_id = NEW.pdv_id
      AND r.company_id = NEW.company_id AND r.promoter_id = NEW.promoter_id
  ))
BEGIN
  SELECT RAISE(ABORT, 'Visit references must belong to the same company and promoter');
END;

CREATE TRIGGER visits_scope_update
BEFORE UPDATE OF company_id, promoter_id, pdv_id, route_stop_id, journey_id, checklist_version_id ON visits
WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.promoter_id AND company_id = NEW.company_id)
  OR NOT EXISTS (SELECT 1 FROM pdvs WHERE id = NEW.pdv_id AND company_id = NEW.company_id)
  OR NOT EXISTS (
    SELECT 1 FROM users u JOIN pdvs p ON p.id = NEW.pdv_id AND p.company_id = u.company_id
    WHERE u.id = NEW.promoter_id AND u.company_id = NEW.company_id AND u.region_id IS p.region_id
  )
  OR (NEW.journey_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM journeys WHERE id = NEW.journey_id AND company_id = NEW.company_id AND promoter_id = NEW.promoter_id
  ))
  OR (NEW.checklist_version_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM checklist_versions WHERE id = NEW.checklist_version_id AND company_id = NEW.company_id
  ))
  OR (NEW.route_stop_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM route_stops rs JOIN routes r ON r.id = rs.route_id
    WHERE rs.id = NEW.route_stop_id AND rs.pdv_id = NEW.pdv_id
      AND r.company_id = NEW.company_id AND r.promoter_id = NEW.promoter_id
  ))
BEGIN
  SELECT RAISE(ABORT, 'Visit references must belong to the same company and promoter');
END;

CREATE TABLE visit_events (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  visit_id TEXT NOT NULL,
  sequence_number INTEGER NOT NULL CHECK (sequence_number > 0),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'visit_started', 'checklist_answered', 'validity_recorded', 'stockout_recorded',
    'price_recorded', 'photo_recorded', 'visit_completed', 'visit_incomplete', 'record_removed'
  )),
  happened_at TEXT NOT NULL,
  format_version INTEGER NOT NULL CHECK (format_version > 0),
  payload_json TEXT NOT NULL,
  device_signature TEXT,
  state TEXT NOT NULL DEFAULT 'ACCEPTED' CHECK (state IN ('ACCEPTED', 'REJECTED')),
  rejection_code TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(id, company_id),
  UNIQUE(visit_id, sequence_number),
  FOREIGN KEY (visit_id, company_id) REFERENCES visits(id, company_id),
  CHECK ((state = 'ACCEPTED' AND rejection_code IS NULL)
    OR (state = 'REJECTED' AND rejection_code IS NOT NULL))
);

CREATE INDEX visit_events_visit_order_idx ON visit_events(company_id, visit_id, sequence_number);

CREATE TABLE visit_validities (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  visit_id TEXT NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  product_id TEXT NOT NULL,
  pdv_id TEXT NOT NULL,
  expiration_date TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (visit_id, company_id) REFERENCES visits(id, company_id),
  FOREIGN KEY (event_id, company_id) REFERENCES visit_events(id, company_id),
  FOREIGN KEY (product_id, pdv_id) REFERENCES product_pdvs(product_id, pdv_id)
);

CREATE INDEX visit_validities_visit_idx ON visit_validities(company_id, visit_id);

CREATE TRIGGER visit_validities_scope_insert
BEFORE INSERT ON visit_validities
WHEN NOT EXISTS (
  SELECT 1 FROM visits v JOIN visit_events e ON e.id = NEW.event_id AND e.company_id = NEW.company_id
  WHERE v.id = NEW.visit_id AND v.company_id = NEW.company_id AND v.pdv_id = NEW.pdv_id
    AND e.visit_id = NEW.visit_id AND e.event_type = 'validity_recorded'
)
BEGIN
  SELECT RAISE(ABORT, 'Validity event and product must match visit');
END;

CREATE TABLE visit_stockouts (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  visit_id TEXT NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  product_id TEXT NOT NULL,
  pdv_id TEXT NOT NULL,
  observation TEXT NOT NULL DEFAULT '' CHECK (length(observation) <= 500),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (visit_id, company_id) REFERENCES visits(id, company_id),
  FOREIGN KEY (event_id, company_id) REFERENCES visit_events(id, company_id),
  FOREIGN KEY (product_id, pdv_id) REFERENCES product_pdvs(product_id, pdv_id),
  UNIQUE(visit_id, product_id)
);

CREATE INDEX visit_stockouts_visit_idx ON visit_stockouts(company_id, visit_id);

CREATE TRIGGER visit_stockouts_scope_insert
BEFORE INSERT ON visit_stockouts
WHEN NOT EXISTS (
  SELECT 1 FROM visits v JOIN visit_events e ON e.id = NEW.event_id AND e.company_id = NEW.company_id
  WHERE v.id = NEW.visit_id AND v.company_id = NEW.company_id AND v.pdv_id = NEW.pdv_id
    AND e.visit_id = NEW.visit_id AND e.event_type = 'stockout_recorded'
)
BEGIN
  SELECT RAISE(ABORT, 'Stockout event and product must match visit');
END;

CREATE TABLE visit_price_checks (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  visit_id TEXT NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  product_id TEXT NOT NULL,
  pdv_id TEXT NOT NULL,
  observed_price REAL NOT NULL CHECK (observed_price >= 0),
  competitor_name TEXT CHECK (competitor_name IS NULL OR length(competitor_name) <= 160),
  competitor_price REAL CHECK (competitor_price IS NULL OR competitor_price >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (visit_id, company_id) REFERENCES visits(id, company_id),
  FOREIGN KEY (event_id, company_id) REFERENCES visit_events(id, company_id),
  FOREIGN KEY (product_id, pdv_id) REFERENCES product_pdvs(product_id, pdv_id),
  UNIQUE(visit_id, product_id),
  CHECK (competitor_price IS NULL OR competitor_name IS NOT NULL)
);

CREATE INDEX visit_price_checks_visit_idx ON visit_price_checks(company_id, visit_id);

CREATE TRIGGER visit_price_checks_scope_insert
BEFORE INSERT ON visit_price_checks
WHEN NOT EXISTS (
  SELECT 1 FROM visits v JOIN visit_events e ON e.id = NEW.event_id AND e.company_id = NEW.company_id
  WHERE v.id = NEW.visit_id AND v.company_id = NEW.company_id AND v.pdv_id = NEW.pdv_id
    AND e.visit_id = NEW.visit_id AND e.event_type = 'price_recorded'
)
BEGIN
  SELECT RAISE(ABORT, 'Price event and product must match visit');
END;

CREATE TABLE visit_checklist_answers (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  visit_id TEXT NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  checklist_version_id TEXT NOT NULL,
  checklist_item_id TEXT NOT NULL,
  answer_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (visit_id, company_id) REFERENCES visits(id, company_id),
  FOREIGN KEY (event_id, company_id) REFERENCES visit_events(id, company_id),
  FOREIGN KEY (checklist_version_id, company_id) REFERENCES checklist_versions(id, company_id),
  FOREIGN KEY (checklist_item_id, company_id, checklist_version_id)
    REFERENCES checklist_items(id, company_id, checklist_version_id),
  UNIQUE(visit_id, checklist_item_id)
);

CREATE INDEX visit_checklist_answers_visit_idx ON visit_checklist_answers(company_id, visit_id);

CREATE TRIGGER visit_checklist_answers_scope_insert
BEFORE INSERT ON visit_checklist_answers
WHEN NOT EXISTS (
  SELECT 1 FROM visits v JOIN visit_events e ON e.id = NEW.event_id AND e.company_id = NEW.company_id
  WHERE v.id = NEW.visit_id AND v.company_id = NEW.company_id
    AND v.checklist_version_id = NEW.checklist_version_id
    AND e.visit_id = NEW.visit_id AND e.event_type = 'checklist_answered'
)
BEGIN
  SELECT RAISE(ABORT, 'Checklist answer must match visit version');
END;

CREATE TABLE visit_photos (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  visit_id TEXT NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  photo_type TEXT NOT NULL CHECK (photo_type IN ('facade', 'checklist')),
  checklist_item_id TEXT,
  object_key TEXT UNIQUE,
  mime_type TEXT NOT NULL CHECK (mime_type = 'image/jpeg'),
  byte_size INTEGER CHECK (byte_size IS NULL OR byte_size BETWEEN 1 AND 1572864),
  sha256 TEXT NOT NULL,
  upload_state TEXT NOT NULL DEFAULT 'WAITING' CHECK (upload_state IN ('WAITING', 'RECEIVED', 'EXPIRED', 'REJECTED')),
  captured_at TEXT NOT NULL,
  watermark_version INTEGER NOT NULL CHECK (watermark_version > 0),
  metadata_signature TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (visit_id, company_id) REFERENCES visits(id, company_id),
  FOREIGN KEY (event_id, company_id) REFERENCES visit_events(id, company_id),
  FOREIGN KEY (checklist_item_id, company_id) REFERENCES checklist_items(id, company_id),
  CHECK ((photo_type = 'facade' AND checklist_item_id IS NULL)
    OR (photo_type = 'checklist' AND checklist_item_id IS NOT NULL)),
  CHECK ((upload_state = 'RECEIVED' AND object_key IS NOT NULL AND byte_size IS NOT NULL)
    OR upload_state <> 'RECEIVED')
);

CREATE INDEX visit_photos_visit_idx ON visit_photos(company_id, visit_id, upload_state);

CREATE TRIGGER visit_photos_scope_insert
BEFORE INSERT ON visit_photos
WHEN NOT EXISTS (
  SELECT 1 FROM visits v JOIN visit_events e ON e.id = NEW.event_id AND e.company_id = NEW.company_id
  WHERE v.id = NEW.visit_id AND v.company_id = NEW.company_id
    AND e.visit_id = NEW.visit_id AND e.event_type = 'photo_recorded'
    AND (NEW.photo_type = 'facade' OR EXISTS (
      SELECT 1 FROM checklist_items i
      WHERE i.id = NEW.checklist_item_id AND i.company_id = NEW.company_id
        AND i.checklist_version_id = v.checklist_version_id
        AND (i.answer_type = 'photo' OR i.photo_required = 1)
    ))
)
BEGIN
  SELECT RAISE(ABORT, 'Photo event and checklist item must match visit');
END;
