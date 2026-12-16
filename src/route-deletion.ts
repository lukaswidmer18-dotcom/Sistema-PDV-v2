/**
 * Apagar Rota (spec rotas-nota-e-importacao, ticket 10).
 *
 * Apagar é "esconder com trilha": as paradas ficam retiradas (origem `route_deleted`), a Rota ganha `deleted_at`, `deleted_by` e o motivo,
 * e uma revisão final registra quem apagou e quando. A lista que a Rota tinha continua na revisão anterior, e o histórico mostra o que saiu.
 * Nada é removido do banco: Visitas e Notas nunca são apagadas. O que a Visita já iniciada ou concluída fez continua valendo.
 */
import { revisionStatement } from "./route-revisions";

export const DELETION_REASON_MIN = 10;
export const DELETION_REASON_MAX = 500;
const PARK_OFFSET = 1_000_000;

export const deletionReasonOk = (reason: string): boolean => reason.length >= DELETION_REASON_MIN && reason.length <= DELETION_REASON_MAX;

/** Instruções, para uma única `batch()`: retira as paradas, marca a Rota como apagada e grava a revisão final com o motivo. */
export function deletionStatements(db: D1Database, routeId: string, actorId: string, reason: string): D1PreparedStatement[] {
  return [
    db.prepare(`UPDATE route_stops SET removed_at=datetime('now'),removed_by=?2,removal_reason='route_deleted',removed_order_index=order_index,order_index=-(rowid+?3)
      WHERE route_id=?1 AND removed_at IS NULL`).bind(routeId, actorId, PARK_OFFSET),
    db.prepare("UPDATE routes SET deleted_at=datetime('now'),deleted_by=?2,deletion_reason=?3 WHERE id=?1 AND deleted_at IS NULL").bind(routeId, actorId, reason),
    revisionStatement(db, routeId, "route_deleted", actorId, reason),
  ];
}

/** Uma Rota apagada volta a existir (criada de novo para a mesma data): limpa a marca; a trilha de revisões continua. */
export function undeleteStatement(db: D1Database, routeId: string): D1PreparedStatement {
  return db.prepare("UPDATE routes SET deleted_at=NULL,deleted_by=NULL,deletion_reason=NULL WHERE id=?1 AND deleted_at IS NOT NULL").bind(routeId);
}

export type DeletionImpact = {
  pdvs: Array<{ pdvId: string; pdvName: string }>;
  visits: { completed: number; inProgress: number; other: number };
  delivered: boolean;
  coverage: string;
};

type ImpactStop = { pdv_id: string; pdv_name: string };

/** O que muda ao apagar: PDVs da Rota, Visitas já ligadas a ela e o efeito na Cobertura. O Admin lê isto antes de confirmar. */
export async function loadDeletionImpact(db: D1Database, companyId: string, routeId: string): Promise<DeletionImpact> {
  const [stops, visits, delivered] = await Promise.all([
    db.prepare(`SELECT rs.pdv_id,p.name AS pdv_name FROM route_stops rs JOIN pdvs p ON p.id=rs.pdv_id AND p.company_id=?1
      WHERE rs.route_id=?2 AND rs.removed_at IS NULL ORDER BY rs.order_index`).bind(companyId, routeId).all<ImpactStop>(),
    db.prepare(`SELECT v.status AS status,COUNT(*) AS n FROM visits v JOIN route_stops rs ON rs.id=v.route_stop_id
      WHERE v.company_id=?1 AND rs.route_id=?2 AND v.annulled_at IS NULL GROUP BY v.status`).bind(companyId, routeId).all<{ status: string; n: number }>(),
    db.prepare("SELECT 1 AS delivered FROM route_revision_deliveries WHERE company_id=?1 AND route_id=?2 LIMIT 1").bind(companyId, routeId).first(),
  ]);
  const count = (status: string) => Number(visits.results.find((row) => row.status === status)?.n ?? 0);
  const completed = count("COMPLETED");
  const inProgress = count("IN_PROGRESS");
  const total = visits.results.reduce((sum, row) => sum + Number(row.n), 0);
  return {
    pdvs: stops.results.map((stop) => ({ pdvId: stop.pdv_id, pdvName: stop.pdv_name })),
    visits: { completed, inProgress, other: total - completed - inProgress },
    delivered: Boolean(delivered),
    coverage: "A Rota apagada sai da Cobertura: não entra no denominador, nem a favor nem contra o Promotor. As Visitas e as Notas já feitas continuam valendo.",
  };
}
