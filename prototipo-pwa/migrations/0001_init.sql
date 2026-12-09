-- PROTOTIPO DESCARTAVEL (ticket 17)
CREATE TABLE medicoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  criado_em TEXT NOT NULL,
  aparelho TEXT,
  rede TEXT,
  cidade TEXT,
  json TEXT NOT NULL
);

CREATE TABLE visitas (
  id TEXT PRIMARY KEY,
  criado_em TEXT NOT NULL,
  aparelho TEXT,
  pdv TEXT,
  nota INTEGER
);

CREATE TABLE sessoes (
  id TEXT PRIMARY KEY,
  usuario TEXT NOT NULL,
  expira_em TEXT NOT NULL
);
INSERT INTO sessoes (id, usuario, expira_em) VALUES ('sessao-de-teste', 'promotor-teste', '2099-01-01T00:00:00Z');

CREATE TABLE fotos (
  chave TEXT PRIMARY KEY,
  criado_em TEXT NOT NULL,
  aparelho TEXT,
  bytes INTEGER NOT NULL,
  origem TEXT
);

-- Teste 10: tabela com 2 indices, como o ticket de importacao assume.
CREATE TABLE pdv_teste (
  codigo TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  cidade TEXT,
  rede TEXT,
  lote TEXT NOT NULL
);
CREATE INDEX pdv_teste_lote ON pdv_teste (lote);
CREATE INDEX pdv_teste_cidade ON pdv_teste (cidade);

CREATE TABLE push_inscricoes (
  endpoint TEXT PRIMARY KEY,
  json TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  aparelho TEXT
);
