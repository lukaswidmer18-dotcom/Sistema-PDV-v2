-- Almoço opcional por Empresa (spec acesso-e-termo, ticket 05; ADR 0007).
-- A opção nasce desligada: sem linha em lunch_settings vale desligado. Só o Master liga e desliga.
-- O Almoço guarda só dois instantes (saída e retorno, relógio do servidor): sem coordenada, bateria ou outra medida, e sem horas calculadas.
-- Os instantes não se editam nem se apagam; o Admin acrescenta comentários com trilha (quem e quando), que também não mudam.
-- Tudo no banco operacional da Empresa e escopado por company_id. As migrations rodam nos dois bancos.

CREATE TABLE IF NOT EXISTS lunch_settings (
  company_id TEXT PRIMARY KEY REFERENCES companies(id),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Um Almoço por Jornada (UNIQUE em journey_id). Sem retorno (returned_at nulo) = Almoço aberto.
CREATE TABLE IF NOT EXISTS journey_lunches (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  journey_id TEXT NOT NULL REFERENCES journeys(id),
  promoter_id TEXT NOT NULL,
  left_at TEXT NOT NULL DEFAULT (datetime('now')),
  returned_at TEXT,
  UNIQUE (journey_id),
  CHECK (returned_at IS NULL OR returned_at >= left_at)
);
CREATE INDEX IF NOT EXISTS journey_lunches_company_idx ON journey_lunches(company_id, left_at);
CREATE INDEX IF NOT EXISTS journey_lunches_promoter_idx ON journey_lunches(company_id, promoter_id);

-- Só o retorno pode ser preenchido, uma vez; a saída, a Jornada e o Promotor nunca mudam.
CREATE TRIGGER IF NOT EXISTS journey_lunches_guard_update BEFORE UPDATE ON journey_lunches
WHEN NEW.id IS NOT OLD.id OR NEW.company_id IS NOT OLD.company_id OR NEW.journey_id IS NOT OLD.journey_id
  OR NEW.promoter_id IS NOT OLD.promoter_id OR NEW.left_at IS NOT OLD.left_at OR OLD.returned_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'Os horários do Almoço não podem ser alterados'); END;
CREATE TRIGGER IF NOT EXISTS journey_lunches_no_delete BEFORE DELETE ON journey_lunches
BEGIN SELECT RAISE(ABORT, 'O Almoço não pode ser apagado'); END;

CREATE TABLE IF NOT EXISTS journey_lunch_comments (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  lunch_id TEXT NOT NULL REFERENCES journey_lunches(id),
  author_id TEXT NOT NULL /* sem FK: a trilha sobrevive à exclusão do usuário */,
  author_name TEXT NOT NULL,
  support_master_id TEXT,
  comment TEXT NOT NULL CHECK (length(comment) BETWEEN 1 AND 500),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS journey_lunch_comments_lunch_idx ON journey_lunch_comments(company_id, lunch_id, created_at);

CREATE TRIGGER IF NOT EXISTS journey_lunch_comments_no_update BEFORE UPDATE ON journey_lunch_comments
BEGIN SELECT RAISE(ABORT, 'Comentário do Almoço não pode ser alterado'); END;
CREATE TRIGGER IF NOT EXISTS journey_lunch_comments_no_delete BEFORE DELETE ON journey_lunch_comments
BEGIN SELECT RAISE(ABORT, 'Comentário do Almoço não pode ser apagado'); END;
