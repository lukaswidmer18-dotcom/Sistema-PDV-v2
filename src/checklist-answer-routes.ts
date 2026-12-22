/**
 * Rota da resposta de item do Checklist (ticket 02 de checklist-tipos-de-item).
 *
 *  POST /visits/:id/checklist-answers   Promotor dono da Visita em andamento; corpo { itemId, answer, clientId }
 *
 * A leitura das respostas acompanha `GET /visits/:id/photos` (mesmos perfis). Recebe as funções de autenticação por
 * injeção, como as rotas de foto, para ficar fora do caminho de index.ts.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { parseClientId } from "./form-record-storage";
import { recordChecklistAnswer } from "./checklist-answer-storage";
import type { FactInstant } from "./fact-time";

export type ChecklistAnswerEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type ChecklistAnswerActor = { id: string; company_id: string; role: string };

export interface ChecklistAnswerRouteDeps<E extends ChecklistAnswerEnv> {
  requireUser: (c: Context<E>) => Promise<ChecklistAnswerActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsPromoter: (role: never) => boolean;
  /** Quando o fato aconteceu (instante do aparelho corrigido, no envio pela fila); sem isto vale a chegada. */
  factInstant?: (c: Context<E>) => FactInstant;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createChecklistAnswerRoutes<E extends ChecklistAnswerEnv>(deps: ChecklistAnswerRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isPromoter = (role: string) => (deps.roleIsPromoter as (role: string) => boolean)(role);

  routes.post("/visits/:id/checklist-answers", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isPromoter(actor.role)) return c.json({ error: "Somente o Promotor da Visita responde o Checklist" }, 403);
    let body: Record<string, unknown>;
    try {
      body = await c.req.json<Record<string, unknown>>();
    } catch {
      return c.json({ error: "Corpo da requisição inválido" }, 400);
    }
    if (typeof body.itemId !== "string" || !UUID.test(body.itemId)) return c.json({ error: "Informe o item do Checklist" }, 400);
    if (!("answer" in body)) return c.json({ error: "Informe a resposta" }, 400);
    const clientId = parseClientId(body.clientId);
    if (!clientId) return c.json({ error: "Identificador do envio inválido" }, 400);

    const result = await recordChecklistAnswer(deps.operationDatabase(c), {
      companyId: actor.company_id, promoterId: actor.id, visitId: c.req.param("id"), itemId: body.itemId.toLowerCase(), answer: body.answer, clientId,
      ...(deps.factInstant ? { fact: deps.factInstant(c) } : {}),
    });
    switch (result.status) {
      case "recorded": return c.json({ id: result.answerId, eventId: result.eventId, replaced: result.replaced }, 201);
      case "duplicate": return c.json({ eventId: result.eventId, duplicate: true });
      case "visit_closed": return c.json({ error: "Visita não encontrada ou encerrada", code: "visit_closed" }, 404);
      case "item_not_found": return c.json({ error: "Este item não faz parte do Checklist desta Visita ou foi desativado", code: "checklist_item_not_found" }, 422);
      case "invalid": return c.json({ error: result.errors.join("; "), code: "checklist_answer_invalid" }, 422);
      case "concurrent": return c.json({ error: "Dois envios do mesmo item chegaram juntos. Responda de novo.", code: "concurrent_submit" }, 409);
    }
  });

  return routes;
}
