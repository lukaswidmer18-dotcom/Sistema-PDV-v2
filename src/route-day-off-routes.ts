/**
 * Dia sem Rota (spec rotas-nota-e-importacao, ticket 03).
 *
 *  GET    /day-offs?from&to      Admin (Empresa toda) e Supervisor (marcas da Região dele) leem as marcas que valem no período
 *  POST   /day-offs/preview      Admin vê as Rotas já criadas que ficariam sem entradas; nada grava
 *  POST   /day-offs              Admin marca (Promotor ou Região, por período) com `confirm: true`; esvazia as Rotas da lista
 *  DELETE /day-offs/:id          Admin remove a marca de hoje em diante; a Repetição volta a criar as Rotas de amanhã em diante
 *
 * Promotor e Diretoria recebem 403. Promotor, Região ou marca de outra Empresa é "não encontrado". Só se marca de hoje em diante,
 * no dia local da Região; dia fechado é recusado. A Empresa vem sempre da sessão.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { readJsonObject } from "./json-body";
import { supervisorRegion } from "./review-queue";
import { isRealCalendarDate } from "./visit-domain";
import { addDays } from "./route-repetition-domain";
import { dayOffWindowError, effectiveEnd, parseDayOffBody, type DayOffInput } from "./route-day-off-domain";
import { createDayOff, DAY_OFF_MAX_ROUTES, listDayOffs, loadAffectedRoutes, removeDayOff, resolveDayOffTarget, targetToday, type AffectedRoute, type DayOffTarget } from "./route-day-off";
import { generateForPromoter } from "./route-repetition-generation";
import { routeBuildRefusal } from "./route-builder-policy";

export type DayOffEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type DayOffActor = { id: string; company_id: string; role: string };

export interface DayOffRouteDeps<E extends DayOffEnv> {
  requireUser: (c: Context<E>) => Promise<DayOffActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
  now?: () => Date;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;
const LIST_MAX_DAYS = 120;
/** Promotores com Repetição refeitos na hora ao remover uma marca de Região; o resto fica para a rotina agendada diária. */
const REMOVAL_REGENERATION_LIMIT = 20;
const COVERAGE_NOTE = "Dia sem Rota não entra na Cobertura: não há denominador, nem a favor nem contra o Promotor. Visita feita nesse dia é fora da Rota e fica a revisar. Rota de hoje esvaziada deixa de contar na Cobertura inclusive as Visitas já concluídas.";

type Prepared = { input: DayOffInput; target: DayOffTarget; today: string; routes: AffectedRoute[] };

export function createDayOffRoutes<E extends DayOffEnv>(deps: DayOffRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);
  const nowOf = () => deps.now?.() ?? new Date();

  /** Valida o corpo, o alvo, o dia fechado e levanta as Rotas afetadas. Devolve a resposta de recusa quando algo não fecha. */
  async function prepare(c: Context<E>, actor: DayOffActor): Promise<{ prepared: Prepared } | { refusal: Response }> {
    const body = await readJsonObject(c.req);
    if (!body) return { refusal: c.json({ error: "Corpo da requisição inválido" }, 400) };
    const parsed = parseDayOffBody(body);
    if (!parsed.ok) return { refusal: c.json({ error: parsed.error }, 400) };
    const db = deps.operationDatabase(c);
    const resolved = await resolveDayOffTarget(db, actor.company_id, parsed.value);
    if (!resolved.ok) return { refusal: c.json({ error: resolved.error, code: resolved.code }, resolved.status) };
    const today = targetToday(resolved.target, nowOf());
    const closed = dayOffWindowError(parsed.value.startDate, today);
    if (closed) return { refusal: c.json({ error: closed.error, code: closed.code }, closed.code === "route_day_closed" ? 409 : 422) };
    const affected = await loadAffectedRoutes(db, actor.company_id, resolved.target, parsed.value);
    if (affected.truncated) {
      return { refusal: c.json({ error: `Esta marca esvaziaria mais de ${DAY_OFF_MAX_ROUTES} Rotas de uma vez. Marque em períodos menores`, code: "too_many_routes" }, 422) };
    }
    return { prepared: { input: parsed.value, target: resolved.target, today, routes: affected.routes } };
  }

  /** Quem altera Rota: Admin da casa, ou Admin terceiro quando o Admin da casa liberou (src/route-builder-policy.ts). */
  async function buildDenied(c: Context<E>, actor: DayOffActor): Promise<Response | null> {
    const refusal = await routeBuildRefusal(deps.operationDatabase(c), actor);
    return refusal ? c.json(refusal, 403) : null;
  }

  const summary = (prepared: Prepared) => ({
    target: { scope: prepared.target.scope, id: prepared.target.id, name: prepared.target.name },
    startDate: prepared.input.startDate, endDate: prepared.input.endDate, today: prepared.today,
    routes: prepared.routes, coverage: COVERAGE_NOTE,
  });

  routes.get("/day-offs", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const admin = isAdmin(actor.role);
    if (!admin && actor.role !== "supervisor") return c.json({ error: "Sem permissão" }, 403);
    const db = deps.operationDatabase(c);
    const fallback = nowOf().toISOString().slice(0, 10);
    const from = c.req.query("from") ?? fallback;
    const to = c.req.query("to") ?? addDays(from, 60);
    if (!isRealCalendarDate(from) || !isRealCalendarDate(to) || to < from) return c.json({ error: "Informe um intervalo de datas válido" }, 400);
    if (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) > LIST_MAX_DAYS * 86_400_000) return c.json({ error: `O intervalo máximo é de ${LIST_MAX_DAYS} dias` }, 400);
    let regionId: string | null = null;
    if (!admin) {
      regionId = await supervisorRegion(db, actor.id, actor.company_id);
      if (!regionId) return c.json({ error: "Supervisor sem Região ativa" }, 403);
    }
    const rows = await listDayOffs(db, actor.company_id, from, to, regionId);
    return c.json({
      dayOffs: rows.map((row) => ({
        id: row.id, scope: row.scope, targetId: row.scope === "promoter" ? row.promoter_id : row.region_id,
        targetName: row.scope === "promoter" ? row.promoter_name : row.region_name, regionId: row.target_region_id, regionName: row.region_name,
        startDate: row.start_date, endDate: effectiveEnd(row), reason: row.reason, createdByName: row.created_by_name, createdAt: row.created_at,
        partiallyRemoved: row.removed_from !== null,
      })),
    }, 200, PRIVATE);
  });

  routes.post("/day-offs/preview", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const denied = await buildDenied(c, actor);
    if (denied) return denied;
    const result = await prepare(c, actor);
    if ("refusal" in result) return result.refusal;
    return c.json(summary(result.prepared), 200, PRIVATE);
  });

  routes.post("/day-offs", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const denied = await buildDenied(c, actor);
    if (denied) return denied;
    const result = await prepare(c, actor);
    if ("refusal" in result) return result.refusal;
    const { prepared } = result;
    // Sem confirmação nada grava: o Admin precisa ter visto a lista de Rotas que ficam sem entradas (POST /day-offs/preview).
    if (!prepared.input.confirm) return c.json({ error: "Confirme o Dia sem Rota depois de ver as Rotas que ficam sem entradas", code: "confirmation_required", ...summary(prepared) }, 422);
    const created = await createDayOff(deps.operationDatabase(c), actor.company_id, actor.id, prepared.target, prepared.input, prepared.routes.length);
    return c.json({ ok: true, id: created.id, emptied: created.emptied, failed: created.failed, ...summary(prepared) }, 201, PRIVATE);
  });

  routes.delete("/day-offs/:id", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const denied = await buildDenied(c, actor);
    if (denied) return denied;
    const db = deps.operationDatabase(c);
    const id = c.req.param("id") ?? "";
    const removed = id.length <= 80 ? await removeDayOff(db, actor.company_id, actor.id, id, nowOf()) : null;
    if (!removed) return c.json({ error: "Dia sem Rota não encontrado" }, 404);
    if (!removed.ok) return c.json({ error: removed.error, code: removed.code }, removed.status);
    // A Repetição volta a criar as Rotas de amanhã em diante. Marca de Região pode atingir muita gente: o excedente fica para a rotina diária.
    const holders = removed.scope === "promoter"
      ? [{ promoter_id: removed.promoterId as string }]
      : (await db.prepare(`SELECT rep.promoter_id FROM route_repetitions rep JOIN users u ON u.id=rep.promoter_id AND u.company_id=rep.company_id
          WHERE rep.company_id=?1 AND u.region_id=?2 AND u.active=1 ORDER BY rep.promoter_id LIMIT ?3`).bind(actor.company_id, removed.regionId, REMOVAL_REGENERATION_LIMIT).all<{ promoter_id: string }>()).results;
    // Quantos ficam para a rotina diária: contagem exata, não o "uma a mais" do LIMIT (o aviso ao Admin traz o número real).
    const holderCount = removed.scope === "promoter" ? 1 : Number((await db.prepare(`SELECT COUNT(*) AS total FROM route_repetitions rep JOIN users u ON u.id=rep.promoter_id AND u.company_id=rep.company_id
          WHERE rep.company_id=?1 AND u.region_id=?2 AND u.active=1`).bind(actor.company_id, removed.regionId).first<{ total: number }>())?.total ?? 0);
    const now = nowOf();
    const regeneration = { promoters: 0, created: 0, updated: 0, failed: 0, deferred: Math.max(0, holderCount - REMOVAL_REGENERATION_LIMIT) };
    for (const holder of holders) {
      try {
        const outcome = await generateForPromoter(db, actor.company_id, holder.promoter_id, { actorId: actor.id, now });
        if (outcome.status !== "done") continue;
        regeneration.promoters += 1; regeneration.created += outcome.created; regeneration.updated += outcome.updated; regeneration.failed += outcome.failed;
      } catch (error) {
        console.error("Falha ao refazer a Repetição depois de remover Dia sem Rota", error instanceof Error ? error.message : "erro desconhecido");
        regeneration.failed += 1;
      }
    }
    return c.json({ ok: true, removedFrom: removed.removedFrom, regeneration }, 200, PRIVATE);
  });

  return routes;
}
