/**
 * Rotas dos agentes (ticket 32; spec agentes-planejador-de-rotas, ficha 05).
 *
 *  GET /agents                                  Admin: catálogo com o estado de cada agente
 *  POST /agents/route-planner/chat              Admin: uma pergunta `{ question, history?, promoterId? }`
 *  PUT /agents/route-planner/chat/:id/rating    Admin: nota `bom` ou `ruim` na própria resposta
 *  GET /agents/route-planner/notes              Admin: informações importantes da Empresa, quando e por quem
 *  PUT /agents/route-planner/notes              Admin: grava `{ notes }`; vale também com a conversa desligada
 *  GET /master/companies/:id/agents             Master: chave, limite e uso medido da Empresa
 *  PUT /master/companies/:id/agents/:key        Master: liga ou desliga `{ enabled, dailyNeuronLimit? }`, com trilha
 *
 * A Empresa vem da sessão. Sem modelo no ambiente (src/agent-model.ts), a conversa responde indisponível (produção até o parecer do ticket 19).
 */
import { Hono } from "hono";
import type { Context } from "hono";
import {
  AGENT_KEYS, AGENT_STATUS_REASONS, AGENTS, isAgentKey, MAX_AGENT_NOTES_LENGTH, MAX_DAILY_NEURON_LIMIT, type AgentKey, type AgentStatus,
} from "./agent-catalog";
import { runConversation, type HistoryTurn } from "./agent-conversation";
import { agentModel } from "./agent-model";
import { finishUsage, loadAgentNotes, loadAgentSwitch, neuronsUsedToday, rateUsage, reserveUsage, saveAgentNotes, saveAgentSwitch, usageTotals } from "./agent-store";
import { readJsonObject } from "./json-body";
import { StraightLineProvider, type DistanceProvider } from "./route-planner-analysis";

export const MAX_QUESTION_LENGTH = 1_000;
const MAX_HISTORY_TURNS = 6;
const MAX_HISTORY_TEXT = 2_000;
const MAX_ID_LENGTH = 80;

export type AgentEnv = { Bindings: { DB: D1Database }; Variables: { companyDb?: D1Database } };
export interface AgentRouteDeps<E extends AgentEnv> {
  requireUser: (c: Context<E>) => Promise<{ id: string; company_id: string; role: string } | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  requireMaster: (c: Context<E>) => Promise<{ id: string; username: string } | null>;
  companyDatabase: (c: Context<E>, companyId: string) => Promise<D1Database>;
  audit: (c: Context<E>, masterId: string, action: string, options: { customerId?: string; companyId?: string; detail?: string }) => Promise<void>;
  distanceProvider?: DistanceProvider;
  now?: () => Date;
}

const PRIVATE = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } as const;

function busyMessage(seconds: number): string {
  const wait = seconds > 90 ? `${Math.ceil(seconds / 60)} minutos` : `${seconds} ${seconds === 1 ? "segundo" : "segundos"}`;
  return `O modelo atingiu o limite de pedidos. Espere ${wait} e pergunte de novo.`;
}

async function agentStatus(db: D1Database, companyId: string, key: AgentKey, hasModel: boolean): Promise<{ status: AgentStatus; dailyNeuronLimit: number; used: number }> {
  const { enabled, dailyNeuronLimit } = await loadAgentSwitch(db, companyId, key);
  const used = enabled ? await neuronsUsedToday(db, companyId, key) : 0;
  const status: AgentStatus = !enabled ? "off" : !hasModel ? "unavailable" : used >= dailyNeuronLimit ? "limit" : "available";
  return { status, dailyNeuronLimit, used };
}

const BLOCKED_HTTP = { off: 403, unavailable: 503, limit: 429 } as const;

function parseHistory(value: unknown): HistoryTurn[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  const turns = value.slice(-MAX_HISTORY_TURNS).map((turn: unknown) => {
    const { role, text } = (turn ?? {}) as { role?: unknown; text?: unknown };
    return (role === "user" || role === "assistant") && typeof text === "string" ? { role, text: text.slice(0, MAX_HISTORY_TEXT) } as HistoryTurn : null;
  });
  return turns.every((turn) => turn !== null) ? turns as HistoryTurn[] : null;
}

async function requireAdmin<E extends AgentEnv>(c: Context<E>, deps: AgentRouteDeps<E>) {
  const actor = await deps.requireUser(c);
  if (!actor) return { actor: null, refusal: c.json({ error: "Não autenticado" }, 401, PRIVATE) };
  if (actor.role !== "admin") return { actor: null, refusal: c.json({ error: "Somente o Admin usa os agentes" }, 403, PRIVATE) };
  return { actor, refusal: null };
}

function addNotesRoutes<E extends AgentEnv>(routes: Hono<E>, deps: AgentRouteDeps<E>): void {
  routes.get("/agents/route-planner/notes", async (c) => {
    const { actor, refusal } = await requireAdmin(c, deps);
    if (!actor) return refusal;
    return c.json(await loadAgentNotes(deps.operationDatabase(c), actor.company_id, "route_planner"), 200, PRIVATE);
  });

  routes.put("/agents/route-planner/notes", async (c) => {
    const { actor, refusal } = await requireAdmin(c, deps);
    if (!actor) return refusal;
    const body = await readJsonObject<{ notes?: unknown }>(c.req);
    const notes = typeof body?.notes === "string" ? body.notes.trim() : null;
    if (notes === null || notes.length > MAX_AGENT_NOTES_LENGTH) return c.json({ error: `Escreva até ${MAX_AGENT_NOTES_LENGTH} caracteres` }, 400, PRIVATE);
    const db = deps.operationDatabase(c);
    await saveAgentNotes(db, actor.company_id, "route_planner", notes, actor.id);
    return c.json(await loadAgentNotes(db, actor.company_id, "route_planner"), 200, PRIVATE);
  });
}

function addAdminRoutes<E extends AgentEnv>(routes: Hono<E>, deps: AgentRouteDeps<E>): void {
  const provider = deps.distanceProvider ?? new StraightLineProvider();
  const clock = deps.now ?? (() => new Date());

  routes.get("/agents", async (c) => {
    const { actor, refusal } = await requireAdmin(c, deps);
    if (!actor) return refusal;
    const db = deps.operationDatabase(c);
    const agents = await Promise.all(AGENT_KEYS.map(async (key) => {
      const { status } = await agentStatus(db, actor.company_id, key, agentModel(c.env) !== null);
      return { ...AGENTS[key], status, reason: AGENT_STATUS_REASONS[status] };
    }));
    return c.json({ agents }, 200, PRIVATE);
  });

  routes.post("/agents/route-planner/chat", async (c) => {
    const { actor, refusal } = await requireAdmin(c, deps);
    if (!actor) return refusal;
    const db = deps.operationDatabase(c);
    const model = agentModel(c.env);
    const { status, dailyNeuronLimit } = await agentStatus(db, actor.company_id, "route_planner", model !== null);
    if (status !== "available") return c.json({ error: AGENT_STATUS_REASONS[status], status }, BLOCKED_HTTP[status], PRIVATE);

    const body = await readJsonObject<{ question?: unknown; history?: unknown; promoterId?: unknown }>(c.req);
    const question = typeof body?.question === "string" ? body.question.trim() : "";
    const history = parseHistory(body?.history);
    if (!question || question.length > MAX_QUESTION_LENGTH) return c.json({ error: `Escreva uma pergunta de até ${MAX_QUESTION_LENGTH} caracteres` }, 400, PRIVATE);
    if (!history) return c.json({ error: "Histórico da conversa inválido" }, 400, PRIVATE);
    const promoterId = body?.promoterId;
    if (promoterId !== undefined && !await isPromoter(db, actor.company_id, promoterId)) return c.json({ error: "Promotor não encontrado" }, 400, PRIVATE);

    const id = crypto.randomUUID();
    const reserved = await reserveUsage(db, { id, companyId: actor.company_id, agentKey: "route_planner", userId: actor.id, question, model: model!.name }, dailyNeuronLimit);
    if (!reserved) return c.json({ error: AGENT_STATUS_REASONS.limit, status: "limit" }, BLOCKED_HTTP.limit, PRIVATE);
    const result = await runConversation({ db, companyId: actor.company_id, provider, now: clock(), model: model! }, { question, history, promoterId: typeof promoterId === "string" ? promoterId : undefined });
    await finishUsage(db, actor.company_id, id, { answer: result.answer, tools: result.tools, neurons: result.neurons, status: result.failed ? "erro" : "ok" });
    if (result.retryAfterSeconds) return c.json({ error: busyMessage(result.retryAfterSeconds) }, 429, PRIVATE);
    if (result.failed) return c.json({ error: "O agente não conseguiu responder agora. Tente de novo em instantes." }, 502, PRIVATE);
    return c.json({ id, answer: result.answer, sources: result.sources }, 200, PRIVATE);
  });

  routes.put("/agents/route-planner/chat/:id/rating", async (c) => {
    const { actor, refusal } = await requireAdmin(c, deps);
    if (!actor) return refusal;
    const body = await readJsonObject<{ rating?: unknown }>(c.req);
    if (body?.rating !== "bom" && body?.rating !== "ruim") return c.json({ error: "A nota é bom ou ruim" }, 400, PRIVATE);
    const found = await rateUsage(deps.operationDatabase(c), actor.company_id, actor.id, c.req.param("id"), body.rating);
    return found ? c.json({ rating: body.rating }, 200, PRIVATE) : c.json({ error: "Resposta não encontrada" }, 404, PRIVATE);
  });
}

async function isPromoter(db: D1Database, companyId: string, id: unknown): Promise<boolean> {
  if (typeof id !== "string" || id.length > MAX_ID_LENGTH) return false;
  return Boolean(await db.prepare("SELECT 1 AS ok FROM users WHERE id=?1 AND company_id=?2 AND role IN ('promotor','promotor_terceiro')").bind(id, companyId).first());
}

function addMasterRoutes<E extends AgentEnv>(routes: Hono<E>, deps: AgentRouteDeps<E>): void {
  const findCompany = (c: Context<E>, companyId: string) => c.env.DB.prepare("SELECT id,customer_id FROM companies WHERE id=?1").bind(companyId).first<{ id: string; customer_id: string | null }>();
  const openDatabase = async (c: Context<E>, companyId: string) => { try { return await deps.companyDatabase(c, companyId); } catch { return null; } };
  const NO_DATABASE = { error: "Empresa sem banco operacional provisionado" } as const;

  routes.get("/master/companies/:id/agents", async (c) => {
    if (!await deps.requireMaster(c)) return c.json({ error: "Não autenticado" }, 401, PRIVATE);
    const companyId = c.req.param("id");
    const db = await openDatabase(c, companyId);
    if (!db) return c.json(NO_DATABASE, 409, PRIVATE);
    const agents = await Promise.all(AGENT_KEYS.map(async (key) => ({
      key, name: AGENTS[key].name, ...await loadAgentSwitch(db, companyId, key), usage: await usageTotals(db, companyId, key),
    })));
    return c.json({ agents, available: agentModel(c.env) !== null }, 200, PRIVATE);
  });

  routes.put("/master/companies/:id/agents/:key", async (c) => {
    const master = await deps.requireMaster(c);
    if (!master) return c.json({ error: "Não autenticado" }, 401, PRIVATE);
    const key = c.req.param("key");
    if (!isAgentKey(key)) return c.json({ error: "Agente desconhecido" }, 404, PRIVATE);
    const company = await findCompany(c, c.req.param("id"));
    if (!company) return c.json({ error: "Empresa não encontrada" }, 404, PRIVATE);
    const body = await readJsonObject<{ enabled?: unknown; dailyNeuronLimit?: unknown }>(c.req);
    if (!body || typeof body.enabled !== "boolean") return c.json({ error: "Informe enabled como verdadeiro ou falso" }, 400, PRIVATE);
    const limit = body.dailyNeuronLimit;
    if (limit !== undefined && !(typeof limit === "number" && Number.isInteger(limit) && limit >= 1 && limit <= MAX_DAILY_NEURON_LIMIT)) {
      return c.json({ error: `O limite diário é um número inteiro de 1 a ${MAX_DAILY_NEURON_LIMIT}` }, 400, PRIVATE);
    }
    const db = await openDatabase(c, company.id);
    if (!db) return c.json(NO_DATABASE, 409, PRIVATE);
    const current = await loadAgentSwitch(db, company.id, key);
    const next = { enabled: body.enabled, dailyNeuronLimit: (limit as number | undefined) ?? current.dailyNeuronLimit };
    await saveAgentSwitch(db, company.id, key, next, master.username);
    await deps.audit(c, master.id, `company.agent.${key}.${next.enabled ? "enable" : "disable"}`, {
      customerId: company.customer_id ?? undefined, companyId: company.id,
      detail: `${AGENTS[key].name} ${next.enabled ? "ligado" : "desligado"}, limite diário de ${next.dailyNeuronLimit} Neurons`,
    });
    return c.json({ key, ...next }, 200, PRIVATE);
  });
}

export function createAgentRoutes<E extends AgentEnv>(deps: AgentRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  addAdminRoutes(routes, deps);
  addNotesRoutes(routes, deps);
  addMasterRoutes(routes, deps);
  return routes;
}
