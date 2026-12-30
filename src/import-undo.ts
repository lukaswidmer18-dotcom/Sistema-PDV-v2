/**
 * Desfazer a última importação de cada cadastro, por até 7 dias (ticket 27, item 12). A regra de quem pode ser desfeito é uma só,
 * usada tanto no histórico (para mostrar o botão ou o motivo) quanto na hora de desfazer.
 */
import { loadChanges, UNDO_DAYS, type ImportChange } from "./import-changes";
import type { ImportKind } from "./import-domain";
import type { PlanActor } from "./import-plan";
import { emptyUndoPlan, inList, jsonList, type Skipped, type UndoPlan } from "./import-undo-plan";
import { undoCreated, undoLinks, undoUpdated } from "./import-undo-records";
import { undoRoutes } from "./import-undo-routes";

export type UndoState = { allowed: boolean; reason: string | null };
export type UndoneSummary = { at: string; byName: string; restored: number; deleted: number; deactivated: number; skipped: Skipped[] };
export type UndoResult = { restored: number; deleted: number; deactivated: number; skipped: Skipped[]; warnings: string[] };

export type UndoScope = { db: D1Database; control: D1Database; companyId: string; actor: PlanActor; now?: Date };
export type UndoDeps = {
  /** Recoloca no banco de controle o acesso de um usuário que continua existindo (compensação quando o desfazer falha). */
  syncUserAccess: (userId: string) => Promise<void>;
  recordDeactivation: (user: { id: string; name: string }) => Promise<void>;
  refreshRepetitions: (promoterIds: string[]) => Promise<void>;
};

const MAX_SKIPPED = 300;
/** Cada Repetição conferida custa dezenas de consultas; acima disto o desfazer avisa em vez de estourar o limite da requisição. */
const MAX_REFRESHED = 20;

export class UndoError extends Error {
  constructor(message: string, readonly status: 404 | 409, readonly code: string) {
    super(message);
    this.name = "UndoError";
  }
}

const NOT_LATEST = "Só a última importação de cada cadastro pode ser desfeita";
const REFUSALS = {
  not_completed: "Esta importação não foi gravada",
  already_undone: "Esta importação já foi desfeita",
  not_latest: NOT_LATEST,
  expired: `Passou o prazo de ${UNDO_DAYS} dias para desfazer`,
  no_undo_data: "Importação anterior a este recurso: não há dados para desfazer",
} as const;
type RefusalCode = keyof typeof REFUSALS;

type BatchFacts = { id: string; status: string; createdAt: string; undone: boolean; latest: boolean; hasChanges: boolean };

function refusalOf(batch: BatchFacts, now: Date): RefusalCode | null {
  if (batch.status !== "completed") return "not_completed";
  if (batch.undone) return "already_undone";
  if (!batch.latest) return "not_latest";
  if (Date.parse(`${batch.createdAt.replace(" ", "T")}Z`) + UNDO_DAYS * 86_400_000 < now.getTime()) return "expired";
  return batch.hasChanges ? null : "no_undo_data";
}

/** Id do último lote gravado de cada cadastro. */
async function latestIds(db: D1Database, companyId: string): Promise<Set<string>> {
  const rows = await db.prepare(`SELECT b.id FROM import_batches b WHERE b.company_id=?1 AND b.status='completed' AND b.rowid=(
    SELECT x.rowid FROM import_batches x WHERE x.company_id=b.company_id AND x.kind=b.kind AND x.status='completed' ORDER BY x.created_at DESC,x.rowid DESC LIMIT 1)`)
    .bind(companyId).all<{ id: string }>();
  return new Set(rows.results.map((row) => row.id));
}

type UndoRow = { batch_id: string; undone_by_name: string; restored_count: number; deleted_count: number; deactivated_count: number; skipped_json: string; created_at: string };

/** Estado do desfazer de cada lote listado: o que pode, o motivo da recusa e quem já desfez. */
export async function undoStates(db: D1Database, companyId: string, batches: ReadonlyArray<{ id: string; status: string; createdAt: string }>, now: Date = new Date()): Promise<Map<string, { undo: UndoState; undone: UndoneSummary | null; code: RefusalCode | null }>> {
  const latest = await latestIds(db, companyId);
  const withChanges = new Set((await db.prepare("SELECT DISTINCT batch_id FROM import_batch_changes WHERE company_id=?1").bind(companyId).all<{ batch_id: string }>()).results.map((row) => row.batch_id));
  const undos = new Map((await db.prepare("SELECT batch_id,undone_by_name,restored_count,deleted_count,deactivated_count,skipped_json,created_at FROM import_batch_undos WHERE company_id=?1")
    .bind(companyId).all<UndoRow>()).results.map((row) => [row.batch_id, row]));
  return new Map(batches.map((batch) => {
    const done = undos.get(batch.id);
    const code = refusalOf({ ...batch, undone: Boolean(done), latest: latest.has(batch.id), hasChanges: withChanges.has(batch.id) }, now);
    const undone = done ? { at: done.created_at, byName: done.undone_by_name, restored: done.restored_count, deleted: done.deleted_count, deactivated: done.deactivated_count, skipped: JSON.parse(done.skipped_json) as Skipped[] } : null;
    return [batch.id, { undo: { allowed: code === null, reason: code && code !== "not_completed" && code !== "already_undone" ? REFUSALS[code] : null }, undone, code }];
  }));
}

export async function loadBatchKind(db: D1Database, companyId: string, batchId: string): Promise<ImportKind | null> {
  const row = await db.prepare("SELECT kind FROM import_batches WHERE id=?1 AND company_id=?2").bind(batchId, companyId).first<{ kind: ImportKind }>();
  return row?.kind ?? null;
}

async function buildPlan(scope: UndoScope, changes: readonly ImportChange[], now: Date): Promise<UndoPlan> {
  const plan = emptyUndoPlan();
  const context = { db: scope.db, control: scope.control, companyId: scope.companyId, actorId: scope.actor.id, now };
  await undoLinks(context, plan, changes.filter((change) => change.entity === "link"));
  await undoRoutes(context, plan, changes.filter((change) => change.entity === "route"));
  await undoUpdated(context, plan, changes.filter((change) => change.entity !== "link" && change.entity !== "route" && change.op === "update"));
  await undoCreated(context, plan, changes.filter((change) => change.entity !== "link" && change.entity !== "route" && change.op === "create") as Parameters<typeof undoCreated>[2]);
  return plan;
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message.slice(0, 300) : "erro desconhecido");

/** Sessões e fatores primeiro: apontam para a linha de acesso. */
function removeAccessStatements(control: D1Database, companyId: string, userIds: readonly string[]): D1PreparedStatement[] {
  const list = jsonList(userIds);
  return [
    ...["sessions", "user_second_factor", "user_recovery_codes", "login_challenges"].map((table) =>
      control.prepare(`DELETE FROM ${table} WHERE user_id IN (SELECT id FROM auth_users WHERE company_id=?1 AND id IN ${inList(2)})`).bind(companyId, list)),
    control.prepare(`DELETE FROM auth_users WHERE company_id=?1 AND id IN ${inList(2)}`).bind(companyId, list),
  ];
}

/** O que vem depois de gravado: nada daqui derruba o desfazer, só vira aviso. */
async function afterUndo(scope: UndoScope, plan: UndoPlan, deps: UndoDeps, batchId: string): Promise<string[]> {
  const { control, companyId } = scope;
  const warnings: string[] = [];
  if (plan.deactivatedUsers.length) {
    const list = jsonList(plan.deactivatedUsers.map((user) => user.id));
    try {
      await control.batch([
        control.prepare(`UPDATE auth_users SET active=0 WHERE company_id=?1 AND id IN ${inList(2)}`).bind(companyId, list),
        control.prepare(`DELETE FROM sessions WHERE user_id IN (SELECT id FROM auth_users WHERE company_id=?1 AND id IN ${inList(2)})`).bind(companyId, list),
      ]);
      for (const user of plan.deactivatedUsers) await deps.recordDeactivation(user);
    } catch (error) {
      console.error("import.undo_access_failed", { companyId, batchId, reason: reasonOf(error) });
      warnings.push("O acesso dos Promotores desativados não foi atualizado: confira na tela de Usuários");
    }
  }
  const promoters = [...plan.refreshPromoters];
  if (promoters.length > MAX_REFRESHED) warnings.push("Há muitas Repetições de Rotas afetadas: confira-as na tela de Rotas");
  if (promoters.length) await deps.refreshRepetitions(promoters.slice(0, MAX_REFRESHED));
  return warnings;
}

export async function undoImport(scope: UndoScope, batchId: string, deps: UndoDeps): Promise<UndoResult> {
  const { db, control, companyId, actor } = scope;
  const now = scope.now ?? new Date();
  const batch = await db.prepare("SELECT id,status,created_at AS createdAt FROM import_batches WHERE id=?1 AND company_id=?2")
    .bind(batchId, companyId).first<{ id: string; status: string; createdAt: string }>();
  if (!batch) throw new UndoError("Importação não encontrada", 404, "not_found");
  const state = (await undoStates(db, companyId, [batch], now)).get(batch.id);
  if (state?.code) throw new UndoError(REFUSALS[state.code], 409, state.code);

  const plan = await buildPlan(scope, await loadChanges(db, companyId, batchId), now);
  const skipped = plan.skipped.slice(0, MAX_SKIPPED);
  // O registro vem primeiro: um segundo desfazer ao mesmo tempo falha na chave e derruba a `batch()` inteira.
  const record = db.prepare(`INSERT INTO import_batch_undos (batch_id,company_id,undone_by,undone_by_name,support_master_id,restored_count,deleted_count,deactivated_count,skipped_json)
    VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)`).bind(batchId, companyId, actor.id, actor.name.slice(0, 120), actor.supportMasterId, plan.restored, plan.deleted, plan.deactivated, JSON.stringify(skipped));
  const forget = db.prepare("DELETE FROM import_batch_changes WHERE company_id=?1 AND batch_id=?2").bind(companyId, batchId);

  try {
    // O acesso de quem vai ser excluído sai antes: assim o nome de usuário nunca fica preso a uma conta que não existe mais.
    if (plan.removedUsers.length) await control.batch(removeAccessStatements(control, companyId, plan.removedUsers));
    await db.batch([record, ...plan.statements, forget]);
  } catch (error) {
    console.error("import.undo_failed", { companyId, batchId, reason: reasonOf(error) });
    for (const userId of plan.removedUsers) await deps.syncUserAccess(userId);
    throw new UndoError("Não foi possível desfazer e nada foi alterado. Os dados mudaram agora há pouco? Tente de novo", 409, "undo_failed");
  }

  const warnings = await afterUndo(scope, plan, deps, batchId);
  return { restored: plan.restored, deleted: plan.deleted, deactivated: plan.deactivated, skipped, warnings };
}
