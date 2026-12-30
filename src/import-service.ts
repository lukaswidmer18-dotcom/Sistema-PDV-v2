/**
 * Prévia e gravação da carga por planilha (ticket 27, itens 10 e 11). A prévia só lê; a confirmação recalcula o plano com o
 * estado atual do banco e grava tudo numa única `batch()` do D1 (atômica), junto com o registro do lote.
 */
import { changeStatements, type ImportChange } from "./import-changes";
import { undoStates, type UndoState, type UndoneSummary } from "./import-undo";
import { IMPORT_LIMITS, IMPORT_SPECS, exampleRowLines, extractRows, mapHeaders, type ImportGrid, type ImportKind } from "./import-domain";
import { PlanLog, chunk, emptyPlan, type ClassChange, type ImportCounts, type ImportIssue, type Plan, type PlanActor, type RouteImpact } from "./import-plan";
import { planProducts, planRegions } from "./import-plan-catalog";
import { planProductPdvs } from "./import-plan-links";
import { planPdvs } from "./import-plan-pdvs";
import { planPromoters } from "./import-plan-promoters";
import { planRoutes } from "./import-plan-routes";
import { d1Timestamp } from "./password-policy";

export class ImportError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409 | 422 | 500, readonly code: string, readonly details: Record<string, unknown> = {}) {
    super(message);
    this.name = "ImportError";
  }
}

export type ImportDeps = { hashPassword: (password: string) => Promise<string>; generateTemporaryPassword: () => string };
export type ImportScope = { db: D1Database; control: D1Database; companyId: string; actor: PlanActor; now?: Date };
export type ImportInput = { kind: ImportKind; fileName: string; grid: ImportGrid };

export type PreviewResult = {
  kind: ImportKind; fileName: string; canCommit: boolean; fileErrors: string[]; fileWarnings: string[]; counts: ImportCounts;
  issues: ImportIssue[]; issuesTruncated: boolean; rowErrors: Array<{ line: number; message: string }>;
  routeImpact: RouteImpact[]; classChanges: ClassChange[]; extra: Record<string, number>;
};

export type Credential = { line: number; name: string; username: string; temporaryPassword: string };
export type CommitResult = Omit<PreviewResult, "canCommit"> & { batchId: string | null; alreadyApplied: boolean; credentials: Credential[]; expiresInDays: number };

type Analysis = { result: PreviewResult; plan: Plan };

const PLANNERS = { regions: planRegions, products: planProducts, pdvs: planPdvs, product_pdvs: planProductPdvs, promoters: planPromoters, routes: planRoutes } as const;

function rowErrorsOf(issues: readonly ImportIssue[]): Array<{ line: number; message: string }> {
  const byLine = new Map<number, string[]>();
  for (const issue of issues) if (issue.severity === "error") byLine.set(issue.line, [...(byLine.get(issue.line) ?? []), `${issue.column ? `${issue.column}: ` : ""}${issue.message}`]);
  return [...byLine].sort((left, right) => left[0] - right[0]).map(([line, messages]) => ({ line, message: messages.join(" | ").slice(0, 400) }));
}

async function analyze(scope: ImportScope, input: ImportInput): Promise<Analysis> {
  const { kind, fileName, grid } = input;
  const mapping = mapHeaders(kind, grid.headers);
  const fileErrors: string[] = [];
  if (mapping.missing.length) fileErrors.push(`Faltam colunas obrigatórias: ${mapping.missing.join(", ")}. O arquivo inteiro foi recusado`);
  if (mapping.duplicated.length) fileErrors.push(`Colunas repetidas no cabeçalho: ${mapping.duplicated.join(", ")}`);
  const fileWarnings: string[] = mapping.unknown.length ? [`Colunas ignoradas (não fazem parte desta planilha): ${mapping.unknown.join(", ")}`] : [];
  const rows = fileErrors.length ? [] : extractRows(kind, grid, mapping);
  const exampleLines = fileErrors.length ? [] : exampleRowLines(kind, grid, mapping);
  if (exampleLines.length) fileWarnings.push(`${exampleLines.length === 1 ? `A linha ${exampleLines[0]} é` : `As linhas ${exampleLines.join(", ")} são`} o exemplo do modelo e ${exampleLines.length === 1 ? "foi ignorada" : "foram ignoradas"}`);
  if (!fileErrors.length && !rows.length) fileErrors.push("O arquivo não tem linhas de dados");
  const log = new PlanLog();
  let plan: Plan = emptyPlan();
  if (!fileErrors.length) {
    plan = await PLANNERS[kind]({ db: scope.db, control: scope.control, companyId: scope.companyId, actor: scope.actor, rows, now: scope.now ?? new Date(), log });
    if (plan.promoters.length > IMPORT_LIMITS.maxPromoters) fileErrors.push(`Importe no máximo ${IMPORT_LIMITS.maxPromoters} Promotores por arquivo (cada senha provisória custa processamento). Divida em arquivos menores`);
    if (plan.statements.length + plan.promoters.length > IMPORT_LIMITS.maxBatchStatements) fileErrors.push(`Esta importação precisaria de ${plan.statements.length + plan.promoters.length} instruções de gravação e o limite é ${IMPORT_LIMITS.maxBatchStatements}. Divida o arquivo em partes menores`);
  }
  const counts = log.counts(rows.length);
  if (rows.length && counts.errorRows * 2 >= rows.length) fileWarnings.push("Metade ou mais das linhas tem erro: confira se este é o arquivo certo e se escolheu o tipo de planilha correto");
  const issues = [...log.issues].sort((left, right) => left.line - right.line || (left.severity === right.severity ? 0 : left.severity === "error" ? -1 : 1));
  const result: PreviewResult = {
    kind, fileName, canCommit: !fileErrors.length && counts.create + counts.update > 0, fileErrors, fileWarnings: [...fileWarnings, ...plan.fileWarnings], counts,
    issues: issues.slice(0, IMPORT_LIMITS.maxIssuesReturned), issuesTruncated: issues.length > IMPORT_LIMITS.maxIssuesReturned, rowErrors: rowErrorsOf(issues),
    routeImpact: plan.impact, classChanges: plan.classChanges.slice(0, IMPORT_LIMITS.maxIssuesReturned), extra: plan.extra,
  };
  return { result, plan };
}

export async function previewImport(scope: ImportScope, input: ImportInput): Promise<PreviewResult> {
  return (await analyze(scope, input)).result;
}

async function existingBatch(db: D1Database, companyId: string, batchId: string) {
  return db.prepare("SELECT id,kind,file_name,status,row_count,created_count,updated_count,unchanged_count,error_count,warning_count FROM import_batches WHERE id=?1 AND company_id=?2")
    .bind(batchId, companyId).first<{ id: string; kind: ImportKind; file_name: string; status: string; row_count: number; created_count: number; updated_count: number; unchanged_count: number; error_count: number; warning_count: number }>();
}

function alreadyApplied(row: NonNullable<Awaited<ReturnType<typeof existingBatch>>>): CommitResult {
  return {
    kind: row.kind, fileName: row.file_name, batchId: row.id, alreadyApplied: true, fileErrors: [], fileWarnings: [], issues: [], issuesTruncated: false, rowErrors: [], routeImpact: [], classChanges: [], extra: {}, credentials: [], expiresInDays: IMPORT_LIMITS.provisionalPasswordDays,
    counts: { rows: row.row_count, create: row.created_count, update: row.updated_count, unchanged: row.unchanged_count, errorRows: row.error_count, warnings: row.warning_count },
  };
}

type NewUser = { id: string; promoter: Plan["promoters"][number]; hash: string; expiresAt: string; password: string };

async function promoterStatements(db: D1Database, scope: ImportScope, plan: Plan, deps: ImportDeps, now: Date): Promise<{ statements: D1PreparedStatement[]; users: NewUser[] }> {
  const expiresAt = d1Timestamp(new Date(now.getTime() + IMPORT_LIMITS.provisionalPasswordDays * 86_400_000));
  const users: NewUser[] = [];
  for (const promoter of plan.promoters) {
    const password = deps.generateTemporaryPassword();
    users.push({ id: crypto.randomUUID(), promoter, hash: await deps.hashPassword(password), expiresAt, password });
  }
  const statements = users.map((user) => db.prepare(`INSERT INTO users (id,company_id,username,username_key,role,region_id,password_hash,must_change_password,temporary_password_expires_at)
    VALUES (?1,?2,?3,?4,'promotor',?5,?6,1,?7)`).bind(user.id, scope.companyId, user.promoter.username, user.promoter.usernameKey, user.promoter.regionId, user.hash, user.expiresAt));
  return { statements, users };
}

function describeFailure(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 300) : "erro desconhecido";
}

async function syncPromoterAccess(scope: ImportScope, users: readonly NewUser[], batchId: string): Promise<void> {
  try {
    await scope.control.batch(users.map((user) => scope.control.prepare(`INSERT INTO auth_users (id,company_id,username,username_key,email,role,active,password_hash,must_change_password,temporary_password_expires_at)
      VALUES (?1,?2,?3,?4,NULL,'promotor',1,?5,1,?6)`).bind(user.id, scope.companyId, user.promoter.username, user.promoter.usernameKey, user.hash, user.expiresAt)));
  } catch (error) {
    console.error("import.promoters.access_sync_failed", { companyId: scope.companyId, batchId, reason: describeFailure(error) });
    // Desfaz a gravação do lote: sem a linha no banco de controle o Promotor não consegue entrar, e o login ficaria preso.
    const ids = users.map((user) => user.id);
    try {
      await scope.db.batch([
        ...chunk(ids, IMPORT_LIMITS.maxParams - 2).map((group) => scope.db.prepare(`DELETE FROM users WHERE company_id=? AND id IN (${group.map(() => "?").join(",")})`).bind(scope.companyId, ...group)),
        scope.db.prepare("UPDATE import_batches SET status='failed',note=?1 WHERE id=?2 AND company_id=?3").bind("Acesso dos Promotores não liberado; gravação desfeita", batchId, scope.companyId),
      ]);
    } catch (undoError) {
      console.error("import.promoters.undo_failed", { companyId: scope.companyId, batchId, reason: describeFailure(undoError) });
      throw new ImportError("Os Promotores foram gravados, mas o acesso deles não foi liberado. Redefina a senha de cada um na tela de Usuários", 500, "access_sync_failed");
    }
    throw new ImportError("Não foi possível liberar o acesso dos Promotores. Nada foi gravado; tente de novo", 500, "access_sync_failed");
  }
}

export async function commitImport(scope: ImportScope, input: ImportInput, options: { batchId: string; confirmImpact: boolean }, deps: ImportDeps): Promise<CommitResult> {
  const { db, companyId, actor } = scope;
  const previous = await existingBatch(db, companyId, options.batchId);
  if (previous?.status === "failed") throw new ImportError("Essa tentativa de gravação falhou e foi desfeita. Confira a planilha de novo e grave outra vez", 409, "batch_failed");
  if (previous) return alreadyApplied(previous);
  const { result, plan } = await analyze(scope, input);
  if (result.fileErrors.length) throw new ImportError(result.fileErrors[0], 422, "file_rejected", { fileErrors: result.fileErrors });
  if (plan.impact.length && !options.confirmImpact) throw new ImportError("Confirme as paradas de Rota de hoje em diante afetadas antes de gravar", 409, "needs_confirmation", { routeImpact: plan.impact });
  const base: CommitResult = { ...result, batchId: null, alreadyApplied: false, credentials: [], expiresInDays: IMPORT_LIMITS.provisionalPasswordDays };
  if (!result.canCommit) return base;

  const now = scope.now ?? new Date();
  const { statements: userStatements, users } = await promoterStatements(db, scope, plan, deps, now);
  const { counts } = result;
  const batchRow = db.prepare(`INSERT INTO import_batches (id,company_id,kind,file_name,created_by,created_by_name,support_master_id,row_count,created_count,updated_count,unchanged_count,error_count,warning_count,note)
    VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)`)
    .bind(options.batchId, companyId, input.kind, input.fileName.slice(0, 200), actor.id, actor.name.slice(0, 120), actor.supportMasterId, counts.rows, counts.create, counts.update, counts.unchanged, counts.errorRows, counts.warnings, plan.batchNote ?? null);
  const changes: ImportChange[] = [...plan.changes, ...users.map((user): ImportChange => ({ entity: "user", op: "create", id: user.id }))];
  try {
    await db.batch([...plan.statements, ...userStatements, batchRow, ...changeStatements(db, companyId, options.batchId, changes)]);
  } catch (error) {
    const raced = await existingBatch(db, companyId, options.batchId);
    if (raced?.status === "completed") return alreadyApplied(raced);
    console.error("import.commit_failed", { companyId, kind: input.kind, batchId: options.batchId, reason: describeFailure(error) });
    throw new ImportError("Não foi possível gravar a importação e nada foi alterado. Os dados mudaram desde a conferência? Confira de novo e tente outra vez", 409, "commit_failed");
  }
  if (users.length) await syncPromoterAccess(scope, users, options.batchId);
  return { ...base, batchId: options.batchId, credentials: users.map((user) => ({ line: user.promoter.line, name: user.promoter.name, username: user.promoter.username, temporaryPassword: user.password })) };
}

export type BatchSummary = { id: string; kind: ImportKind; kindLabel: string; fileName: string; createdByName: string; support: boolean; createdAt: string; status: string; note: string | null; counts: Omit<ImportCounts, "rows"> & { rows: number }; undo: UndoState; undone: UndoneSummary | null };

export async function listImportBatches(db: D1Database, companyId: string): Promise<BatchSummary[]> {
  const rows = await db.prepare(`SELECT id,kind,file_name,created_by_name,support_master_id,row_count,created_count,updated_count,unchanged_count,error_count,warning_count,status,note,created_at
    FROM import_batches WHERE company_id=?1 ORDER BY created_at DESC,id LIMIT 50`).bind(companyId).all<{ id: string; kind: ImportKind; file_name: string; created_by_name: string; support_master_id: string | null; row_count: number; created_count: number; updated_count: number; unchanged_count: number; error_count: number; warning_count: number; status: string; note: string | null; created_at: string }>();
  const states = await undoStates(db, companyId, rows.results.map((row) => ({ id: row.id, status: row.status, createdAt: row.created_at })));
  return rows.results.map((row) => ({
    undo: states.get(row.id)?.undo ?? { allowed: false, reason: null }, undone: states.get(row.id)?.undone ?? null,
    id: row.id, kind: row.kind, kindLabel: IMPORT_SPECS[row.kind]?.label ?? row.kind, fileName: row.file_name, createdByName: row.created_by_name, support: Boolean(row.support_master_id), createdAt: row.created_at, status: row.status, note: row.note,
    counts: { rows: row.row_count, create: row.created_count, update: row.updated_count, unchanged: row.unchanged_count, errorRows: row.error_count, warnings: row.warning_count },
  }));
}
