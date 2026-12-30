/**
 * Carga inicial dos cadastros por planilha (ticket 27).
 *
 *  GET  /imports          histórico dos lotes da Empresa e os limites (só Admin)
 *  POST /imports/preview  confere a planilha linha a linha SEM gravar (corpo: kind, fileName, headers, rows)
 *  POST /imports/commit   confere de novo e grava tudo numa única transação (mesmo corpo + batchId UUID, confirmImpact opcional)
 *  POST /imports/:id/undo desfaz o último lote do cadastro, por até 7 dias (só Admin)
 *
 * O navegador lê o .xlsx/CSV e envia só a grade de texto; o servidor interpreta e revalida tudo. A Empresa vem só da sessão.
 * Vive em arquivo próprio e recebe a autenticação por injeção, como photo-routes.ts.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { routeBuildRefusal } from "./route-builder-policy";
import { IMPORT_LIMITS, IMPORT_ORDER, IMPORT_SPECS, checkGridShape, isImportKind, type ImportGrid, type ImportKind } from "./import-domain";
import { ImportError, commitImport, listImportBatches, previewImport, type ImportDeps, type ImportScope } from "./import-service";
import { UndoError, loadBatchKind, undoImport } from "./import-undo";
import { readJsonObject } from "./json-body";

export type ImportEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type ImportActor = { id: string; company_id: string; role: string; username: string; support_master_id?: string };

export interface ImportRouteDeps<E extends ImportEnv> extends ImportDeps {
  requireUser: (c: Context<E>) => Promise<ImportActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  controlDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
  syncUserAccess: (c: Context<E>, userId: string) => Promise<void>;
  recordDeactivation: (c: Context<E>, actor: ImportActor, user: { id: string; name: string }) => Promise<void>;
  refreshRepetitions: (db: D1Database, companyId: string, promoterIds: readonly string[], actorId: string) => Promise<void>;
}

const PRIVATE_HEADERS = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function cleanFileName(value: unknown): string {
  const text = typeof value === "string" ? value : "";
  return text.replace(/[\u0000-\u001f\u007f]/g, "").split(/[\\/]/).pop()?.trim().slice(0, 200) || "planilha";
}

export function createImportRoutes<E extends ImportEnv>(deps: ImportRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);

  async function authorize(c: Context<E>): Promise<{ actor: ImportActor; scope: ImportScope } | Response> {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401, PRIVATE_HEADERS);
    if (!isAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403, PRIVATE_HEADERS);
    return { actor, scope: { db: deps.operationDatabase(c), control: deps.controlDatabase(c), companyId: actor.company_id, actor: { id: actor.id, name: actor.username, supportMasterId: actor.support_master_id ?? null } } };
  }

  async function readInput(c: Context<E>, actor: ImportActor): Promise<{ kind: ImportKind; fileName: string; grid: ImportGrid; body: Record<string, unknown> } | Response> {
    const declared = Number(c.req.header("content-length") ?? 0);
    if (declared > IMPORT_LIMITS.maxBodyBytes) return c.json({ error: "Arquivo grande demais para importar de uma vez. Divida em arquivos menores" }, 413, PRIVATE_HEADERS);
    const body = await readJsonObject(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400, PRIVATE_HEADERS);
    if (!isImportKind(body.kind)) return c.json({ error: "Tipo de planilha inválido" }, 400, PRIVATE_HEADERS);
    // A planilha de Rotas cria Rotas: vale a mesma regra de quem monta Rota (Admin terceiro só com a liberação do Admin da casa).
    if (body.kind === "routes") {
      const refusal = await routeBuildRefusal(deps.operationDatabase(c), actor);
      if (refusal) return c.json(refusal, 403, PRIVATE_HEADERS);
    }
    const shape = checkGridShape(body.headers, body.rows);
    if (!shape.ok) return c.json({ error: shape.error }, 422, PRIVATE_HEADERS);
    return { kind: body.kind, fileName: cleanFileName(body.fileName), grid: shape.grid, body };
  }

  function fail(c: Context<E>, error: unknown) {
    if (error instanceof UndoError) return c.json({ error: error.message, code: error.code }, error.status, PRIVATE_HEADERS);
    if (error instanceof ImportError) return c.json({ error: error.message, code: error.code, ...error.details }, error.status, PRIVATE_HEADERS);
    console.error("import.unexpected_failure", { reason: error instanceof Error ? error.message.slice(0, 300) : "erro desconhecido" });
    return c.json({ error: "Não foi possível processar a planilha. Tente de novo" }, 500, PRIVATE_HEADERS);
  }

  routes.get("/imports", async (c) => {
    const auth = await authorize(c);
    if (auth instanceof Response) return auth;
    try {
      return c.json({
        batches: await listImportBatches(auth.scope.db, auth.scope.companyId),
        order: IMPORT_ORDER.map((kind) => ({ kind, label: IMPORT_SPECS[kind].label })),
        limits: { maxRows: IMPORT_LIMITS.maxRows, maxFileBytes: IMPORT_LIMITS.maxFileBytes, maxPromoters: IMPORT_LIMITS.maxPromoters, provisionalPasswordDays: IMPORT_LIMITS.provisionalPasswordDays },
      }, 200, PRIVATE_HEADERS);
    } catch (error) { return fail(c, error); }
  });

  routes.post("/imports/preview", async (c) => {
    const auth = await authorize(c);
    if (auth instanceof Response) return auth;
    const input = await readInput(c, auth.actor);
    if (input instanceof Response) return input;
    try {
      return c.json(await previewImport(auth.scope, input), 200, PRIVATE_HEADERS);
    } catch (error) { return fail(c, error); }
  });

  routes.post("/imports/commit", async (c) => {
    const auth = await authorize(c);
    if (auth instanceof Response) return auth;
    const input = await readInput(c, auth.actor);
    if (input instanceof Response) return input;
    const batchId = input.body.batchId;
    if (typeof batchId !== "string" || !UUID.test(batchId)) return c.json({ error: "Identificador da importação inválido" }, 400, PRIVATE_HEADERS);
    try {
      return c.json(await commitImport(auth.scope, input, { batchId: batchId.toLowerCase(), confirmImpact: input.body.confirmImpact === true }, deps), 200, PRIVATE_HEADERS);
    } catch (error) { return fail(c, error); }
  });

  routes.post("/imports/:id/undo", async (c) => {
    const auth = await authorize(c);
    if (auth instanceof Response) return auth;
    const batchId = c.req.param("id").toLowerCase();
    const { db, companyId, actor } = auth.scope;
    try {
      const kind = await loadBatchKind(db, companyId, batchId);
      // Excluir usuário é só do Admin (mesma regra da tela de Usuários).
      if (kind === "promoters" && auth.actor.role !== "admin") return c.json({ error: "Somente Admin pode desfazer a importação de Promotores" }, 403, PRIVATE_HEADERS);
      // Desfazer Rotas mexe em Rota: vale a mesma regra de quem as monta.
      if (kind === "routes") {
        const refusal = await routeBuildRefusal(db, auth.actor);
        if (refusal) return c.json(refusal, 403, PRIVATE_HEADERS);
      }
      const result = await undoImport(auth.scope, batchId, {
        syncUserAccess: (userId) => deps.syncUserAccess(c, userId),
        recordDeactivation: (user) => deps.recordDeactivation(c, auth.actor, user),
        refreshRepetitions: (promoterIds) => deps.refreshRepetitions(db, companyId, promoterIds, actor.id),
      });
      return c.json(result, 200, PRIVATE_HEADERS);
    } catch (error) { return fail(c, error); }
  });

  return routes;
}
