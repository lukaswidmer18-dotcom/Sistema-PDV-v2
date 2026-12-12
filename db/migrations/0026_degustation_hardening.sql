-- Degustação: reenvio idempotente (submission_id) e descarte do anexo depois da decisão (pdf_purged_at).
-- A 0021 já está aplicada na prévia e não muda; este arquivo só acrescenta.
ALTER TABLE degustation_requests ADD COLUMN submission_id TEXT;
ALTER TABLE degustation_requests ADD COLUMN pdf_purged_at TEXT;

-- Um formulário (submission_id) vira no máximo um pedido por Empresa; pedidos antigos ficam com NULL.
CREATE UNIQUE INDEX idx_degustation_company_submission
  ON degustation_requests(company_id, submission_id) WHERE submission_id IS NOT NULL;

-- Contagem de envios recentes (limite por hora).
CREATE INDEX idx_degustation_company_created ON degustation_requests(company_id, created_at);
