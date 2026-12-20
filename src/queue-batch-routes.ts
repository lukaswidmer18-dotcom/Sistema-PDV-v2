/**
 * Rota do lote de registros da fila do Promotor (spec fila-offline, tarefa 02).
 *
 *  POST /queue/batch   corpo { records: [{ id, kind, visitId, formatVersion, rawAt, correctedAt, payload }] }
 *
 * Responde 200 com { results: [{ id, outcome, code?, message?, details? }] }, um resultado por registro e na mesma ordem. Cada registro
 * é entregue à rota que já trata aquele fato, pelo `dispatch` que `index.ts` injeta (mesma sessão, mesmas regras, mesmo banco da
 * Empresa); este arquivo só autentica, lê o corpo e junta os resultados. A Empresa e o Promotor vêm da sessão, nunca do corpo.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { parseBatch, processBatch, type BatchRequest, type DispatchResult } from "./queue-batch";
import { readJsonObject } from "./json-body";

export type QueueBatchEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type QueueBatchActor = { id: string; company_id: string; role: string };

export interface QueueBatchRouteDeps<E extends QueueBatchEnv> {
  requireUser: (c: Context<E>) => Promise<QueueBatchActor | null>;
  roleIsPromoter: (role: never) => boolean;
  /** Chama a rota existente do fato como a própria sessão do Promotor e devolve a resposta dela. */
  dispatch: (c: Context<E>, request: BatchRequest) => Promise<Response>;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;

async function readResult(response: Response): Promise<DispatchResult> {
  const body = await readJsonObject(response);
  return { status: response.status, body: body ?? {} };
}

export function createQueueBatchRoutes<E extends QueueBatchEnv>(deps: QueueBatchRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isPromoter = (role: string) => (deps.roleIsPromoter as (role: string) => boolean)(role);

  routes.post("/queue/batch", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isPromoter(actor.role)) return c.json({ error: "Somente Promotores enviam a fila do aparelho" }, 403);
    const parsed = parseBatch(await readJsonObject(c.req));
    if (!parsed.ok) return c.json({ error: parsed.error }, 400);
    const results = await processBatch(parsed.records, async (request) => readResult(await deps.dispatch(c, request)));
    return c.json({ results }, 200, PRIVATE);
  });

  return routes;
}
