ALTER TABLE route_stops ADD COLUMN removed_at TEXT;
ALTER TABLE route_stops ADD COLUMN removed_by TEXT REFERENCES users(id);
ALTER TABLE route_stops ADD COLUMN removal_reason TEXT;
ALTER TABLE route_stops ADD COLUMN removed_order_index INTEGER;

CREATE INDEX route_stops_active_route_idx
  ON route_stops(route_id, order_index)
  WHERE removed_at IS NULL;

CREATE TRIGGER route_stop_removal_metadata_insert
BEFORE INSERT ON route_stops
WHEN NEW.removed_at IS NOT NULL OR NEW.removed_by IS NOT NULL OR NEW.removal_reason IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'Route stop removal metadata is system managed');
END;

CREATE TRIGGER route_stop_removal_metadata_update
BEFORE UPDATE OF removed_at, removed_by, removal_reason ON route_stops
WHEN (OLD.removed_at IS NOT NULL AND (
    NEW.removed_at IS NOT OLD.removed_at
    OR NEW.removed_by IS NOT OLD.removed_by
    OR NEW.removal_reason IS NOT OLD.removal_reason
  ))
  OR (NEW.removed_at IS NULL AND (NEW.removed_by IS NOT NULL OR NEW.removal_reason IS NOT NULL))
  OR (NEW.removed_at IS NOT NULL AND (NEW.removed_by IS NULL OR NEW.removal_reason IS NULL))
  OR (NEW.removed_at IS NULL AND NEW.removed_order_index IS NOT NULL)
  OR (NEW.removed_at IS NOT NULL AND NEW.removed_order_index IS NULL)
  OR (OLD.removed_at IS NOT NULL AND NEW.removed_order_index IS NOT OLD.removed_order_index)
  OR (NEW.removed_by IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM routes r JOIN users u ON u.id = NEW.removed_by
    WHERE r.id = NEW.route_id AND r.company_id = u.company_id
  ))
BEGIN
  SELECT RAISE(ABORT, 'Invalid route stop removal metadata');
END;
