/**
 * "Seu mês" do Promotor (ticket 12, item 17; ticket 29): Nota média e Cobertura do mês corrente, a própria posição no
 * Ranking ("12º de 40") e os PDVs que hoje contam como não visitados. Nunca devolve nome nem nota de colega (ticket 05):
 * o Ranking da Empresa é calculado no servidor e só a posição e o total saem daqui.
 *
 * A Justificativa ainda não existe no sistema; enquanto isso, todo PDV de Rota fechada sem Visita completa conta como
 * não visitado. Quando a Justificativa existir, ela entra em `uncovered` (estado) e na Cobertura sem mudar este contrato.
 */
import { uncoveredStopsQuery } from "./performance-queries";
import { routeDayCutoffs } from "./performance-domain";
import { companyLocalDate, loadPerformance } from "./performance-service";
import { localDateInTimeZone } from "./visit-domain";

export type UncoveredStop = { routeDate: string; pdvName: string; clifor: string };
export type PromoterMonth = {
  from: string;
  to: string;
  /** Nota média 0 a 100; `null` quando nenhuma Visita completa do mês tem nota. */
  score: number | null;
  scoredVisits: number;
  /** Cobertura em %; `null` sem paradas encerradas ("sem dado", nunca 0). */
  coverage: number | null;
  planned: number;
  covered: number;
  position: number | null;
  total: number;
  /** Por que não há posição ("sem Rota fechada no período"); `null` quando há. */
  noPositionReason: string | null;
  uncovered: UncoveredStop[];
};

async function promoterToday(db: D1Database, companyId: string, promoterId: string, now: Date): Promise<string> {
  const row = await db.prepare(`SELECT r.id AS region_id,r.time_zone FROM users u JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id
    WHERE u.id=?1 AND u.company_id=?2`).bind(promoterId, companyId).first<{ region_id: string; time_zone: string }>();
  return (row ? localDateInTimeZone(now, row.time_zone) : null) ?? await companyLocalDate(db, companyId, now);
}

export async function loadPromoterMonth(db: D1Database, actor: { id: string; company_id: string }, now: Date = new Date()): Promise<PromoterMonth> {
  const to = await promoterToday(db, actor.company_id, actor.id, now);
  const from = `${to.slice(0, 7)}-01`;
  const performance = await loadPerformance(db, { companyId: actor.company_id, from, to, kind: "company" }, now);
  const own = performance.promoters.find((row) => row.id === actor.id);
  const regions = await db.prepare("SELECT id,time_zone FROM regions WHERE company_id=?1").bind(actor.company_id).all<{ id: string; time_zone: string }>();
  const cutoffs = JSON.stringify(routeDayCutoffs(regions.results, now));
  const uncovered = await db.prepare(uncoveredStopsQuery).bind(actor.company_id, from, to, cutoffs, actor.id)
    .all<{ route_date: string; pdv_name: string; clifor: string }>();
  return {
    from, to,
    score: own?.score ?? null,
    scoredVisits: own?.scoredVisits ?? 0,
    coverage: own?.coverage ?? null,
    planned: own?.planned ?? 0,
    covered: own?.covered ?? 0,
    position: own?.position ?? null,
    total: performance.ranking.ranked,
    noPositionReason: own ? own.noPositionReason : "sem Rota fechada no período",
    uncovered: uncovered.results.map((row) => ({ routeDate: row.route_date, pdvName: row.pdv_name, clifor: row.clifor })),
  };
}
