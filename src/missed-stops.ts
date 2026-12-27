import type { MissedStopRow } from "./missed-stops-model";
import { ALL_STOPS } from "./performance-queries";
import { routeDayCutoffsFor } from "./performance-service";
import { escapeLike, type VisitListFilters } from "./visit-list-filters";

/**
 * Paradas de Rota já encerrada sem nenhuma Visita que valha (anulada não vale), para a tela Visitas (ticket 15).
 * A Rota é a mesma da Cobertura (`ALL_STOPS`); a diferença é que aqui qualquer Visita, não só a completa, tira a parada da lista.
 */

const LIVE_VISIT = "SELECT 1 FROM visits v WHERE v.company_id=s.company_id AND v.annulled_at IS NULL";
const SAME_STOP_DAY = "v.promoter_id=s.promoter_id AND v.pdv_id=rs.pdv_id";
// Uma busca por caminho, cada uma no seu índice: com OR o SQLite lê todas as Visitas da Empresa para cada parada.
const NO_VISIT = [
  "v.route_stop_id=s.stop_id",
  `v.local_date=s.route_date AND ${SAME_STOP_DAY}`,
  // Visita antiga, gravada sem data local: vale o dia do início.
  `v.local_date IS NULL AND substr(v.started_at,1,10)=s.route_date AND ${SAME_STOP_DAY}`,
].map((match) => `NOT EXISTS (${LIVE_VISIT} AND ${match})`).join(" AND ");

export type MissedStopsQuery = {
  readonly companyId: string;
  /** Com valor, só a Região desse Supervisor. */
  readonly supervisorId: string | null;
  readonly filters: VisitListFilters;
  /** Dia mais antigo que ainda cabe na página pedida; vazio quando não há corte. */
  readonly notBefore: string;
  readonly limit: number;
};

export async function loadMissedStops(db: D1Database, query: MissedStopsQuery, now: Date = new Date()): Promise<MissedStopRow[]> {
  const { companyId, supervisorId, filters, notBefore, limit } = query;
  const from = [filters.from, notBefore, "0000-01-01"].sort().reverse()[0];
  const values: unknown[] = [companyId, from, filters.to || "9999-12-31", await routeDayCutoffsFor(db, companyId, now)];
  const next = (value: unknown): string => `?${values.push(value)}`;
  const conditions: string[] = [];
  if (supervisorId) conditions.push(`AND s.region_id=(SELECT region_id FROM users WHERE id=${next(supervisorId)} AND company_id=?1)`);
  if (filters.promoterId) conditions.push(`AND s.promoter_id=${next(filters.promoterId)}`);
  if (filters.q) {
    const pattern = `%${escapeLike(filters.q)}%`;
    conditions.push(`AND (p.name LIKE ${next(pattern)} ESCAPE '\\' OR p.clifor LIKE ${next(pattern)} ESCAPE '\\')`);
  }
  const sql = `${ALL_STOPS}
    SELECT 'stop:'||s.stop_id AS id,s.route_date AS local_date,p.id AS pdv_id,p.name AS pdv_name,p.clifor,u.id AS promoter_id,u.username AS promoter_name,
      j.state AS justification_state,j.text AS justification_text
    FROM stops s JOIN route_stops rs ON rs.id=s.stop_id
    JOIN pdvs p ON p.id=rs.pdv_id AND p.company_id=s.company_id
    JOIN users u ON u.id=s.promoter_id AND u.company_id=s.company_id
    LEFT JOIN stop_justifications j ON j.company_id=s.company_id AND j.promoter_id=s.promoter_id AND j.pdv_id=rs.pdv_id AND j.route_date=s.route_date
    WHERE s.closed=1 AND ${NO_VISIT}
    ${conditions.join("\n    ")}
    ORDER BY s.route_date DESC,u.username,p.name,s.stop_id LIMIT ${next(limit)}`;
  const rows = await db.prepare(sql).bind(...values).all<Omit<MissedStopRow, "missed_stop" | "status" | "started_at" | "completed_at">>();
  return rows.results.map((row) => ({ ...row, missed_stop: true, status: "NOT_ATTENDED", started_at: null, completed_at: null }));
}
