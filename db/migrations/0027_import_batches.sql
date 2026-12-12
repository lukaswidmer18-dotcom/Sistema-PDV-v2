-- Carga inicial dos cadastros por planilha (ticket 27): um registro por importação gravada.
-- Guarda quem importou, quando, o rótulo do arquivo e as contagens. Nunca guarda a planilha, valores de célula nem senhas.
CREATE TABLE IF NOT EXISTS import_batches (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  kind TEXT NOT NULL CHECK (kind IN ('regions', 'products', 'pdvs', 'product_pdvs', 'promoters', 'routes')),
  file_name TEXT NOT NULL,
  -- Sem chave estrangeira: o histórico da importação sobrevive à exclusão do usuário.
  created_by TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  -- Preenchido quando o Master importou numa sessão de suporte (id do Master).
  support_master_id TEXT,
  row_count INTEGER NOT NULL DEFAULT 0,
  created_count INTEGER NOT NULL DEFAULT 0,
  updated_count INTEGER NOT NULL DEFAULT 0,
  unchanged_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  warning_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'failed')),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS import_batches_company_created_idx ON import_batches(company_id, created_at DESC);
