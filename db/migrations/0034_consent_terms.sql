-- Termo de ciência versionado por Empresa e aceite do Promotor (spec acesso-e-termo, ticket 01; ADR 0007).
-- Cada versão publicada é imutável: só uma versão mais nova a substitui. A versão vigente é a de maior número da Empresa.
-- O aceite guarda quem, qual versão, quando (relógio do servidor) e de qual Aparelho; não se edita nem se apaga.
-- Tudo no banco operacional da Empresa e escopado por company_id. As migrations rodam nos dois bancos.

CREATE TABLE IF NOT EXISTS consent_terms (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 20000),
  published_by TEXT NOT NULL,
  published_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (company_id, version_number)
);

CREATE TRIGGER IF NOT EXISTS consent_terms_no_update BEFORE UPDATE ON consent_terms
BEGIN SELECT RAISE(ABORT, 'Termo publicado não pode ser alterado: publique uma versão nova'); END;
CREATE TRIGGER IF NOT EXISTS consent_terms_no_delete BEFORE DELETE ON consent_terms
BEGIN SELECT RAISE(ABORT, 'Termo publicado não pode ser apagado: publique uma versão nova'); END;

CREATE TABLE IF NOT EXISTS consent_acceptances (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL /* sem FK: a prova de ciência sobrevive à exclusão do usuário */,
  term_id TEXT NOT NULL REFERENCES consent_terms(id),
  version_number INTEGER NOT NULL,
  accepted_at TEXT NOT NULL DEFAULT (datetime('now')),
  device_hash TEXT,
  device_label TEXT,
  UNIQUE (user_id, term_id)
);
CREATE INDEX IF NOT EXISTS consent_acceptances_company_idx ON consent_acceptances(company_id, term_id);

CREATE TRIGGER IF NOT EXISTS consent_acceptances_no_update BEFORE UPDATE ON consent_acceptances
BEGIN SELECT RAISE(ABORT, 'Aceite de termo não pode ser alterado'); END;
CREATE TRIGGER IF NOT EXISTS consent_acceptances_no_delete BEFORE DELETE ON consent_acceptances
BEGIN SELECT RAISE(ABORT, 'Aceite de termo não pode ser apagado'); END;
