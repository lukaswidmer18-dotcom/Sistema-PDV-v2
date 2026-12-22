/**
 * Repetição de Rotas (spec rotas-nota-e-importacao, ticket 02).
 *
 *  GET  /repetitions/:promoterId        Admin e Supervisor (só Promotores da Região dele) leem a Repetição, as entradas suspensas e a situação dos próximos 14 dias
 *  PUT  /repetitions/:promoterId        Admin cria ou troca a Repetição do Promotor; o servidor cria e refaz as Rotas de amanhã em diante
 *  POST /repetitions/:promoterId/copy   Admin copia a Repetição para outro Promotor (a grade respeita a Região do destino)
 *  POST /routes/:id/back-to-repetition  Admin devolve uma exceção (ou Rota apagada) à grade
 *  GET  /repetition-route-states        Admin: quais Rotas de um período são da Repetição e quais são exceção (a tela de Rotas marca)
 *
 * Promotor e Diretoria recebem 403. Promotor ou Rota de outra Empresa (ou, para o Supervisor, de outra Região) é "não encontrado".
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { readJsonObject } from "./json-body";
import { selectIn } from "./import-plan";
import { supervisorRegion } from "./review-queue";
import { isRealCalendarDate } from "./visit-domain";
import {
  gridFromEntries, parseRepetitionBody, REPETITION_HORIZON_DAYS, suspensionOf, SUSPENSION_LABELS, type RepetitionGrid,
} from "./route-repetition-domain";
import {
  generateForPromoter, loadPromoter, loadRepetition, loadRepetitionStates, planWindow, promoterToday, restoreRouteToRepetition, saveRepetition,
  type EntryRow, type PromoterInfo, type StoredRepetition,
} from "./route-repetition-generation";
import { routeBuildRefusal } from "./route-builder-policy";

export type RepetitionEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type RepetitionActor = { id: string; company_id: string; role: string };

export interface RepetitionRouteDeps<E extends RepetitionEnv> {
  requireUser: (c: Context<E>) => Promise<RepetitionActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
  now?: () => Date;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;
const ID_MAX = 80;
const DAILY_NOTE = "As Rotas são criadas ao salvar e pela rotina agendada diária. Essa rotina hoje roda só na homologação: em produção, a criação diária depende de ligá-la (docs/runbooks/rotinas-agendadas.md).";

type PdvRow = { id: string; name: string; active: number; region_id: string | null };

function viewGrid(stored: StoredRepetition, promoterRegion: string | null) {
  const byCell = new Map<string, EntryRow[]>();
  for (const entry of stored.entries) {
    const key = `${entry.week_index}:${entry.weekday}`;
    byCell.set(key, [...(byCell.get(key) ?? []), entry]);
  }
  return Array.from({ length: stored.row.cycle_weeks }, (_, week) => Array.from({ length: 7 }, (_, day) =>
    (byCell.get(`${week}:${day + 1}`) ?? []).sort((left, right) => left.order_index - right.order_index).map((entry) => {
      const reason = suspensionOf({ active: entry.pdv_active, region_id: entry.pdv_region_id }, promoterRegion);
      return { pdvId: entry.pdv_id, name: entry.pdv_name, clifor: entry.clifor, suspended: reason ? { reason, label: SUSPENSION_LABELS[reason] } : null };
    })));
}

export function createRepetitionRoutes<E extends RepetitionEnv>(deps: RepetitionRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);
  const nowOf = () => deps.now?.() ?? new Date();

  /** Promotor da Empresa da sessão; para o Supervisor, só os da Região dele. `null` na resposta quer dizer "não encontrado". */
  async function visiblePromoter(c: Context<E>, actor: RepetitionActor, promoterId: string): Promise<PromoterInfo | "forbidden" | null> {
    const admin = isAdmin(actor.role);
    if (!admin && actor.role !== "supervisor") return "forbidden";
    const db = deps.operationDatabase(c);
    const promoter = promoterId.length <= ID_MAX ? await loadPromoter(db, actor.company_id, promoterId) : null;
    if (!promoter) return null;
    if (!admin) {
      const region = await supervisorRegion(db, actor.id, actor.company_id);
      if (!region) return "forbidden";
      if (promoter.region_id !== region) return null;
    }
    return promoter;
  }

  routes.get("/repetitions/:promoterId", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const promoter = await visiblePromoter(c, actor, c.req.param("promoterId"));
    if (promoter === "forbidden") return c.json({ error: "Sem permissão" }, 403);
    if (!promoter) return c.json({ error: "Promotor não encontrado" }, 404);
    const db = deps.operationDatabase(c);
    const stored = await loadRepetition(db, actor.company_id, promoter.id);
    const promoterView = { id: promoter.id, name: promoter.username, regionId: promoter.region_id, active: Boolean(promoter.active) };
    const base = { promoter: promoterView, canEdit: isAdmin(actor.role), horizonDays: REPETITION_HORIZON_DAYS, note: DAILY_NOTE };
    if (!stored) return c.json({ ...base, repetition: null, upcoming: [] }, 200, PRIVATE);
    const plans = promoter.time_zone ? await planWindow(db, actor.company_id, promoter, stored, promoterToday(promoter, nowOf())) : [];
    const suspendedCount = stored.entries.filter((entry) => suspensionOf({ active: entry.pdv_active, region_id: entry.pdv_region_id }, promoter.region_id)).length;
    return c.json({
      ...base,
      repetition: {
        id: stored.row.id, cycleWeeks: stored.row.cycle_weeks, startDate: stored.row.start_date, grid: viewGrid(stored, promoter.region_id), suspendedCount,
        createdAt: stored.row.created_at, updatedAt: stored.row.updated_at, updatedByName: stored.row.updated_by_name,
      },
      upcoming: plans.map((plan) => ({ date: plan.date, state: plan.state, routeId: plan.routeId, pdvCount: plan.desired.length, currentCount: plan.current.length, dayOff: plan.dayOff })),
    }, 200, PRIVATE);
  });

  /** PDVs da grade que o Admin pode usar: existentes na Empresa e, se inativos ou de outra Região, só os que já estavam na Repetição. */
  async function validatePdvs(db: D1Database, companyId: string, promoter: PromoterInfo, grid: RepetitionGrid, existing: StoredRepetition | null): Promise<string | null> {
    const ids = [...new Set(grid.flat(2))];
    if (!ids.length) return null;
    const rows = await selectIn<PdvRow>(db, (marks) => `SELECT id,name,active,region_id FROM pdvs WHERE company_id=? AND id IN (${marks})`, [companyId], ids);
    const byId = new Map(rows.map((pdv) => [pdv.id, pdv]));
    const kept = new Set(existing?.entries.map((entry) => entry.pdv_id));
    for (const id of ids) {
      const pdv = byId.get(id);
      if (!pdv) return "Há PDV inexistente ou de outra Empresa";
      if (suspensionOf(pdv, promoter.region_id) && !kept.has(id)) return `O PDV "${pdv.name}" está inativo ou fora da Região do Promotor`;
    }
    return null;
  }

  /** Quem altera Rota: Admin da casa, ou Admin terceiro quando o Admin da casa liberou (src/route-builder-policy.ts). */
  async function buildDenied(c: Context<E>, actor: RepetitionActor): Promise<Response | null> {
    const refusal = await routeBuildRefusal(deps.operationDatabase(c), actor);
    return refusal ? c.json(refusal, 403) : null;
  }

  routes.put("/repetitions/:promoterId", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const denied = await buildDenied(c, actor);
    if (denied) return denied;
    const db = deps.operationDatabase(c);
    const promoter = c.req.param("promoterId").length <= ID_MAX ? await loadPromoter(db, actor.company_id, c.req.param("promoterId")) : null;
    if (!promoter) return c.json({ error: "Promotor não encontrado" }, 404);
    if (!promoter.active || !promoter.region_id) return c.json({ error: "O Promotor está inativo ou sem Região: ele não recebe Rota automática", code: "promoter_unavailable" }, 422);
    const body = await readJsonObject(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400);
    const parsed = parseRepetitionBody(body);
    if (!parsed.ok) return c.json({ error: parsed.error }, 400);
    const existing = await loadRepetition(db, actor.company_id, promoter.id);
    const invalid = await validatePdvs(db, actor.company_id, promoter, parsed.value.grid, existing);
    if (invalid) return c.json({ error: invalid }, 422);
    const id = await saveRepetition(db, actor.company_id, promoter.id, actor.id, parsed.value, existing?.row.id ?? null);
    const generation = await generateForPromoter(db, actor.company_id, promoter.id, { actorId: actor.id, now: nowOf() });
    return c.json({ ok: true, repetitionId: id, generation }, existing ? 200 : 201, PRIVATE);
  });

  routes.post("/repetitions/:promoterId/copy", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const denied = await buildDenied(c, actor);
    if (denied) return denied;
    const db = deps.operationDatabase(c);
    const body = await readJsonObject<{ toPromoterId?: unknown; confirmReplace?: unknown }>(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400);
    const targetId = typeof body.toPromoterId === "string" ? body.toPromoterId : "";
    if (!targetId || targetId.length > ID_MAX || targetId === c.req.param("promoterId")) return c.json({ error: "Escolha outro Promotor como destino" }, 400);
    const source = c.req.param("promoterId").length <= ID_MAX ? await loadRepetition(db, actor.company_id, c.req.param("promoterId")) : null;
    if (!source) return c.json({ error: "Repetição não encontrada" }, 404);
    const target = await loadPromoter(db, actor.company_id, targetId);
    if (!target) return c.json({ error: "Promotor de destino não encontrado" }, 404);
    if (!target.active || !target.region_id) return c.json({ error: "O Promotor de destino está inativo ou sem Região", code: "promoter_unavailable" }, 422);
    const existing = await loadRepetition(db, actor.company_id, target.id);
    if (existing && body.confirmReplace !== true) {
      return c.json({ error: "O Promotor de destino já tem Repetição. Confirme para trocar a grade dele", code: "destination_has_repetition" }, 409);
    }
    // A grade copiada só leva PDVs ativos da Região do destino; o resto fica de fora e o Admin vê quantos foram.
    const usable = new Set(source.entries.filter((entry) => !suspensionOf({ active: entry.pdv_active, region_id: entry.pdv_region_id }, target.region_id)).map((entry) => entry.pdv_id));
    const sourceGrid = gridFromEntries(source.row.cycle_weeks, source.entries);
    const grid = sourceGrid.map((week) => week.map((day) => day.filter((pdvId) => usable.has(pdvId))));
    const dropped = source.entries.length - grid.flat(2).length;
    await saveRepetition(db, actor.company_id, target.id, actor.id, { cycleWeeks: source.row.cycle_weeks, startDate: source.row.start_date, grid }, existing?.row.id ?? null, "copy");
    const generation = await generateForPromoter(db, actor.company_id, target.id, { actorId: actor.id, now: nowOf() });
    return c.json({ ok: true, dropped, generation }, 200, PRIVATE);
  });

  routes.post("/routes/:id/back-to-repetition", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const denied = await buildDenied(c, actor);
    if (denied) return denied;
    const outcome = await restoreRouteToRepetition(deps.operationDatabase(c), actor.company_id, c.req.param("id"), actor.id, nowOf());
    if (!outcome.ok) return c.json({ error: outcome.error, code: outcome.code }, outcome.status, PRIVATE);
    return c.json({ ok: true, routeId: outcome.routeId, pdvCount: outcome.pdvCount }, 200, PRIVATE);
  });

  routes.get("/repetition-route-states", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
    const from = (c.req.query("from") ?? "").trim();
    const to = (c.req.query("to") ?? "").trim();
    if (!isRealCalendarDate(from) || !isRealCalendarDate(to) || to < from) return c.json({ error: "Informe um intervalo de datas válido" }, 400);
    if (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) > 90 * 86_400_000) return c.json({ error: "O intervalo máximo é de 90 dias" }, 400);
    const states = await loadRepetitionStates(deps.operationDatabase(c), actor.company_id, from, to);
    return c.json({ states: Object.fromEntries(states) }, 200, PRIVATE);
  });

  return routes;
}
