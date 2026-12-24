/**
 * Repetição de Rotas: leitura, salvamento e geração das Rotas reais (spec rotas-nota-e-importacao, ticket 02).
 *
 * A geração roda ao salvar a Repetição, depois de mudança de Região ou de PDV e na rotina agendada. É sempre a mesma função, e rodá-la duas
 * vezes seguidas não muda nada: ela compara o que a grade pede com o que a Rota tem e só escreve a diferença.
 *
 * Quem manda em cada Rota (sem coluna nova, a origem sai das revisões): vale a ÚLTIMA revisão de intenção (`repetition`, `created`,
 * `manual_edit`, `import`, `backfill`). Se for `repetition`, a Rota é da Repetição e pode ser refeita; qualquer outra é exceção e fica como o
 * Admin deixou. Retirada feita pelo sistema (`region_transfer`, `pdv_deactivated`, `pdv_reactivated`) e `route_deleted` não são intenção.
 * Rota apagada também é exceção. "Voltar à repetição" grava uma revisão `repetition` e devolve a Rota à grade.
 */
import { selectIn, insertStatements } from "./import-plan";
import { localDateInTimeZone } from "./visit-domain";
import { editStatements, revisionStatement, type EditableStop } from "./route-revisions";
import { undeleteStatement } from "./route-deletion";
import { dayOffDatesFor } from "./route-day-off";
import { cyclePosition, flattenGrid, horizonDates, sameList, suspensionOf, type RepetitionInput } from "./route-repetition-domain";

export type RepetitionRow = {
  id: string; promoter_id: string; cycle_weeks: number; start_date: string; created_by: string; created_at: string; updated_by: string; updated_at: string;
  updated_by_name: string | null;
};
export type EntryRow = { week_index: number; weekday: number; pdv_id: string; order_index: number; pdv_name: string; clifor: string; pdv_active: number; pdv_region_id: string | null };
export type PromoterInfo = { id: string; username: string; role: string; active: number; region_id: string | null; time_zone: string | null };
export type StoredRepetition = { row: RepetitionRow; entries: EntryRow[] };

export type DayState = "none" | "pending" | "generated" | "exception" | "deleted";
/** `dayOff`: a data é Dia sem Rota do Promotor (ou da Região dele). A grade não vale ali: o desejado é sempre vazio. */
export type DayPlan = { date: string; state: DayState; routeId: string | null; desired: string[]; current: string[]; stops: EditableStop[]; dayOff: boolean };
export type GenerationResult = { status: "done" | "no_repetition" | "promoter_unavailable"; created: number; updated: number; unchanged: number; exceptions: number; failed: number };

/** Revisões que dizem o que o Admin (ou o sistema, pela Repetição) quis para a lista da Rota. As demais só ajustam a lista a mudanças de cadastro. */
const INTENT_SOURCES = "'repetition','created','manual_edit','import','backfill','copy','planner'";

export async function loadPromoter(db: D1Database, companyId: string, promoterId: string): Promise<PromoterInfo | null> {
  return db.prepare(`SELECT u.id,u.username,u.role,u.active,u.region_id,region.time_zone FROM users u
    LEFT JOIN regions region ON region.id=u.region_id AND region.company_id=u.company_id
    WHERE u.id=?1 AND u.company_id=?2 AND u.role IN ('promotor','promotor_terceiro')`).bind(promoterId, companyId).first<PromoterInfo>();
}

export async function loadRepetition(db: D1Database, companyId: string, promoterId: string): Promise<StoredRepetition | null> {
  const row = await db.prepare(`SELECT rep.id,rep.promoter_id,rep.cycle_weeks,rep.start_date,rep.created_by,rep.created_at,rep.updated_by,rep.updated_at,u.username AS updated_by_name
    FROM route_repetitions rep LEFT JOIN users u ON u.id=rep.updated_by AND u.company_id=rep.company_id
    WHERE rep.company_id=?1 AND rep.promoter_id=?2`).bind(companyId, promoterId).first<RepetitionRow>();
  if (!row) return null;
  const entries = await db.prepare(`SELECT e.week_index,e.weekday,e.pdv_id,e.order_index,p.name AS pdv_name,p.clifor,p.active AS pdv_active,p.region_id AS pdv_region_id
    FROM route_repetition_entries e JOIN pdvs p ON p.id=e.pdv_id WHERE e.repetition_id=?1 ORDER BY e.week_index,e.weekday,e.order_index`).bind(row.id).all<EntryRow>();
  return { row, entries: entries.results };
}

/** Hoje no dia local da Região do Promotor (sem Região, o dia em UTC: só serve de referência, a geração não roda sem Região). */
export function promoterToday(promoter: PromoterInfo, now: Date): string {
  return (promoter.time_zone ? localDateInTimeZone(now, promoter.time_zone) : null) ?? now.toISOString().slice(0, 10);
}

/** A lista de PDVs que a grade pede para `date`, já sem as entradas suspensas, na ordem da grade. */
export function desiredFor(stored: StoredRepetition, promoter: PromoterInfo, date: string): string[] {
  const position = cyclePosition(stored.row.start_date, date, stored.row.cycle_weeks);
  if (!position) return [];
  return stored.entries
    .filter((entry) => entry.week_index === position.weekIndex && entry.weekday === position.weekday)
    .filter((entry) => !suspensionOf({ active: entry.pdv_active, region_id: entry.pdv_region_id }, promoter.region_id))
    .map((entry) => entry.pdv_id);
}

type RouteRow = { id: string; route_date: string; deleted_at: string | null; intent: string | null };
type StopRow = EditableStop & { route_id: string; pdv_active: number };

/** O que a Repetição faria em cada dia da janela (amanhã até 14 dias à frente), comparando a grade com as Rotas que já existem. */
export async function planWindow(db: D1Database, companyId: string, promoter: PromoterInfo, stored: StoredRepetition, today: string): Promise<DayPlan[]> {
  const dates = horizonDates(today);
  const routes = await db.prepare(`SELECT r.id,r.route_date,r.deleted_at,
      (SELECT v.source FROM route_revisions v WHERE v.route_id=r.id AND v.source IN (${INTENT_SOURCES}) ORDER BY v.revision_number DESC LIMIT 1) AS intent
    FROM routes r WHERE r.company_id=?1 AND r.promoter_id=?2 AND r.route_date BETWEEN ?3 AND ?4`)
    .bind(companyId, promoter.id, dates[0], dates[dates.length - 1]).all<RouteRow>();
  const stops = await selectIn<StopRow>(db, (marks) => `SELECT rs.id,rs.route_id,rs.pdv_id,rs.order_index,rs.removed_at,p.active AS pdv_active
    FROM route_stops rs JOIN pdvs p ON p.id=rs.pdv_id WHERE rs.route_id IN (${marks})`, [], routes.results.map((route) => route.id));
  const routeByDate = new Map(routes.results.map((route) => [route.route_date, route]));
  const daysOff = await dayOffDatesFor(db, companyId, promoter, dates[0], dates[dates.length - 1]);
  return dates.map((date) => {
    const dayOff = daysOff.has(date);
    const desired = dayOff ? [] : desiredFor(stored, promoter, date);
    const route = routeByDate.get(date);
    if (!route) return { date, state: desired.length ? "pending" : "none", routeId: null, desired, current: [], stops: [], dayOff };
    const own = stops.filter((stop) => stop.route_id === route.id);
    const current = own.filter((stop) => !stop.removed_at && stop.pdv_active).sort((left, right) => left.order_index - right.order_index).map((stop) => stop.pdv_id);
    const state: DayState = route.deleted_at ? "deleted" : route.intent === "repetition" ? "generated" : "exception";
    return { date, state, routeId: route.id, desired, current, stops: own, dayOff };
  });
}

/** Rotas (de `from` a `to`) de Promotores com Repetição, marcadas como da Repetição ou exceção, para a tela de Rotas. Rota apagada não entra. */
export async function loadRepetitionStates(db: D1Database, companyId: string, from: string, to: string): Promise<Map<string, "generated" | "exception">> {
  const rows = await db.prepare(`SELECT r.id,
      (SELECT v.source FROM route_revisions v WHERE v.route_id=r.id AND v.source IN (${INTENT_SOURCES}) ORDER BY v.revision_number DESC LIMIT 1) AS intent
    FROM routes r JOIN route_repetitions rep ON rep.promoter_id=r.promoter_id AND rep.company_id=r.company_id
    WHERE r.company_id=?1 AND r.route_date BETWEEN ?2 AND ?3 AND r.deleted_at IS NULL AND r.route_date>=rep.start_date`).bind(companyId, from, to).all<{ id: string; intent: string | null }>();
  return new Map(rows.results.map((row) => [row.id, row.intent === "repetition" ? "generated" : "exception"] as const));
}

function createStatements(db: D1Database, promoterId: string, plan: DayPlan, companyId: string, createdBy: string, author: string | null): D1PreparedStatement[] {
  const routeId = crypto.randomUUID();
  return [
    db.prepare("INSERT INTO routes (id,company_id,promoter_id,route_date,created_by) VALUES (?1,?2,?3,?4,?5)").bind(routeId, companyId, promoterId, plan.date, createdBy),
    ...plan.desired.map((pdvId, index) => db.prepare("INSERT INTO route_stops (id,route_id,pdv_id,order_index) VALUES (?1,?2,?3,?4)").bind(crypto.randomUUID(), routeId, pdvId, index + 1)),
    revisionStatement(db, routeId, "repetition", author),
  ];
}

/**
 * Cria as Rotas que faltam e refaz as da Repetição que mudaram, de amanhã até 14 dias à frente. Rota de hoje nunca é tocada.
 * `actorId` nulo é o sistema (rotina agendada): a revisão fica sem autor e a Rota consta como criada pelo último Admin que salvou a grade.
 */
export async function generateForPromoter(db: D1Database, companyId: string, promoterId: string, options: { actorId: string | null; now: Date }): Promise<GenerationResult> {
  const result: GenerationResult = { status: "done", created: 0, updated: 0, unchanged: 0, exceptions: 0, failed: 0 };
  const stored = await loadRepetition(db, companyId, promoterId);
  if (!stored) return { ...result, status: "no_repetition" };
  const promoter = await loadPromoter(db, companyId, promoterId);
  if (!promoter || !promoter.active || !promoter.region_id || !promoter.time_zone) return { ...result, status: "promoter_unavailable" };
  const owner = options.actorId ?? stored.row.updated_by;
  const plans = await planWindow(db, companyId, promoter, stored, promoterToday(promoter, options.now));
  for (const plan of plans) {
    try {
      if (plan.state === "pending") {
        await db.batch(createStatements(db, promoter.id, plan, companyId, owner, options.actorId));
        result.created += 1;
      } else if (plan.state === "generated" && !sameList(plan.current, plan.desired)) {
        await db.batch(editStatements(db, plan.routeId as string, owner, plan.stops, plan.desired, plan.dayOff ? "day_off" : "repetition", options.actorId));
        result.updated += 1;
      } else if (plan.state === "exception" || plan.state === "deleted") result.exceptions += 1;
      else if (plan.state === "generated") result.unchanged += 1;
    } catch (error) {
      // Duas gerações ao mesmo tempo disputam a mesma data (UNIQUE do Promotor e dia): a outra venceu, e a próxima passada confere.
      // Qualquer outro erro também vira falha contada, mas fica no log (só a mensagem, sem dados do cadastro) para não passar por disputa.
      console.error("Falha ao gerar Rota da Repetição", error instanceof Error ? error.message : "erro desconhecido");
      result.failed += 1;
    }
  }
  return result;
}

export type RestoreOutcome = { ok: true; routeId: string; pdvCount: number } | { ok: false; status: 404 | 409 | 422; code: string; error: string };

/** "Voltar à repetição": refaz a Rota (exceção ou apagada) conforme a grade, com revisão nova de origem `repetition`. Só de amanhã em diante. */
export async function restoreRouteToRepetition(db: D1Database, companyId: string, routeId: string, actorId: string, now: Date): Promise<RestoreOutcome> {
  const route = await db.prepare("SELECT id,promoter_id,route_date,deleted_at FROM routes WHERE id=?1 AND company_id=?2").bind(routeId, companyId).first<{ id: string; promoter_id: string; route_date: string; deleted_at: string | null }>();
  if (!route) return { ok: false, status: 404, code: "route_not_found", error: "Rota não encontrada" };
  const promoter = await loadPromoter(db, companyId, route.promoter_id);
  const stored = promoter ? await loadRepetition(db, companyId, route.promoter_id) : null;
  if (!promoter || !stored) return { ok: false, status: 409, code: "no_repetition", error: "O Promotor desta Rota não tem Repetição" };
  if (!promoter.active || !promoter.region_id || !promoter.time_zone) return { ok: false, status: 409, code: "promoter_unavailable", error: "O Promotor está inativo ou sem Região" };
  if (route.route_date <= promoterToday(promoter, now)) {
    return { ok: false, status: 409, code: "route_day_closed", error: "A Repetição só refaz Rotas de amanhã em diante" };
  }
  if ((await dayOffDatesFor(db, companyId, promoter, route.route_date, route.route_date)).has(route.route_date)) {
    return { ok: false, status: 409, code: "day_off", error: "Esta data é Dia sem Rota. Remova a marca antes de voltar à Repetição" };
  }
  const desired = desiredFor(stored, promoter, route.route_date);
  if (!desired.length) return { ok: false, status: 422, code: "repetition_empty_for_day", error: "A Repetição não tem PDV válido para esta data" };
  const stops = await db.prepare("SELECT id,pdv_id,order_index,removed_at FROM route_stops WHERE route_id=?1").bind(route.id).all<EditableStop>();
  await db.batch([
    ...(route.deleted_at ? [undeleteStatement(db, route.id)] : []),
    ...editStatements(db, route.id, actorId, stops.results, desired, "repetition"),
  ]);
  return { ok: true, routeId: route.id, pdvCount: desired.length };
}

/**
 * Grava a Repetição do Promotor (cria ou troca a grade inteira) e a trilha do salvamento, numa `batch()`. A grade antiga some; as Rotas já
 * geradas têm a própria trilha de revisões.
 */
export async function saveRepetition(db: D1Database, companyId: string, promoterId: string, actorId: string, input: RepetitionInput, existingId: string | null, kind: "save" | "copy" = "save"): Promise<string> {
  const id = existingId ?? crypto.randomUUID();
  const entries = flattenGrid(input.grid);
  await db.batch([
    ...(existingId
      ? [
        db.prepare("UPDATE route_repetitions SET cycle_weeks=?2,start_date=?3,updated_by=?4,updated_at=datetime('now') WHERE id=?1").bind(id, input.cycleWeeks, input.startDate, actorId),
        db.prepare("DELETE FROM route_repetition_entries WHERE repetition_id=?1").bind(id),
      ]
      : [db.prepare("INSERT INTO route_repetitions (id,company_id,promoter_id,cycle_weeks,start_date,created_by,updated_by) VALUES (?1,?2,?3,?4,?5,?6,?6)").bind(id, companyId, promoterId, input.cycleWeeks, input.startDate, actorId)]),
    ...insertStatements(db, "route_repetition_entries", ["id", "repetition_id", "week_index", "weekday", "pdv_id", "order_index"],
      entries.map((entry) => [crypto.randomUUID(), id, entry.weekIndex, entry.weekday, entry.pdvId, entry.order])),
    db.prepare("INSERT INTO route_repetition_saves (id,company_id,promoter_id,saved_by,cycle_weeks,start_date,entry_count,kind) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)")
      .bind(crypto.randomUUID(), companyId, promoterId, actorId, input.cycleWeeks, input.startDate, entries.length, kind),
  ]);
  return id;
}

/** Promotores com Repetição que incluem o PDV: quem precisa conferir as Rotas quando ele é reativado ou muda de Região. */
export async function promotersWithPdv(db: D1Database, companyId: string, pdvId: string): Promise<string[]> {
  const rows = await db.prepare(`SELECT DISTINCT rep.promoter_id FROM route_repetition_entries e JOIN route_repetitions rep ON rep.id=e.repetition_id
    WHERE rep.company_id=?1 AND e.pdv_id=?2`).bind(companyId, pdvId).all<{ promoter_id: string }>();
  return rows.results.map((row) => row.promoter_id);
}

export const REPETITION_STEP_LIMIT = 100;
export const REPETITION_SLICES = 24;

/**
 * Etapa da rotina agendada: confere a Repetição dos Promotores ativos da Empresa. O Cron roda de hora em hora e cada execução cuida de uma fatia
 * (`hourSlice` = hora UTC): todo Promotor é conferido uma vez por dia e o custo de consultas se espalha pelo dia. Sem `hourSlice` (disparo manual do
 * Master) confere todos, até o limite. `more` avisa que sobraram Promotores além do limite.
 */
export async function runRepetitionStep(db: D1Database, companyId: string, now: Date, options: { limit?: number; hourSlice?: number | null } = {}): Promise<{ promoters: number; created: number; updated: number; exceptions: number; failed: number; more: boolean }> {
  const limit = options.limit ?? REPETITION_STEP_LIMIT;
  const slice = options.hourSlice ?? null;
  const rows = await db.prepare(`SELECT rep.promoter_id FROM route_repetitions rep JOIN users u ON u.id=rep.promoter_id AND u.company_id=rep.company_id
    WHERE rep.company_id=?1 AND u.active=1 AND u.region_id IS NOT NULL AND (?3 IS NULL OR (rep.rowid % ${REPETITION_SLICES}) = ?3)
    ORDER BY rep.promoter_id LIMIT ?2`).bind(companyId, limit + 1, slice).all<{ promoter_id: string }>();
  const counters = { promoters: 0, created: 0, updated: 0, exceptions: 0, failed: 0, more: rows.results.length > limit };
  for (const row of rows.results.slice(0, limit)) {
    counters.promoters += 1;
    try {
      const result = await generateForPromoter(db, companyId, row.promoter_id, { actorId: null, now });
      counters.created += result.created; counters.updated += result.updated; counters.exceptions += result.exceptions; counters.failed += result.failed;
    } catch (error) {
      console.error("Falha ao conferir a Repetição de um Promotor", error instanceof Error ? error.message : "erro desconhecido");
      counters.failed += 1;
    }
  }
  return counters;
}

