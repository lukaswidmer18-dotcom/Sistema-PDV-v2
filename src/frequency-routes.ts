/**
 * Classe do PDV, Frequência de visita e "PDVs em atraso" (ticket 13; relatório do ticket 20; permissões do ticket 05).
 *
 *  GET /frequency/settings     tabela de Frequência da Empresa (Admin e Supervisor leem; Diretoria não)
 *  PUT /frequency/settings     Admin ajusta os dias por Classe
 *  GET /frequency/overdue      relatório "PDVs em atraso" (Admin: Empresa; Supervisor: só a Região dele); filtros regionId, pdvClass, promoterId, situation, page
 *  GET /frequency/summary      contagens por Classe, sem nome de PDV nem de Promotor (Admin, Supervisor da Região e Diretoria)
 *  GET /frequency/suggestions  PDVs sugeridos para a Rota de um Promotor e data (só Admin; sugestão, nada é gravado)
 *
 * Nada aqui bloqueia, pontua ou aparece para o Promotor. Vive em arquivo próprio e recebe a autenticação por injeção.
 */
import { applyColumns, readColumnView } from "./column-view";
import { OVERDUE_COLUMNS } from "./overdue-columns";
import { Hono } from "hono";
import type { Context } from "hono";
import { readJsonObject } from "./json-body";
import { routeBuildRefusal } from "./route-builder-policy";
import {
  countByClass, evaluateActivePdvs, loadFrequencySettings, loadScheduledDates, rankOverdue, saveFrequencySettings,
  type FrequencyPdv, type FrequencyFilters,
} from "./frequency-service";
import { parseFrequencySettings, PDV_CLASSES, type PdvClass } from "./visit-frequency";
import { isRealCalendarDate, localDateInTimeZone } from "./visit-domain";

export type FrequencyEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type FrequencyActor = { id: string; company_id: string; role: string };

export interface FrequencyRouteDeps<E extends FrequencyEnv> {
  requireUser: (c: Context<E>) => Promise<FrequencyActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
  now?: () => Date;
}

export const OVERDUE_PAGE_SIZE = 50;
export const SUGGESTION_LIMIT = 500;
const PRIVATE_HEADERS = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } as const;
const ID_MAX = 80;

function fail(c: Context, status: 400 | 401 | 403 | 404, message: string) {
  return c.json({ error: message }, status, PRIVATE_HEADERS);
}

function publicPdv(pdv: FrequencyPdv) {
  return {
    id: pdv.id, name: pdv.name, clifor: pdv.clifor, pdvClass: pdv.pdvClass, regionId: pdv.regionId, regionName: pdv.regionName,
    lastCompletedDate: pdv.lastCompletedDate, neverVisited: pdv.neverVisited, anchorDate: pdv.anchorDate,
    daysSince: pdv.daysSince, limit: pdv.limit, overdueDays: pdv.overdueDays, dueDate: pdv.dueDate, status: pdv.status,
  };
}

export type OverdueFiltersResult =
  | { ok: true; filters: FrequencyFilters; situation: "overdue" | "all" }
  | { ok: false; status: 400 | 403 | 404; error: string };

/** Filtros de "PDVs em atraso", para a tela e para a exportação. `ownRegion` é a Região do Supervisor; null para o Admin. */
export async function resolveOverdueFilters(db: D1Database, companyId: string, ownRegion: string | null, read: (name: string) => string | undefined, now: Date): Promise<OverdueFiltersResult> {
  const no = (status: 400 | 403 | 404, error: string) => ({ ok: false as const, status, error });
  const filters: FrequencyFilters = {};
  const regionParam = (read("regionId") ?? "").trim();
  if (regionParam.length > ID_MAX) return no(400, "Região inválida");
  if (ownRegion) {
    if (regionParam && regionParam !== ownRegion) return no(403, "Sem permissão para essa Região");
    filters.regionId = ownRegion;
  } else if (regionParam) filters.regionId = regionParam;
  const classParam = (read("pdvClass") ?? "").trim().toUpperCase();
  if (classParam) {
    if (!(PDV_CLASSES as readonly string[]).includes(classParam)) return no(400, "Classe inválida: use A, B ou C");
    filters.pdvClass = classParam as PdvClass;
  }
  const situation = read("situation") ?? "overdue";
  if (situation !== "overdue" && situation !== "all") return no(400, "Situação inválida");
  const promoterParam = (read("promoterId") ?? "").trim();
  if (promoterParam) {
    if (promoterParam.length > ID_MAX) return no(400, "Promotor inválido");
    const promoter = await db.prepare(`SELECT u.id,r.time_zone FROM users u LEFT JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id
      WHERE u.id=?1 AND u.company_id=?2 AND u.role IN ('promotor','promotor_terceiro') AND (?3 IS NULL OR u.region_id=?3)`).bind(promoterParam, companyId, ownRegion).first<{ id: string; time_zone: string | null }>();
    if (!promoter) return no(404, "Promotor não encontrado");
    filters.promoterId = promoter.id;
    filters.promoterToday = (promoter.time_zone ? localDateInTimeZone(now, promoter.time_zone) : null) ?? now.toISOString().slice(0, 10);
  }
  return { ok: true, filters, situation };
}

export function createFrequencyRoutes<E extends FrequencyEnv>(deps: FrequencyRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);
  const nowOf = () => deps.now?.() ?? new Date();

  async function supervisorRegion(db: D1Database, actor: FrequencyActor): Promise<string | null> {
    const row = await db.prepare("SELECT region_id FROM users WHERE id=?1 AND company_id=?2 AND active=1").bind(actor.id, actor.company_id).first<{ region_id: string | null }>();
    return row?.region_id ?? null;
  }

  routes.get("/frequency/settings", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return fail(c, 401, "Não autenticado");
    if (!isAdmin(actor.role) && actor.role !== "supervisor") return fail(c, 403, "Sem permissão");
    const { settings, custom, updatedAt } = await loadFrequencySettings(deps.operationDatabase(c), actor.company_id);
    return c.json({ settings, custom, updatedAt, canEdit: isAdmin(actor.role) }, 200, PRIVATE_HEADERS);
  });

  routes.put("/frequency/settings", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return fail(c, 401, "Não autenticado");
    if (!isAdmin(actor.role)) return fail(c, 403, "Somente o Admin ajusta a Frequência de visita");
    const body = await readJsonObject(c.req);
    if (!body) return fail(c, 400, "Corpo da requisição inválido");
    const parsed = parseFrequencySettings(body);
    if (!parsed.ok) return fail(c, 400, parsed.error);
    await saveFrequencySettings(deps.operationDatabase(c), actor.company_id, parsed.value, actor.id);
    return c.json({ ok: true, settings: parsed.value }, 200, PRIVATE_HEADERS);
  });

  routes.get("/frequency/overdue", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return fail(c, 401, "Não autenticado");
    const supervisor = actor.role === "supervisor";
    if (!isAdmin(actor.role) && !supervisor) return fail(c, 403, "Sem permissão");
    const db = deps.operationDatabase(c);
    let ownRegion: string | null = null;
    if (supervisor) {
      ownRegion = await supervisorRegion(db, actor);
      if (!ownRegion) return fail(c, 403, "Supervisor sem Região ativa");
    }
    const resolved = await resolveOverdueFilters(db, actor.company_id, ownRegion, (name) => c.req.query(name), nowOf());
    if (!resolved.ok) return fail(c, resolved.status, resolved.error);
    const { filters, situation } = resolved;
    const page = Number(c.req.query("page") ?? "1");
    if (!Number.isInteger(page) || page < 1 || page > 1000) return fail(c, 400, "Página inválida");
    const { settings } = await loadFrequencySettings(db, actor.company_id);
    const pdvs = await evaluateActivePdvs(db, actor.company_id, settings, filters, { now: nowOf() });
    const counts = countByClass(pdvs);
    // O filtro por coluna e a ordem pelo título valem para a lista toda, antes de cortar a página.
    const view = readColumnView((name) => c.req.query(name), OVERDUE_COLUMNS);
    const ranked = applyColumns(rankOverdue(situation === "all" ? pdvs : pdvs.filter((pdv) => pdv.status === "overdue")), OVERDUE_COLUMNS, view);
    const start = (page - 1) * OVERDUE_PAGE_SIZE;
    const overdueTotal = PDV_CLASSES.reduce((sum, pdvClass) => sum + counts[pdvClass].overdue, 0);
    return c.json({ items: ranked.slice(start, start + OVERDUE_PAGE_SIZE).map(publicPdv), total: ranked.length, page, pageSize: OVERDUE_PAGE_SIZE, activeTotal: pdvs.length, overdueTotal, counts, settings }, 200, PRIVATE_HEADERS);
  });

  routes.get("/frequency/summary", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return fail(c, 401, "Não autenticado");
    const supervisor = actor.role === "supervisor";
    if (!isAdmin(actor.role) && !supervisor && actor.role !== "diretoria") return fail(c, 403, "Sem permissão");
    const db = deps.operationDatabase(c);
    const filters: FrequencyFilters = {};
    if (supervisor) {
      const own = await supervisorRegion(db, actor);
      if (!own) return fail(c, 403, "Supervisor sem Região ativa");
      filters.regionId = own;
    }
    const { settings } = await loadFrequencySettings(db, actor.company_id);
    const counts = countByClass(await evaluateActivePdvs(db, actor.company_id, settings, filters, { now: nowOf() }));
    const active = PDV_CLASSES.reduce((sum, pdvClass) => sum + counts[pdvClass].active, 0);
    const overdue = PDV_CLASSES.reduce((sum, pdvClass) => sum + counts[pdvClass].overdue, 0);
    return c.json({ active, overdue, overduePercent: active ? Math.round((overdue / active) * 1000) / 10 : null, counts }, 200, PRIVATE_HEADERS);
  });

  routes.get("/frequency/suggestions", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return fail(c, 401, "Não autenticado");
    if (!isAdmin(actor.role)) return fail(c, 403, "Somente o Admin monta Rotas");
    const buildRefusal = await routeBuildRefusal(deps.operationDatabase(c), actor);
    if (buildRefusal) return c.json(buildRefusal, 403, PRIVATE_HEADERS);
    const promoterId = (c.req.query("promoterId") ?? "").trim();
    const date = (c.req.query("date") ?? "").trim();
    if (!promoterId || promoterId.length > ID_MAX) return fail(c, 400, "Informe o Promotor");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isRealCalendarDate(date)) return fail(c, 400, "Informe uma data válida");
    const db = deps.operationDatabase(c);
    const promoter = await db.prepare(`SELECT u.region_id,r.time_zone FROM users u LEFT JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id
      WHERE u.id=?1 AND u.company_id=?2 AND u.active=1 AND u.role IN ('promotor','promotor_terceiro')`).bind(promoterId, actor.company_id).first<{ region_id: string | null; time_zone: string | null }>();
    if (!promoter) return fail(c, 404, "Promotor não encontrado");
    if (!promoter.region_id) return c.json({ suggestions: [], alreadyScheduled: [], truncated: false, regionId: null }, 200, PRIVATE_HEADERS);
    const now = nowOf();
    const today = (promoter.time_zone ? localDateInTimeZone(now, promoter.time_zone) : null) ?? now.toISOString().slice(0, 10);
    const { settings } = await loadFrequencySettings(db, actor.company_id);
    const [pdvs, scheduled] = await Promise.all([
      evaluateActivePdvs(db, actor.company_id, settings, { regionId: promoter.region_id }, { now, referenceDate: date }),
      loadScheduledDates(db, actor.company_id, today),
    ]);
    // Vencimento (última Visita completa + intervalo) que chega até a data da Rota: situação "vence" ou "em atraso" nessa data.
    const due = rankOverdue(pdvs.filter((pdv) => pdv.status !== "ok"));
    const free = due.filter((pdv) => !scheduled.has(pdv.id));
    const taken = due.filter((pdv) => scheduled.has(pdv.id)).map((pdv) => ({ ...publicPdv(pdv), scheduledFor: scheduled.get(pdv.id) as string }));
    return c.json({ suggestions: free.slice(0, SUGGESTION_LIMIT).map(publicPdv), alreadyScheduled: taken.slice(0, SUGGESTION_LIMIT), truncated: free.length > SUGGESTION_LIMIT, regionId: promoter.region_id, referenceDate: date }, 200, PRIVATE_HEADERS);
  });

  return routes;
}
