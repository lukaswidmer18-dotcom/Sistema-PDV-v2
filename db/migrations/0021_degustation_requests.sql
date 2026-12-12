-- Degustação: pedido público por Empresa, análise e decisão do Admin.
-- O PDF dos pedidos ao PDV fica em partes na D1 da própria Empresa (sem R2 por enquanto).
-- Cada parte tem no máximo ~700 KB em base64, abaixo do limite de 2 MB por linha do D1.
CREATE TABLE IF NOT EXISTS degustation_requests (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  receipt_hash TEXT NOT NULL UNIQUE,
  supervisor TEXT NOT NULL,
  event_date TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  city TEXT NOT NULL,
  address TEXT NOT NULL,
  store_name TEXT NOT NULL,
  clifor TEXT NOT NULL,
  product_event TEXT NOT NULL,
  seller TEXT NOT NULL,
  promoter TEXT NOT NULL,
  justification TEXT NOT NULL CHECK (length(justification) >= 50),
  pdf_filename TEXT NOT NULL,
  pdf_size INTEGER NOT NULL CHECK (pdf_size > 0 AND pdf_size <= 5242880),
  pdf_chunks INTEGER NOT NULL CHECK (pdf_chunks > 0),
  pdf_sha256 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  decision_note TEXT,
  decided_by TEXT REFERENCES users(id),
  decided_support_session_id TEXT,
  decided_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (status = 'PENDING' AND decided_at IS NULL AND decided_by IS NULL AND decision_note IS NULL)
    OR (status <> 'PENDING' AND decided_at IS NOT NULL AND decided_by IS NOT NULL AND decision_note IS NOT NULL AND length(decision_note) >= 5)
  )
);
CREATE INDEX IF NOT EXISTS degustation_requests_company_status_idx ON degustation_requests(company_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS degustation_requests_company_date_idx ON degustation_requests(company_id,event_date DESC);

CREATE TABLE IF NOT EXISTS degustation_pdf_chunks (
  request_id TEXT NOT NULL REFERENCES degustation_requests(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
  data_base64 TEXT NOT NULL CHECK (length(data_base64) <= 1000000),
  PRIMARY KEY(request_id,chunk_index)
);
