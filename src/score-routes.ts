/**
 * Rotas da Nota de Execução Perfeita (ticket 12, ADR 0005).
 *
 *  GET  /visits/:id/score             nota da Visita e decomposição por Pilar (Admin, Supervisor da Região, Promotor dono)
 *  POST /visits/:id/score/recalculate Admin: recalcula com a configuração e a lista de Produtos da época (após correção)
 *  GET  /score/config                 Admin: pesos vigentes (padrão 50/30/20 quando nunca configurados)
 *  PUT  /score/config                 Admin: nova versão de pesos, vale só para Visitas que terminam depois
 *
 * A nota é calculada só no servidor. A Diretoria não lê nota de Visita: ela recebe só as médias agregadas do Desempenho.
 * O preço sugerido nunca sai por aqui (o Promotor não o vê, ticket 12 item 16 e ticket de telas do app).
 */
import { Hono } from "hono";
import type { Context } from "hono";
import type { ChecklistPillarConfig, ScoreConfig } from "./execution-score";
import { SCORE_RULES_VERSION, SYSTEM_PILLAR_LABELS } from "./execution-score";
import { loadScoreConfig, loadVisitScore, recalculateVisitScore, saveScoreConfig } from "./execution-score-storage";
import { readJsonObject } from "./json-body";
import { isUuid } from "./photo-domain";

export type ScoreEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type ScoreActor = { id: string; company_id: string; role: string };

export interface ScoreRouteDeps<E extends ScoreEnv> {
  requireUser: (c: Context<E>) => Promise<ScoreActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
  roleIsPromoter: (role: never) => boolean;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;

type VisitRow = { id: string; promoter_id: string; status: string; annulled_at: string | null; region_id: string | null };

function parseWeights(raw: unknown): ScoreConfig["weights"] | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const { availability, validity, price } = record;
  if (typeof availability !== "number" || typeof validity !== "number" || typeof price !== "number") return null;
  return { availability, validity, price };
}

export function createScoreRoutes<E extends ScoreEnv>(deps: ScoreRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);
  const isPromoter = (role: string) => (deps.roleIsPromoter as (role: string) => boolean)(role);

  async function loadVisit(db: D1Database, companyId: string, visitId: string): Promise<VisitRow | null> {
    return db.prepare(`SELECT v.id AS id,v.promoter_id AS promoter_id,v.status AS status,v.annulled_at AS annulled_at,COALESCE(j.region_id,u.region_id) AS region_id
      FROM visits v JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
      LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
      WHERE v.id=?1 AND v.company_id=?2`).bind(visitId, companyId).first<VisitRow>();
  }

  async function authorizeVisit(c: Context<E>, db: D1Database, actor: ScoreActor, visitId: string) {
    if (!isAdmin(actor.role) && actor.role !== "supervisor" && !isPromoter(actor.role)) return { error: c.json({ error: "Sem permissão" }, 403) };
    const visit = isUuid(visitId) ? await loadVisit(db, actor.company_id, visitId) : null;
    if (!visit || (isPromoter(actor.role) && visit.promoter_id !== actor.id)) return { error: c.json({ error: "Visita não encontrada" }, 404) };
    if (actor.role === "supervisor") {
      const region = await db.prepare("SELECT region_id FROM users WHERE id=?1 AND company_id=?2 AND active=1").bind(actor.id, actor.company_id).first<{ region_id: string | null }>();
      if (!region?.region_id || region.region_id !== visit.region_id) return { error: c.json({ error: "Visita não encontrada" }, 404) };
    }
    return { visit };
  }

  routes.get("/visits/:id/score", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const db = deps.operationDatabase(c);
    const auth = await authorizeVisit(c, db, actor, c.req.param("id"));
    if (!auth.visit) return auth.error;
    const { visit } = auth;
    const base = { visitId: visit.id, status: visit.status };
    if (visit.annulled_at) return c.json({ ...base, state: "annulled", score: null, pillars: [] }, 200, PRIVATE);
    if (visit.status !== "COMPLETED") return c.json({ ...base, state: "not_scored", score: null, pillars: [] }, 200, PRIVATE);
    const stored = await loadVisitScore(db, actor.company_id, visit.id);
    if (!stored) return c.json({ ...base, state: "pending", score: null, pillars: [] }, 200, PRIVATE);
    return c.json({
      ...base, state: stored.score === null ? "no_score" : "scored", score: stored.score, reason: stored.noScoreReason, pillars: stored.pillars,
      configVersion: stored.configVersion, rulesVersion: stored.rulesVersion, computedAt: stored.computedAt, correctedAt: stored.recomputedAt,
    }, 200, PRIVATE);
  });

  routes.post("/visits/:id/score/recalculate", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
    const db = deps.operationDatabase(c);
    const visitId = c.req.param("id");
    const visit = isUuid(visitId) ? await loadVisit(db, actor.company_id, visitId) : null;
    if (!visit) return c.json({ error: "Visita não encontrada" }, 404);
    if (visit.status !== "COMPLETED" || visit.annulled_at) return c.json({ error: "Só a Visita completa e não anulada tem nota" }, 409);
    const outcome = await recalculateVisitScore(db, actor.company_id, visit.id);
    return c.json({ ok: true, outcome, score: await loadVisitScore(db, actor.company_id, visit.id) }, 200, PRIVATE);
  });

  routes.get("/score/config", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
    const stored = await loadScoreConfig(deps.operationDatabase(c), actor.company_id);
    return c.json({ version: stored.version, isDefault: stored.id === null, rulesVersion: SCORE_RULES_VERSION, labels: SYSTEM_PILLAR_LABELS, ...stored.config }, 200, PRIVATE);
  });

  routes.put("/score/config", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
    const body = await readJsonObject(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400);
    const weights = parseWeights(body.weights);
    if (!weights) return c.json({ error: "Informe os pesos de Disponibilidade, Validade e Preço" }, 400);
    const pillars = body.checklistPillars ?? [];
    // Os itens do Checklist ainda não têm a marca "pontua" nem Pilar (o editor só cria itens de foto): Pilar do Checklist sem item não pode ter peso.
    if (!Array.isArray(pillars) || pillars.length > 0) return c.json({ error: "Pilares do Checklist ainda não estão disponíveis: o Checklist atual não tem itens que pontuam" }, 422);
    const config: ScoreConfig = { weights, checklistPillars: [] as ChecklistPillarConfig[] };
    const saved = await saveScoreConfig(deps.operationDatabase(c), actor.company_id, actor.id, config);
    if (saved.errors.length) return c.json({ error: saved.errors.join("; ") }, 422);
    const stored = "stored" in saved ? saved.stored : null;
    return c.json({ ok: true, version: stored?.version ?? 0, ...(stored?.config ?? config) }, 200, PRIVATE);
  });

  return routes;
}
