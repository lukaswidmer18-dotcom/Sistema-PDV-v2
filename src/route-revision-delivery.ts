/**
 * Entrega da Revisão da Rota (spec rotas-nota-e-importacao, ticket 01, parte 2).
 *
 * O pacote do dia registra qual revisão de cada Rota o Promotor recebeu. Isso responde "o que o app tinha": a Visita guarda essa
 * revisão ao começar, e a Cobertura de uma Rota fechada usa a última revisão entregue em vez da lista atual de paradas.
 */
import type { RouteStopForOrder } from "./route-order";

export type DeliveredStops = { routeId: string; revisionId: string; stops: RouteStopForOrder[] };

/**
 * Registra a revisão mais nova das Rotas de hoje em diante do Promotor. Rota de dia passado fica de fora: depois do dia não há
 * mais revisão nova, e uma entrega tardia não pode mudar a Cobertura de um dia que já fechou.
 * Repetir a entrega da mesma revisão, do mesmo Aparelho, é ignorado pelo índice único. Rode ANTES de ler as Rotas do pacote:
 * se o Admin editar no meio, a revisão registrada fica igual ou mais antiga que a lista que o app recebeu, nunca mais nova.
 */
export function deliveryStatement(db: D1Database, companyId: string, promoterId: string, fromDate: string, throughDate: string, deviceHash: string | null): D1PreparedStatement {
  return db.prepare(`INSERT OR IGNORE INTO route_revision_deliveries (id,company_id,route_id,revision_id,promoter_id,device_hash)
    SELECT lower(hex(randomblob(16))),r.company_id,r.id,rv.id,r.promoter_id,?5
    FROM routes r JOIN route_revisions rv ON rv.route_id=r.id
      AND rv.revision_number=(SELECT MAX(x.revision_number) FROM route_revisions x WHERE x.route_id=r.id)
    WHERE r.company_id=?1 AND r.promoter_id=?2 AND r.route_date BETWEEN ?3 AND ?4 AND r.deleted_at IS NULL`)
    .bind(companyId, promoterId, fromDate, throughDate, deviceHash);
}

type DeliveredRow = { route_id: string; revision_id: string; route_stop_id: string; pdv_id: string; pdv_name: string; completed: number };

/**
 * Paradas da Rota do dia como o app do Promotor as recebeu: a lista da última revisão entregue, na ordem dela.
 * Inclui PDV que o Admin retirou depois da entrega (a parada continua existindo, com o mesmo id, para a Visita ficar "na rota").
 * Devolve `null` quando nenhuma revisão dessa Rota foi entregue ao Promotor, ou quando a Rota foi apagada: a Visita iniciada depois da exclusão é "fora da rota".
 */
export async function loadDeliveredStops(db: D1Database, companyId: string, promoterId: string, routeDate: string): Promise<DeliveredStops | null> {
  const rows = await db.prepare(`SELECT rv.route_id,rv.id AS revision_id,rs.id AS route_stop_id,rs.pdv_id,p.name AS pdv_name,
      EXISTS (SELECT 1 FROM visits v WHERE v.route_stop_id=rs.id AND v.status='COMPLETED' AND v.annulled_at IS NULL) AS completed
    FROM route_revisions rv JOIN json_each(rv.stops_json) je
    JOIN route_stops rs ON rs.route_id=rv.route_id AND rs.pdv_id=je.value
    JOIN pdvs p ON p.id=rs.pdv_id AND p.company_id=?1
    WHERE rv.id=(SELECT d.revision_id FROM route_revision_deliveries d JOIN routes r ON r.id=d.route_id JOIN route_revisions x ON x.id=d.revision_id
      WHERE r.company_id=?1 AND r.promoter_id=?2 AND r.route_date=?3 AND r.deleted_at IS NULL AND d.promoter_id=?2 ORDER BY x.revision_number DESC LIMIT 1)
    ORDER BY je.key`).bind(companyId, promoterId, routeDate).all<DeliveredRow>();
  const first = rows.results[0];
  if (!first) return deliveredEmpty(db, companyId, promoterId, routeDate);
  return {
    routeId: first.route_id,
    revisionId: first.revision_id,
    stops: rows.results.map((row) => ({ routeStopId: row.route_stop_id, pdvId: row.pdv_id, pdvName: row.pdv_name, completed: row.completed === 1 })),
  };
}

/** Revisão entregue com lista vazia (o Admin retirou tudo): a Rota existe e o app a recebeu sem paradas. */
async function deliveredEmpty(db: D1Database, companyId: string, promoterId: string, routeDate: string): Promise<DeliveredStops | null> {
  const row = await db.prepare(`SELECT d.route_id,d.revision_id FROM route_revision_deliveries d JOIN routes r ON r.id=d.route_id
    JOIN route_revisions x ON x.id=d.revision_id
    WHERE r.company_id=?1 AND r.promoter_id=?2 AND r.route_date=?3 AND r.deleted_at IS NULL AND d.promoter_id=?2 ORDER BY x.revision_number DESC LIMIT 1`)
    .bind(companyId, promoterId, routeDate).first<{ route_id: string; revision_id: string }>();
  return row ? { routeId: row.route_id, revisionId: row.revision_id, stops: [] } : null;
}
