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
 *
 * Assinatura do Aparelho (tarefa 03, `queue-signature.ts`): na rota com sessão, o julgamento usa a chave do vínculo do Aparelho da sessão.
 *
 *  POST /queue/signed-batch   corpo { keyId, records: [...] }; o envio sem sessão, para o Promotor com a sessão vencida
 *
 * Sem sessão, quem envia é provado só pela assinatura de cada registro. A chave (`keyId`) aponta, no banco de controle, a Empresa e o usuário;
 * a Empresa nunca é lida do corpo. Vale para o Aparelho vigente, para o substituído dentro do prazo de 7 dias (só o que aconteceu antes da
 * Liberação) e para o usuário desativado dentro de 7 dias (só o que aconteceu antes da desativação). Chave desconhecida, Aparelho sem prazo ou
 * usuário fora do prazo respondem todos 401 `device_not_recognized`, sem dizer qual deles. Há limite de pedidos por chave.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { parseBatch, processBatch, type BatchRecord, type BatchRequest, type DispatchResult } from "./queue-batch";
import { findRefusals, listRefusals, parsePage, saveRefusal } from "./queue-refusals";
import { readJsonObject } from "./json-body";
import { deactivationGraceOpen, deviceViewOf, findDeviceByKeyId, findDeviceForSession, findKeyOwner, findSigningUser, findUserInactivity, overSignedSendLimit, signedSendOpen } from "./device-key-storage";
import { d1Timestamp } from "./password-policy";
import { judgeRecord } from "./queue-signature";

export type QueueBatchEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type QueueBatchActor = { id: string; company_id: string; role: string; device_hash?: string | null };

export interface QueueBatchRouteDeps<E extends QueueBatchEnv> {
  requireUser: (c: Context<E>) => Promise<QueueBatchActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
  roleIsPromoter: (role: never) => boolean;
  /** Chama a rota existente do fato como a própria sessão do Promotor e devolve a resposta dela. */
  dispatch: (c: Context<E>, request: BatchRequest) => Promise<Response>;
  /** Banco de controle: de onde saem o índice das chaves e o limite do envio sem sessão. */
  controlDatabase: (c: Context<E>) => D1Database;
  /** Banco operacional da Empresa que o índice de controle apontou (envio sem sessão). Lança se a Empresa não tiver banco. */
  companyDatabase: (c: Context<E>, companyId: string) => Promise<D1Database>;
  /** Como `dispatch`, mas sem sessão: a rota do fato roda como este usuário, e só o Worker pode pedir isso. */
  dispatchAs: (c: Context<E>, request: BatchRequest, user: { id: string; companyId: string }) => Promise<Response>;
  now?: () => Date;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;
const MAX_SIGNED_BODY_BYTES = 2_000_000;
const KEY_ID = /^[0-9a-f]{64}$/;
const NOT_RECOGNIZED = { error: "Aparelho não reconhecido. Peça a Liberação ao escritório; os registros continuam guardados neste aparelho.", code: "device_not_recognized" } as const;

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
    // O vínculo do Aparelho da sessão decide se há chave para conferir; sem vínculo (ou sem chave) o lote segue como antes.
    const device = actor.device_hash ? await findDeviceForSession(db, actor.company_id, actor.id, actor.device_hash) : null;
    const view = await deviceViewOf(device, { deactivatedAt: null, requireSignature: false });
    const judge = (record: BatchRecord) => judgeRecord(record, view, (deps.now ?? (() => new Date()))());
    const results = await processBatch(parsed.records, async (request) => readResult(await deps.dispatch(c, request)), known,
      (copy) => saveRefusal(db, actor.company_id, actor.id, copy), undefined, judge);
    return c.json({ results }, 200, PRIVATE);
  });

  routes.post("/queue/signed-batch", async (c) => {
    // Um lote válido tem no máximo 25 registros de 64 mil caracteres; corpo maior que isso nem é lido pela rota.
    if (Number(c.req.header("content-length") ?? 0) > MAX_SIGNED_BODY_BYTES) return c.json({ error: "Envio grande demais" }, 413);
    const body = await readJsonObject(c.req);
    const keyId = typeof body?.keyId === "string" && KEY_ID.test(body.keyId) ? body.keyId : null;
    if (!keyId) return c.json({ error: "Informe a chave do Aparelho" }, 400);
    const parsed = parseBatch(body);
    if (!parsed.ok) return c.json({ error: parsed.error }, 400);
    const now = (deps.now ?? (() => new Date()))();
    // Chave desconhecida não gasta linha no limite: a tabela só cresce com chaves que existem.
    const owner = await findKeyOwner(deps.controlDatabase(c), keyId);
    if (!owner) return c.json(NOT_RECOGNIZED, 401);
    if (await overSignedSendLimit(deps.controlDatabase(c), keyId, now)) return c.json({ error: "Muitos envios seguidos deste Aparelho. O envio tenta de novo em instantes.", code: "busy" }, 429, { "retry-after": "60" });
    const db = await deps.companyDatabase(c, owner.companyId);
    const [device, user] = await Promise.all([findDeviceByKeyId(db, owner.companyId, owner.userId, keyId), findSigningUser(deps.controlDatabase(c), owner.companyId, owner.userId)]);
    if (!device || !user || !isPromoter(user.role) || !signedSendOpen(device, d1Timestamp(now))) return c.json(NOT_RECOGNIZED, 401);
    // O banco da Empresa manda: o espelho de controle pode estar atrasado, e os dois precisam concordar que o usuário está ativo.
    const inactivity = await findUserInactivity(db, owner.companyId, owner.userId);
    const inactive = !user.active || inactivity.inactive;
    if (inactive && !deactivationGraceOpen(inactivity.at, now)) return c.json(NOT_RECOGNIZED, 401);
    const deactivatedAt = inactive ? inactivity.at : null;
    const view = await deviceViewOf(device, { deactivatedAt, requireSignature: true });
    if (!view.key) return c.json(NOT_RECOGNIZED, 401);
    const known = await findRefusals(db, owner.companyId, owner.userId, parsed.records.map((record) => record.id));
    const results = await processBatch(parsed.records, async (request) => readResult(await deps.dispatchAs(c, request, { id: owner.userId, companyId: owner.companyId })), known,
      // Sem sessão, quem manda prova só a assinatura; a recusa por assinatura guarda só o essencial (sem conteúdo), para um pedido forjado não encher o banco da Empresa.
      (copy) => saveRefusal(db, owner.companyId, owner.userId, copy, copy.outcome.code?.startsWith("signature_") === true),
      undefined, (record) => judgeRecord(record, view, now));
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
