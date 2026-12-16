-- Repetição de Rotas (spec rotas-nota-e-importacao, ticket 02).
-- Uma Repetição por Promotor: ciclo de 1 a 4 semanas, grade de segunda (1) a domingo (7), cada dia uma lista ordenada de PDVs.
-- A grade só guarda a intenção do Admin. O Worker cria as Rotas reais (tabela routes) até 14 dias à frente, ao salvar e na rotina agendada.
-- Troca de Região e PDV desativado nunca apagam nem editam estas linhas: a geração apenas pula a entrada.
CREATE TABLE route_repetitions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  promoter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cycle_weeks INTEGER NOT NULL CHECK (cycle_weeks BETWEEN 1 AND 4),
  start_date TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT NOT NULL REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (company_id, promoter_id)
);

CREATE TABLE route_repetition_entries (
  id TEXT PRIMARY KEY,
  repetition_id TEXT NOT NULL REFERENCES route_repetitions(id) ON DELETE CASCADE,
  week_index INTEGER NOT NULL CHECK (week_index BETWEEN 0 AND 3),
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  pdv_id TEXT NOT NULL REFERENCES pdvs(id),
  order_index INTEGER NOT NULL CHECK (order_index >= 1),
  UNIQUE (repetition_id, week_index, weekday, pdv_id),
  UNIQUE (repetition_id, week_index, weekday, order_index)
);
CREATE INDEX route_repetition_entries_pdv_idx ON route_repetition_entries(pdv_id);

-- Trilha de cada salvamento (quem e quando). Sem versões restauráveis: guarda só o resumo do que foi salvo.
CREATE TABLE route_repetition_saves (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  promoter_id TEXT NOT NULL,
  saved_by TEXT NOT NULL REFERENCES users(id),
  saved_at TEXT NOT NULL DEFAULT (datetime('now')),
  cycle_weeks INTEGER NOT NULL,
  start_date TEXT NOT NULL,
  entry_count INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'save'
);
CREATE INDEX route_repetition_saves_promoter_idx ON route_repetition_saves(company_id, promoter_id, saved_at);
