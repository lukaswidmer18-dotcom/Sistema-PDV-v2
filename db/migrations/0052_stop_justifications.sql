-- Justificativa de PDV não visitado (tickets 05 item 10, 09 item 8, 12 item 9 e 29 item 11).
-- O Promotor explica por que um PDV da Rota de hoje ou dos 2 dias anteriores ficou sem Visita completa. Nasce PENDING;
-- o Supervisor da Região ou o Admin aprova ou reprova, uma vez só. APPROVED tira a parada da conta da Cobertura (neutra);
-- PENDING e REJECTED continuam contando como não visitada. Uma Justificativa por PDV da Rota (Promotor, PDV e dia).
-- Tudo no banco operacional da Empresa e escopado por company_id. Tabela nova, nada existente muda. As migrations rodam nos dois bancos.

CREATE TABLE IF NOT EXISTS stop_justifications (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  promoter_id TEXT NOT NULL,
  pdv_id TEXT NOT NULL,
  route_date TEXT NOT NULL,
  region_id TEXT,
  text TEXT NOT NULL CHECK (length(text) BETWEEN 10 AND 500),
  state TEXT NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING','APPROVED','REJECTED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  decided_by TEXT,
  decided_at TEXT,
  decision_note TEXT,
  UNIQUE (company_id, promoter_id, pdv_id, route_date),
  CHECK ((state='PENDING' AND decided_by IS NULL AND decided_at IS NULL) OR (state<>'PENDING' AND decided_by IS NOT NULL AND decided_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS stop_justifications_state_idx ON stop_justifications(company_id, state, created_at);
CREATE INDEX IF NOT EXISTS stop_justifications_promoter_idx ON stop_justifications(company_id, promoter_id, route_date);

-- Depois de decidida, a Justificativa não muda (o Promotor não reescreve e ninguém troca o veredito).
CREATE TRIGGER IF NOT EXISTS stop_justifications_guard_update BEFORE UPDATE ON stop_justifications
WHEN OLD.state <> 'PENDING'
  OR NEW.id IS NOT OLD.id OR NEW.company_id IS NOT OLD.company_id OR NEW.promoter_id IS NOT OLD.promoter_id
  OR NEW.pdv_id IS NOT OLD.pdv_id OR NEW.route_date IS NOT OLD.route_date OR NEW.text IS NOT OLD.text
BEGIN
  SELECT RAISE(ABORT, 'Justificativa decidida não muda');
END;

CREATE TRIGGER IF NOT EXISTS stop_justifications_no_delete BEFORE DELETE ON stop_justifications
BEGIN
  SELECT RAISE(ABORT, 'Justificativa não se apaga');
END;
