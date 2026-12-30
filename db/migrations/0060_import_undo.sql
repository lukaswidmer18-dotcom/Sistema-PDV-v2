-- Desfazer a última importação de cada cadastro (rotas-nota-e-importacao, ticket 07; ticket 27, item 12). Só acréscimo.
--
-- O que o lote criou (ids) e os valores anteriores do que atualizou, só o bastante para desfazer: nunca a planilha nem senhas.
-- Vale por 7 dias; as linhas vencidas são apagadas na importação seguinte. `changes_json` é partido em pedaços (`part`).
CREATE TABLE IF NOT EXISTS import_batch_changes (
  batch_id TEXT NOT NULL,
  company_id TEXT NOT NULL REFERENCES companies(id),
  part INTEGER NOT NULL,
  changes_json TEXT NOT NULL,
  PRIMARY KEY (batch_id, part)
);

-- Um desfazer por lote: a chave primária impede desfazer duas vezes, mesmo com dois cliques ao mesmo tempo.
CREATE TABLE IF NOT EXISTS import_batch_undos (
  batch_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  -- Sem chave estrangeira: o registro sobrevive à exclusão do usuário.
  undone_by TEXT NOT NULL,
  undone_by_name TEXT NOT NULL,
  support_master_id TEXT,
  restored_count INTEGER NOT NULL DEFAULT 0,
  deleted_count INTEGER NOT NULL DEFAULT 0,
  deactivated_count INTEGER NOT NULL DEFAULT 0,
  -- Lista do que não voltou: nome do registro e motivo.
  skipped_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
