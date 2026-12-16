import type { DatabaseSync } from "node:sqlite";

/**
 * Grava a próxima revisão da Rota com a lista de agora (paradas não retiradas de PDV ativo), como o servidor faz em toda mudança.
 * Fixtures que inserem Rota e paradas direto no SQL chamam isto no fim: a Cobertura lê a revisão, não as paradas.
 */
export function snapshotRevision(sqlite: DatabaseSync, routeId: string, source = "created", createdAt?: string): void {
  sqlite.prepare(`INSERT INTO route_revisions (id,company_id,route_id,revision_number,source,stops_json,created_by,created_at)
    SELECT lower(hex(randomblob(16))),r.company_id,r.id,COALESCE((SELECT MAX(x.revision_number) FROM route_revisions x WHERE x.route_id=r.id),0)+1,?2,
      (SELECT COALESCE(json_group_array(pdv_id),'[]') FROM (SELECT rs.pdv_id AS pdv_id FROM route_stops rs JOIN pdvs p ON p.id=rs.pdv_id
        WHERE rs.route_id=r.id AND rs.removed_at IS NULL AND p.active=1 ORDER BY rs.order_index)),r.created_by,COALESCE(?3,datetime('now'))
    FROM routes r WHERE r.id=?1`).run(routeId, source, createdAt ?? null);
}

/** Registra que o app do Promotor recebeu a revisão de número `revisionNumber` da Rota. */
export function deliverRevision(sqlite: DatabaseSync, routeId: string, revisionNumber: number, deviceHash: string | null = null): void {
  sqlite.prepare(`INSERT OR IGNORE INTO route_revision_deliveries (id,company_id,route_id,revision_id,promoter_id,device_hash)
    SELECT lower(hex(randomblob(16))),r.company_id,r.id,rv.id,r.promoter_id,?3 FROM routes r JOIN route_revisions rv ON rv.route_id=r.id AND rv.revision_number=?2
    WHERE r.id=?1`).run(routeId, revisionNumber, deviceHash);
}
