/**
 * Rota do lote de registros da fila do Promotor (spec fila-offline, tarefa 02).
 *
 *  POST /queue/batch      corpo { records: [{ id, kind, visitId, formatVersion, rawAt, correctedAt, payload }] }
 *  GET  /queue/refusals   Admin: recusas guardadas da Empresa (`?page=`), da mais recente para a mais antiga
 *
 * O lote responde 200 com { results: [{ id, outcome, code?, message?, details? }] }, um resultado por registro e na mesma ordem. Cada
 * registro é entregue à rota que já trata aquele fato, pelo `dispatch` que `index.ts` injeta (mesma sessão, mesmas regras, mesmo banco
 * da Empresa). Recusa definitiva guarda a cópia do registro (sem localização) antes de ser devolvida; reenviar o mesmo UUID devolve a
 * recusa original. Tipo que o servidor ainda não trata volta como `unsupported`: não é recusa e nada é guardado.
 * A Empresa e o Promotor vêm da sessão, nunca do corpo.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { parseBatch, processBatch, type BatchRequest, type DispatchResult } from "./queue-batch";
import { findRefusals, listRefusals, parsePage, saveRefusal } from "./queue-refusals";
import { readJsonObject } from "./json-body";

export type QueueBatchEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type QueueBatchActor = { id: string; company_id: string; role: string };

export interface QueueBatchRouteDeps<E extends QueueBatchEnv> {
  requireUser: (c: Context<E>) => Promise<QueueBatchActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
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
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);

  routes.post("/queue/batch", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isPromoter(actor.role)) return c.json({ error: "Somente Promotores enviam a fila do aparelho" }, 403);
    const parsed = parseBatch(await readJsonObject(c.req));
    if (!parsed.ok) return c.json({ error: parsed.error }, 400);
    const db = deps.operationDatabase(c);
    const known = await findRefusals(db, actor.company_id, actor.id, parsed.records.map((record) => record.id));
    const results = await processBatch(parsed.records, async (request) => readResult(await deps.dispatch(c, request)), known,
      (copy) => saveRefusal(db, actor.company_id, actor.id, copy));
    return c.json({ results }, 200, PRIVATE);
  });

  routes.get("/queue/refusals", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
    const page = parsePage(c.req.query("page"));
    if (page === null) return c.json({ error: "Página inválida" }, 400);
    return c.json(await listRefusals(deps.operationDatabase(c), actor.company_id, page), 200, PRIVATE);
  });

  return routes;
}
