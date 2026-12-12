CREATE TABLE form_field_configs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  form_kind TEXT NOT NULL CHECK (form_kind IN ('validity','stockout','price')),
  field_key TEXT NOT NULL,
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 120),
  answer_type TEXT NOT NULL CHECK (answer_type IN ('product','date','integer','money','text','yes_no','number')),
  required INTEGER NOT NULL CHECK (required IN (0,1)),
  active INTEGER NOT NULL CHECK (active IN (0,1)),
  position INTEGER NOT NULL CHECK (position > 0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id,form_kind,field_key)
);

CREATE INDEX form_field_configs_company_kind_position_idx
  ON form_field_configs(company_id,form_kind,position);
