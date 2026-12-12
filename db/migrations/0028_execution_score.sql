-- Nota de Execução Perfeita (ticket 12, ADR 0005): configuração versionada de pesos e a nota gravada por Visita.

-- Cada mudança de pesos cria uma versão nova; Visitas já completas nunca são reescritas.
-- Sem nenhuma linha, a Empresa usa a configuração padrão (Disponibilidade 50, Validade 30, Preço 20).
CREATE TABLE IF NOT EXISTS score_configs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  config_json TEXT NOT NULL,
  is_current INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1)),
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, version_number),
  UNIQUE(id, company_id),
  FOREIGN KEY (created_by, company_id) REFERENCES users(id, company_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS score_configs_one_current_idx ON score_configs(company_id) WHERE is_current = 1;

-- Uma linha por Visita completa pontuada. `score` nulo com `no_score_reason` = Visita sem nota (não é zero).
-- config_json, linked_products_json e rules_version congelam as regras da época: a correção do Admin
-- recalcula com elas (só os registros da Visita mudam) e o trigger abaixo impede reescrevê-las.
CREATE TABLE IF NOT EXISTS visit_scores (
  visit_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  score REAL CHECK (score IS NULL OR (score >= 0 AND score <= 100)),
  no_score_reason TEXT,
  rules_version INTEGER NOT NULL CHECK (rules_version > 0),
  config_id TEXT,
  config_version INTEGER NOT NULL DEFAULT 0 CHECK (config_version >= 0),
  config_json TEXT NOT NULL,
  linked_products_json TEXT NOT NULL,
  pillars_json TEXT NOT NULL,
  computed_at TEXT NOT NULL DEFAULT (datetime('now')),
  recomputed_at TEXT,
  FOREIGN KEY (visit_id, company_id) REFERENCES visits(id, company_id),
  FOREIGN KEY (config_id, company_id) REFERENCES score_configs(id, company_id),
  CHECK ((score IS NULL AND no_score_reason IS NOT NULL) OR (score IS NOT NULL AND no_score_reason IS NULL))
);

CREATE INDEX IF NOT EXISTS visit_scores_company_idx ON visit_scores(company_id, visit_id);

CREATE TRIGGER IF NOT EXISTS visit_scores_frozen_rules
BEFORE UPDATE OF visit_id, company_id, rules_version, config_id, config_version, config_json, linked_products_json ON visit_scores
BEGIN
  SELECT RAISE(ABORT, 'Score rules are frozen with the visit');
END;
