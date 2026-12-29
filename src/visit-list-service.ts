/**
 * Lista de Visitas com os filtros da tela Visitas. A mesma consulta serve `GET /api/visits` e a exportação (spec
 * pendencias-e-paineis, ticket 08), para o arquivo ter exatamente o que a tela mostra.
 * O escopo (Empresa, Região do Supervisor ou Promotor dono) é montado aqui, a partir de quem pede.
 */
import { loadMissedStops } from "./missed-stops";
import { mergeByDay, oldestDay } from "./missed-stops-model";
import { SEQUENCE_MARK_SQL } from "./visit-detail-routes";
import { visitFilterSql, type VisitListFilters } from "./visit-list-filters";

export type VisitListQuery = {
  readonly companyId: string;
  readonly viewerId: string;
  readonly scope: "company" | "region" | "own";
  readonly filters: VisitListFilters;
  /** `null` é a lista sem paginação (as 200 mais novas). */
  readonly window: { readonly offset: number; readonly size: number } | null;
  /** Intercala as Paradas sem Visita (ticket 15). Exige `window`. */
  readonly withStops: boolean;
  readonly showLocation: boolean;
};

export type VisitListResult = { readonly rows: ReadonlyArray<Record<string, unknown>>; readonly hasMore: boolean };

const LOCATION_COLUMNS = ["start_latitude", "start_longitude", "start_accuracy", "end_latitude", "end_longitude", "end_accuracy"] as const;

const withoutLocation = (row: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(row).filter(([key]) => !(LOCATION_COLUMNS as readonly string[]).includes(key)));

export async function loadVisitList(db: D1Database, query: VisitListQuery): Promise<VisitListResult> {
  const { companyId, viewerId, scope, filters, window, withStops, showLocation } = query;
  const own = scope === "own";
  const supervisor = scope === "region";
  const values: unknown[] = [companyId];
  if (own || supervisor) values.push(viewerId);
  // No painel a Visita anulada só aparece no filtro "Anulada"; o Promotor continua vendo a dele.
  const filterSql = visitFilterSql(filters, values.length + 1, !own);
  values.push(...filterSql.values);
  let limitClause = "LIMIT 200";
  if (window) {
    // Com paradas, a página só é cortada depois de intercalar: lê as Visitas desde o começo.
    values.push(withStops ? window.offset + window.size + 1 : window.size + 1);
    const limitIndex = values.length;
    values.push(withStops ? 0 : window.offset);
    limitClause = `LIMIT ?${limitIndex} OFFSET ?${values.length}`;
  }
  const locationColumns = showLocation ? `,${LOCATION_COLUMNS.map((column) => `v.${column}`).join(",")}` : "";
  const sql = `SELECT v.id,v.pdv_id,v.promoter_id,v.route_stop_id,v.local_date,v.annulled_at,v.annulment_reason,v.status,v.started_at,v.completed_at,v.boxes_generated,v.sequence_justification,v.incomplete_reason${locationColumns},u.username AS promoter_name,p.name AS pdv_name,p.clifor,
      ${SEQUENCE_MARK_SQL}
    FROM visits v JOIN users u ON u.id=v.promoter_id JOIN pdvs p ON p.id=v.pdv_id
    LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
    WHERE v.company_id=?1 ${own ? "AND v.promoter_id=?2" : ""}
      ${supervisor ? "AND COALESCE(j.region_id,u.region_id)=(SELECT region_id FROM users WHERE id=?2 AND company_id=?1)" : ""}
      ${filterSql.sql}
    ORDER BY v.started_at DESC ${limitClause}`;
  const result = await db.prepare(sql).bind(...values).all<Record<string, unknown>>();
  let listed: Array<Record<string, unknown>> = result.results;
  if (withStops && window) {
    const limit = window.offset + window.size + 1;
    // Lista de Visitas cheia: parada mais antiga que a última delas não cabe nesta página, então nem é lida.
    const stops = await loadMissedStops(db, { companyId, supervisorId: supervisor ? viewerId : null, filters, notBefore: listed.length === limit ? oldestDay(listed) : "", limit });
    listed = mergeByDay<Record<string, unknown>, Record<string, unknown>>(listed, stops).slice(window.offset);
  }
  if (!window) return { rows: showLocation ? listed : listed.map(withoutLocation), hasMore: false };
  const rows = listed.slice(0, window.size);
  return { rows: showLocation ? rows : rows.map(withoutLocation), hasMore: listed.length > window.size };
}
