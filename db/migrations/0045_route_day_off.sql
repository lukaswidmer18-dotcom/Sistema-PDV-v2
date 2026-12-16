-- Dia sem Rota (spec rotas-nota-e-importacao, ticket 03).
-- O Admin marca um período em que um Promotor, ou todos os de uma Região, não têm Rota (folga, férias, feriado local).
-- A marca só guarda a intenção: a Repetição deixa de criar Rota nessas datas e as Rotas já criadas ficam sem entradas (revisão de origem `day_off`).
-- Nada é apagado: remover a marca grava quem e quando (`removed_*`) e a partir de que data ela deixa de valer (`removed_from`), então o passado continua marcado.
CREATE TABLE route_day_offs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  scope TEXT NOT NULL CHECK (scope IN ('promoter', 'region')),
  promoter_id TEXT REFERENCES users(id),
  region_id TEXT REFERENCES regions(id),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  reason TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  removed_at TEXT,
  removed_by TEXT REFERENCES users(id),
  removed_from TEXT,
  CHECK ((scope = 'promoter' AND promoter_id IS NOT NULL AND region_id IS NULL) OR (scope = 'region' AND region_id IS NOT NULL AND promoter_id IS NULL)),
  CHECK (end_date >= start_date),
  CHECK ((removed_at IS NULL AND removed_by IS NULL AND removed_from IS NULL) OR (removed_at IS NOT NULL AND removed_by IS NOT NULL AND removed_from IS NOT NULL))
);
CREATE INDEX route_day_offs_promoter_idx ON route_day_offs(company_id, promoter_id, start_date, end_date);
CREATE INDEX route_day_offs_region_idx ON route_day_offs(company_id, region_id, start_date, end_date);
