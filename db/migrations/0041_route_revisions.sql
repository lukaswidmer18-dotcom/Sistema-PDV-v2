-- Revisão da Rota (spec rotas-nota-e-importacao, ticket 01).
-- Cada revisão guarda a lista ordenada de PDVs que a Rota tinha naquele momento (stops_json, só ids de PDV),
-- a origem da mudança e quem a fez. É só acréscimo: revisão nunca é alterada.
-- A lista conta as paradas não retiradas de PDV ativo, a mesma lista que o app recebe.
CREATE TABLE route_revisions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  route_id TEXT NOT NULL REFERENCES routes(id),
  revision_number INTEGER NOT NULL CHECK (revision_number >= 1),
  source TEXT NOT NULL,
  stops_json TEXT NOT NULL,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (route_id, revision_number)
);
CREATE INDEX route_revisions_company_idx ON route_revisions(company_id, route_id);

CREATE TRIGGER route_revisions_append_only
BEFORE UPDATE ON route_revisions
BEGIN
  SELECT RAISE(ABORT, 'Route revisions are append only');
END;

-- Toda Rota que já existe ganha a revisão 1 com a lista de agora (origem "backfill": sem autoria real da mudança).
INSERT INTO route_revisions (id, company_id, route_id, revision_number, source, stops_json, created_by, created_at)
SELECT lower(hex(randomblob(16))), r.company_id, r.id, 1, 'backfill',
  (SELECT COALESCE(json_group_array(pdv_id), '[]') FROM (
    SELECT rs.pdv_id FROM route_stops rs JOIN pdvs p ON p.id = rs.pdv_id
    WHERE rs.route_id = r.id AND rs.removed_at IS NULL AND p.active = 1 ORDER BY rs.order_index)),
  r.created_by, r.created_at
FROM routes r;

-- A parada retirada pode voltar à mesma Rota: a reativação limpa os quatro campos de retirada de uma vez.
-- Qualquer outra mudança nos campos de retirada continua proibida (as regras abaixo são as da migration 0008,
-- com a exceção da reativação completa).
DROP TRIGGER route_stop_removal_metadata_update;
CREATE TRIGGER route_stop_removal_metadata_update
BEFORE UPDATE OF removed_at, removed_by, removal_reason ON route_stops
WHEN (OLD.removed_at IS NOT NULL
    AND NOT (NEW.removed_at IS NULL AND NEW.removed_by IS NULL AND NEW.removal_reason IS NULL AND NEW.removed_order_index IS NULL)
    AND (
      NEW.removed_at IS NOT OLD.removed_at
      OR NEW.removed_by IS NOT OLD.removed_by
      OR NEW.removal_reason IS NOT OLD.removal_reason
    ))
  OR (NEW.removed_at IS NULL AND (NEW.removed_by IS NOT NULL OR NEW.removal_reason IS NOT NULL))
  OR (NEW.removed_at IS NOT NULL AND (NEW.removed_by IS NULL OR NEW.removal_reason IS NULL))
  OR (NEW.removed_at IS NULL AND NEW.removed_order_index IS NOT NULL)
  OR (NEW.removed_at IS NOT NULL AND NEW.removed_order_index IS NULL)
  OR (OLD.removed_at IS NOT NULL AND NEW.removed_at IS NOT NULL AND NEW.removed_order_index IS NOT OLD.removed_order_index)
  OR (NEW.removed_by IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM routes r JOIN users u ON u.id = NEW.removed_by
    WHERE r.id = NEW.route_id AND r.company_id = u.company_id
  ))
BEGIN
  SELECT RAISE(ABORT, 'Invalid route stop removal metadata');
END;
