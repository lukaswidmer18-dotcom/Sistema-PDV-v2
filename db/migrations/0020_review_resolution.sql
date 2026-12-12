ALTER TABLE visit_review_flags ADD COLUMN resolved_by TEXT REFERENCES users(id);
ALTER TABLE visit_review_flags ADD COLUMN resolution_note TEXT;

CREATE INDEX visit_review_flags_visit_active_idx
  ON visit_review_flags(company_id,visit_id,active);
