CREATE TABLE visit_form_extra_answers (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  visit_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  form_kind TEXT NOT NULL CHECK (form_kind IN ('validity','stockout','price')),
  field_key TEXT NOT NULL,
  label_snapshot TEXT NOT NULL,
  answer_type TEXT NOT NULL CHECK (answer_type IN ('text','number','date','yes_no')),
  answer_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (visit_id,company_id) REFERENCES visits(id,company_id),
  FOREIGN KEY (event_id,company_id) REFERENCES visit_events(id,company_id),
  UNIQUE(event_id,field_key)
);

CREATE INDEX visit_form_extra_answers_visit_idx
  ON visit_form_extra_answers(company_id,visit_id,event_id);

CREATE TRIGGER visit_form_extra_answers_scope_insert
BEFORE INSERT ON visit_form_extra_answers
WHEN NOT EXISTS (
  SELECT 1 FROM visit_events e
  WHERE e.id=NEW.event_id AND e.company_id=NEW.company_id AND e.visit_id=NEW.visit_id
    AND e.event_type=CASE NEW.form_kind
      WHEN 'validity' THEN 'validity_recorded'
      WHEN 'stockout' THEN 'stockout_recorded'
      WHEN 'price' THEN 'price_recorded'
    END
)
BEGIN
  SELECT RAISE(ABORT,'Extra answer must match visit event');
END;
