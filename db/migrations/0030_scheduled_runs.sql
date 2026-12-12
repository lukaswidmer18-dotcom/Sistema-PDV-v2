-- Rotinas agendadas do Worker (Cron Triggers): encerramento de Jornada esquecida e retenção de 12 meses.
-- O registro de execuções vive no banco de controle (uma linha por Empresa e execução) e guarda só contadores e códigos de erro,
-- nunca nome, coordenada nem texto livre. A rotina apaga as linhas com mais de 30 dias.
CREATE TABLE IF NOT EXISTS scheduled_runs (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  trigger_source TEXT NOT NULL CHECK (trigger_source IN ('cron', 'manual')),
  company_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok', 'partial', 'failed')),
  counters_json TEXT NOT NULL,
  error_codes TEXT
);
CREATE INDEX IF NOT EXISTS scheduled_runs_started_idx ON scheduled_runs(started_at DESC);
CREATE INDEX IF NOT EXISTS scheduled_runs_company_idx ON scheduled_runs(company_id, started_at DESC);

-- Índices parciais para a rotina não varrer tabelas inteiras a cada hora (só linhas ainda pendentes entram neles).
CREATE INDEX IF NOT EXISTS visits_in_progress_idx ON visits(company_id, started_at) WHERE status = 'IN_PROGRESS';
CREATE INDEX IF NOT EXISTS visit_photos_retention_idx ON visit_photos(company_id, captured_at) WHERE upload_state = 'RECEIVED';
CREATE INDEX IF NOT EXISTS degustation_pdf_retention_idx ON degustation_requests(company_id, event_date)
  WHERE pdf_purged_at IS NULL AND status <> 'PENDING';
