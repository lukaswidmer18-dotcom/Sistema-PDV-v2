/**
 * Dia sem Rota: leitura, marcação e remoção (spec rotas-nota-e-importacao, ticket 03).
 *
 * Marcar grava a marca e esvazia as Rotas já criadas nas datas dela (revisão de origem `day_off`, a lista anterior continua no histórico).
 * A Rota esvaziada continua existindo, sem entradas, e a Cobertura não conta denominador para ela. A Repetição lê as marcas e não cria
 * Rota nessas datas. O Admin ainda pode montar uma Rota à mão num Dia sem Rota: ela vira exceção e nunca é esvaziada de novo sozinha.
 */
import { localDateInTimeZone } from "./visit-domain";
import { editStatements, type EditableStop } from "./route-revisions";
import { datesBetween, effectiveEnd, marksCover, type DayOffInput, type DayOffMarkRange } from "./route-day-off-domain";

/** Rotas esvaziadas numa só chamada. Passou disso, o Admin marca em períodos menores (cada Rota é uma `batch()` própria). */
export const DAY_OFF_MAX_ROUTES = 200;

export type DayOffTarget = { scope: "promoter" | "region"; id: string; name: string; regionId: string; timeZone: string };
export type DayOffRefusal = { ok: false; status: 404 | 409; code: string; error: string };
export type AffectedRoute = { routeId: string; promoterId: string; promoterName: string; routeDate: string; pdvCount: number; visits: { completed: number; inProgress: number } };

/** Resolve o alvo da marca na Empresa da sessão. Sem Região (e sem fuso) não há "hoje" para checar o dia fechado. */
export async function resolveDayOffTarget(db: D1Database, companyId: string, input: Pick<DayOffInput, "scope" | "targetId">): Promise<{ ok: true; target: DayOffTarget } | DayOffRefusal> {
  if (input.scope === "promoter") {
    const row = await db.prepare(`SELECT u.id,u.username AS name,u.region_id,region.time_zone FROM users u
      LEFT JOIN regions region ON region.id=u.region_id AND region.company_id=u.company_id
      WHERE u.id=?1 AND u.company_id=?2 AND u.role IN ('promotor','promotor_terceiro')`).bind(input.targetId, companyId).first<{ id: string; name: string; region_id: string | null; time_zone: string | null }>();
    if (!row) return { ok: false, status: 404, code: "not_found", error: "Promotor não encontrado" };
    if (!row.region_id || !row.time_zone) return { ok: false, status: 409, code: "promoter_without_region", error: "O Promotor está sem Região: sem Região não há dia local para marcar" };
    return { ok: true, target: { scope: "promoter", id: row.id, name: row.name, regionId: row.region_id, timeZone: row.time_zone } };
  }
  const region = await db.prepare("SELECT id,name,time_zone FROM regions WHERE id=?1 AND company_id=?2").bind(input.targetId, companyId).first<{ id: string; name: string; time_zone: string | null }>();
  if (!region) return { ok: false, status: 404, code: "not_found", error: "Região não encontrada" };
  if (!region.time_zone) return { ok: false, status: 409, code: "region_without_time_zone", error: "A Região não tem fuso horário" };
  return { ok: true, target: { scope: "region", id: region.id, name: region.name, regionId: region.id, timeZone: region.time_zone } };
}

/** Hoje no dia local da Região do alvo. */
export function targetToday(target: DayOffTarget, now: Date): string {
  return localDateInTimeZone(now, target.timeZone) ?? now.toISOString().slice(0, 10);
}

type AffectedRow = { route_id: string; promoter_id: string; promoter_name: string; route_date: string; stop_count: number; completed: number; in_progress: number };

/**
 * Rotas já criadas, no período da marca, que ficariam sem entradas: só as que ainda têm PDV ativo na lista, de hoje em diante e não apagadas.
 * `truncated` avisa que passou do teto e a marca precisa ser dividida.
 */
export async function loadAffectedRoutes(db: D1Database, companyId: string, target: DayOffTarget, input: Pick<DayOffInput, "startDate" | "endDate">): Promise<{ routes: AffectedRoute[]; truncated: boolean }> {
  const scopeClause = target.scope === "promoter" ? "r.promoter_id=?4" : "u.region_id=?4 AND u.active=1 AND u.role IN ('promotor','promotor_terceiro')";
  const rows = await db.prepare(`SELECT r.id AS route_id,r.promoter_id,u.username AS promoter_name,r.route_date,
      (SELECT COUNT(*) FROM route_stops rs WHERE rs.route_id=r.id AND rs.removed_at IS NULL) AS stop_count,
      (SELECT COUNT(*) FROM visits v JOIN route_stops rs ON rs.id=v.route_stop_id WHERE rs.route_id=r.id AND v.annulled_at IS NULL AND v.status='COMPLETED') AS completed,
      (SELECT COUNT(*) FROM visits v JOIN route_stops rs ON rs.id=v.route_stop_id WHERE rs.route_id=r.id AND v.annulled_at IS NULL AND v.status='IN_PROGRESS') AS in_progress
    FROM routes r JOIN users u ON u.id=r.promoter_id AND u.company_id=r.company_id
    WHERE r.company_id=?1 AND r.deleted_at IS NULL AND r.route_date BETWEEN ?2 AND ?3 AND ${scopeClause}
    ORDER BY r.route_date,u.username`).bind(companyId, input.startDate, input.endDate, target.scope === "promoter" ? target.id : target.regionId).all<AffectedRow>();
  const filled = rows.results.filter((row) => Number(row.stop_count) > 0);
  return {
    routes: filled.slice(0, DAY_OFF_MAX_ROUTES).map((row) => ({
      routeId: row.route_id, promoterId: row.promoter_id, promoterName: row.promoter_name, routeDate: row.route_date, pdvCount: Number(row.stop_count),
      visits: { completed: Number(row.completed), inProgress: Number(row.in_progress) },
    })),
    truncated: filled.length > DAY_OFF_MAX_ROUTES,
  };
}

/**
 * Grava a marca e esvazia as Rotas afetadas. A marca vai primeiro: se uma Rota falhar, a marca vale e a Repetição não a refaz como
 * "Repetição" (desejado vazio no dia). As Rotas são lidas de novo depois da marca, para pegar a que a rotina diária criou entre a
 * confirmação e a gravação; `confirmedCount` (o que o Admin viu) só serve para contar falha quando nem a leitura funciona.
 * Cada Rota é uma `batch()` própria e lê as paradas na hora, para a revisão `day_off` registrar a lista que de fato saiu.
 */
export async function createDayOff(db: D1Database, companyId: string, actorId: string, target: DayOffTarget, input: DayOffInput, confirmedCount: number): Promise<{ id: string; emptied: number; failed: number }> {
  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO route_day_offs (id,company_id,scope,promoter_id,region_id,start_date,end_date,reason,created_by) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)`)
    .bind(id, companyId, target.scope, target.scope === "promoter" ? target.id : null, target.scope === "region" ? target.id : null, input.startDate, input.endDate, input.reason, actorId).run();
  let affected: AffectedRoute[];
  try { affected = (await loadAffectedRoutes(db, companyId, target, input)).routes; }
  catch (error) {
    // A marca já vale: nada de segunda marca ao tentar de novo. O Admin vê a falha e esvazia a Rota à mão (ou a próxima edição confere).
    console.error("Falha ao listar Rotas de Dia sem Rota", error instanceof Error ? error.message : "erro desconhecido");
    return { id, emptied: 0, failed: Math.max(1, confirmedCount) };
  }
  let emptied = 0;
  let failed = 0;
  for (const route of affected) {
    try {
      const stops = await db.prepare("SELECT id,pdv_id,order_index,removed_at FROM route_stops WHERE route_id=?1").bind(route.routeId).all<EditableStop>();
      await db.batch(editStatements(db, route.routeId, actorId, stops.results, [], "day_off", actorId, input.reason));
      emptied += 1;
    } catch (error) {
      console.error("Falha ao esvaziar Rota em Dia sem Rota", error instanceof Error ? error.message : "erro desconhecido");
      failed += 1;
    }
  }
  return { id, emptied, failed };
}

export type DayOffRow = {
  id: string; scope: "promoter" | "region"; promoter_id: string | null; region_id: string | null; start_date: string; end_date: string; reason: string | null;
  created_at: string; removed_from: string | null; created_by_name: string; promoter_name: string | null; region_name: string | null; target_region_id: string | null;
};

/** Marcas que ainda valem em algum dia de `from` a `to`. `regionId` restringe à Região (Supervisor): marca da Região ou de Promotor dela. */
export async function listDayOffs(db: D1Database, companyId: string, from: string, to: string, regionId: string | null): Promise<DayOffRow[]> {
  const rows = await db.prepare(`SELECT d.id,d.scope,d.promoter_id,d.region_id,d.start_date,d.end_date,d.reason,d.created_at,d.removed_from,
      cu.username AS created_by_name,pu.username AS promoter_name,rg.name AS region_name,COALESCE(d.region_id,pu.region_id) AS target_region_id
    FROM route_day_offs d JOIN users cu ON cu.id=d.created_by
    LEFT JOIN users pu ON pu.id=d.promoter_id AND pu.company_id=d.company_id
    LEFT JOIN regions rg ON rg.id=COALESCE(d.region_id,pu.region_id) AND rg.company_id=d.company_id
    WHERE d.company_id=?1 AND d.start_date<=?3 AND d.end_date>=?2 AND (d.removed_from IS NULL OR (d.removed_from>?2 AND d.removed_from>d.start_date))
      AND (?4 IS NULL OR COALESCE(d.region_id,pu.region_id)=?4)
    ORDER BY d.start_date,d.created_at`).bind(companyId, from, to, regionId).all<DayOffRow>();
  return rows.results.filter((row) => effectiveEnd(row) !== null);
}

/** Datas de `from` a `to` em que o Promotor está em Dia sem Rota (marca dele ou da Região atual dele). */
export async function dayOffDatesFor(db: D1Database, companyId: string, promoter: { id: string; region_id: string | null }, from: string, to: string): Promise<Set<string>> {
  const rows = await db.prepare(`SELECT scope,promoter_id,region_id,start_date,end_date,removed_from FROM route_day_offs
    WHERE company_id=?1 AND start_date<=?3 AND end_date>=?2 AND (promoter_id=?4 OR (?5 IS NOT NULL AND region_id=?5))`)
    .bind(companyId, from, to, promoter.id, promoter.region_id).all<DayOffMarkRange>();
  if (!rows.results.length) return new Set();
  return new Set(datesBetween(from, to).filter((date) => marksCover(rows.results, promoter, date)));
}

export type RemovalOutcome = { ok: true; scope: "promoter" | "region"; promoterId: string | null; regionId: string; removedFrom: string } | DayOffRefusal;

/**
 * Remove a marca a partir de hoje (dia local da Região): os dias passados continuam marcados. Marca já encerrada, ou já removida, é recusada.
 * Quem refaz as Rotas é quem chama (Repetição), depois.
 */
export async function removeDayOff(db: D1Database, companyId: string, actorId: string, markId: string, now: Date): Promise<RemovalOutcome> {
  const mark = await db.prepare("SELECT id,scope,promoter_id,region_id,start_date,end_date,removed_at FROM route_day_offs WHERE id=?1 AND company_id=?2").bind(markId, companyId)
    .first<{ id: string; scope: "promoter" | "region"; promoter_id: string | null; region_id: string | null; start_date: string; end_date: string; removed_at: string | null }>();
  if (!mark || mark.removed_at) return { ok: false, status: 404, code: "not_found", error: "Dia sem Rota não encontrado" };
  const resolved = await resolveDayOffTarget(db, companyId, { scope: mark.scope, targetId: (mark.scope === "promoter" ? mark.promoter_id : mark.region_id) as string });
  const today = resolved.ok ? targetToday(resolved.target, now) : now.toISOString().slice(0, 10);
  const removedFrom = mark.start_date > today ? mark.start_date : today;
  if (removedFrom > mark.end_date) return { ok: false, status: 409, code: "day_off_closed", error: "Este Dia sem Rota já terminou: o passado não muda" };
  const result = await db.prepare("UPDATE route_day_offs SET removed_at=datetime('now'),removed_by=?3,removed_from=?4 WHERE id=?1 AND company_id=?2 AND removed_at IS NULL")
    .bind(markId, companyId, actorId, removedFrom).run();
  if (!result.meta.changes) return { ok: false, status: 404, code: "not_found", error: "Dia sem Rota não encontrado" };
  const regionId = resolved.ok ? resolved.target.regionId : mark.region_id ?? "";
  return { ok: true, scope: mark.scope, promoterId: mark.promoter_id, regionId, removedFrom };
}
