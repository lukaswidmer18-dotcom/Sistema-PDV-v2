-- Entrega da Revisão da Rota (spec rotas-nota-e-importacao, ticket 01, parte 2).
-- O pacote do dia registra qual revisão de cada Rota o Promotor recebeu, de qual Aparelho e quando.
-- A Cobertura de uma Rota fechada passa a ler a última revisão entregue, e a Visita guarda a revisão que o app tinha ao começar.

CREATE TABLE route_revision_deliveries (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  route_id TEXT NOT NULL REFERENCES routes(id),
  revision_id TEXT NOT NULL REFERENCES route_revisions(id),
  promoter_id TEXT NOT NULL REFERENCES users(id),
  device_hash TEXT,
  delivered_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Entregar de novo a mesma revisão, ao mesmo Aparelho, não duplica o registro.
CREATE UNIQUE INDEX route_revision_deliveries_once ON route_revision_deliveries(route_id, revision_id, promoter_id, COALESCE(device_hash, ''));
CREATE INDEX route_revision_deliveries_route_idx ON route_revision_deliveries(company_id, route_id);

-- Revisão que o app do Promotor tinha quando a Visita começou; nula quando nenhum pacote com essa Rota tinha sido entregue.
ALTER TABLE visits ADD COLUMN route_revision_id TEXT REFERENCES route_revisions(id);
