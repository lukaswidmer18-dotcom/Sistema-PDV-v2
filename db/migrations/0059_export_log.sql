-- Registro de exportações em Excel e CSV (spec pendencias-e-paineis, ticket 08). Só cria tabela e índice: o código antigo segue funcionando.
-- Uma linha por exportação pedida: quem, perfil, relatório, filtros e número de linhas. Nunca o conteúdo do arquivo.
-- Sem chave estrangeira: a linha sobrevive ao usuário e é apagada aos 12 meses pela rotina agendada de retenção.
-- Banco operacional da Empresa; as migrations rodam nos dois bancos.

CREATE TABLE IF NOT EXISTS export_log (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  support_master_id TEXT,
  report TEXT NOT NULL,
  format TEXT NOT NULL,
  filters_json TEXT NOT NULL,
  row_count INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_export_log_company_time ON export_log (company_id, created_at);

-- A exportação da Diretoria fica no banco de controle, sem tela. Só o banco de controle usa esta tabela.
CREATE TABLE IF NOT EXISTS directorate_export_log (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  support_master_id TEXT,
  report TEXT NOT NULL,
  format TEXT NOT NULL,
  filters_json TEXT NOT NULL,
  row_count INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
