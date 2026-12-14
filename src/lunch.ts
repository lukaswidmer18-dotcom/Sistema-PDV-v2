/**
 * Almoço opcional por Empresa (spec acesso-e-termo, ticket 05; migration 0038; ADR 0007).
 *
 * Só dois instantes por Jornada (saída e retorno, relógio do servidor): nenhuma coordenada, bateria ou medida, e nenhuma conta de
 * horas. A opção nasce desligada (sem linha = desligada) e só o Master a liga. Todo SQL é parametrizado e filtrado por `company_id`;
 * a Empresa e o Promotor sempre vêm da sessão, nunca do corpo.
 */

export const LUNCH_COMMENT_MAX = 500;

export type LunchState = { id: string; leftAt: string; returnedAt: string | null };
export type LunchComment = { id: string; authorName: string; support: boolean; comment: string; createdAt: string };
export type LunchEntry = {
  id: string; journeyId: string; localDate: string; promoterId: string; promoterName: string; regionId: string | null;
  leftAt: string; returnedAt: string | null; comments: LunchComment[];
};

export type LeaveResult = { ok: true; lunch: LunchState } | { ok: false; reason: "disabled" | "no_journey" | "visit_in_progress" | "already_taken" };
export type ReturnResult = { ok: true; lunch: LunchState } | { ok: false; reason: "disabled" | "no_open_lunch" };

export const LUNCH_REFUSALS: Readonly<Record<string, { status: number; error: string; code: string }>> = {
  disabled: { status: 409, error: "O Almoço não está ligado na sua Empresa", code: "lunch_disabled" },
  no_journey: { status: 409, error: "Inicie a Jornada antes de sair para o Almoço", code: "lunch_no_journey" },
  visit_in_progress: { status: 409, error: "Encerre a Visita em andamento antes de sair para o Almoço", code: "lunch_visit_in_progress" },
  already_taken: { status: 409, error: "O Almoço desta Jornada já foi registrado", code: "lunch_already_taken" },
  no_open_lunch: { status: 409, error: "Não há Almoço em aberto para registrar o retorno", code: "lunch_not_open" },
};

type LunchRow = { id: string; left_at: string; returned_at: string | null };
const toState = (row: LunchRow): LunchState => ({ id: row.id, leftAt: row.left_at, returnedAt: row.returned_at });

export async function isLunchEnabled(db: D1Database, companyId: string): Promise<boolean> {
  const row = await db.prepare("SELECT enabled FROM lunch_settings WHERE company_id=?1").bind(companyId).first<{ enabled: number }>();
  return row?.enabled === 1;
}

/** Liga ou desliga. Só o Master chama isto. Devolve o valor anterior, para a trilha do Master dizer o que mudou. */
export async function setLunchEnabled(db: D1Database, companyId: string, enabled: boolean, updatedBy: string): Promise<{ previous: boolean }> {
  const previous = await isLunchEnabled(db, companyId);
  await db.prepare(`INSERT INTO lunch_settings (company_id,enabled,updated_by,updated_at) VALUES (?1,?2,?3,datetime('now'))
    ON CONFLICT(company_id) DO UPDATE SET enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
    .bind(companyId, enabled ? 1 : 0, updatedBy).run();
  return { previous };
}

export async function lunchOfJourney(db: D1Database, companyId: string, journeyId: string): Promise<LunchState | null> {
  const row = await db.prepare("SELECT id,left_at,returned_at FROM journey_lunches WHERE company_id=?1 AND journey_id=?2")
    .bind(companyId, journeyId).first<LunchRow>();
  return row ? toState(row) : null;
}

/** Almoço aberto (sem retorno) de uma Jornada, só quando a opção está ligada. Usado para recusar Visita nova e encerramento da Jornada. */
export async function hasOpenLunch(db: D1Database, companyId: string, journeyId: string): Promise<boolean> {
  const row = await db.prepare(`SELECT 1 AS found FROM journey_lunches l JOIN lunch_settings s ON s.company_id=l.company_id AND s.enabled=1
    WHERE l.company_id=?1 AND l.journey_id=?2 AND l.returned_at IS NULL`).bind(companyId, journeyId).first();
  return Boolean(row);
}

/** Sai para o almoço. A condição inteira está no INSERT, então duas chamadas ao mesmo tempo ou uma Visita aberta no meio não passam. */
export async function leaveForLunch(db: D1Database, companyId: string, promoterId: string, journeyId: string): Promise<LeaveResult> {
  const id = crypto.randomUUID();
  let changes = 0;
  try {
    const result = await db.prepare(`INSERT INTO journey_lunches (id,company_id,journey_id,promoter_id,left_at)
      SELECT ?1,?2,j.id,j.promoter_id,datetime('now') FROM journeys j
      WHERE j.id=?3 AND j.company_id=?2 AND j.promoter_id=?4 AND j.ended_at IS NULL
        AND EXISTS (SELECT 1 FROM lunch_settings s WHERE s.company_id=?2 AND s.enabled=1)
        AND NOT EXISTS (SELECT 1 FROM visits v WHERE v.company_id=?2 AND v.promoter_id=?4 AND v.status='IN_PROGRESS')`)
      .bind(id, companyId, journeyId, promoterId).run();
    changes = Number(result.meta.changes);
  } catch (error) {
    if (!/UNIQUE/i.test(error instanceof Error ? error.message : "")) throw error;
    return { ok: false, reason: "already_taken" };
  }
  if (changes === 1) {
    const row = await db.prepare("SELECT id,left_at,returned_at FROM journey_lunches WHERE id=?1 AND company_id=?2").bind(id, companyId).first<LunchRow>();
    if (row) return { ok: true, lunch: toState(row) };
  }
  if (!await isLunchEnabled(db, companyId)) return { ok: false, reason: "disabled" };
  const open = await db.prepare("SELECT id FROM journeys WHERE id=?1 AND company_id=?2 AND promoter_id=?3 AND ended_at IS NULL")
    .bind(journeyId, companyId, promoterId).first();
  if (!open) return { ok: false, reason: "no_journey" };
  return { ok: false, reason: "visit_in_progress" };
}

/** Registra o retorno do Almoço aberto da Jornada. Só preenche `returned_at` uma vez; o gatilho do banco impede qualquer outra mudança. */
export async function returnFromLunch(db: D1Database, companyId: string, promoterId: string, journeyId: string): Promise<ReturnResult> {
  if (!await isLunchEnabled(db, companyId)) return { ok: false, reason: "disabled" };
  const result = await db.prepare(`UPDATE journey_lunches SET returned_at=datetime('now')
    WHERE company_id=?1 AND journey_id=?2 AND promoter_id=?3 AND returned_at IS NULL`).bind(companyId, journeyId, promoterId).run();
  if (Number(result.meta.changes) !== 1) return { ok: false, reason: "no_open_lunch" };
  const lunch = await lunchOfJourney(db, companyId, journeyId);
  return lunch ? { ok: true, lunch } : { ok: false, reason: "no_open_lunch" };
}

export type LunchListScope = { regionId?: string; promoterId?: string; limit?: number };

/** Almoços para o painel (Admin da Empresa inteira; Supervisor só da própria Região), do mais recente ao mais antigo, com os comentários. */
export async function listLunches(db: D1Database, companyId: string, scope: LunchListScope = {}): Promise<LunchEntry[]> {
  const limit = Math.min(Math.max(Math.trunc(scope.limit ?? 100), 1), 200);
  const values: unknown[] = [companyId];
  let filter = "";
  if (scope.regionId) { values.push(scope.regionId); filter += ` AND j.region_id=?${values.length}`; }
  if (scope.promoterId) { values.push(scope.promoterId); filter += ` AND l.promoter_id=?${values.length}`; }
  values.push(limit);
  const rows = await db.prepare(`SELECT l.id,l.journey_id,j.local_date,l.promoter_id,u.username AS promoter_name,j.region_id,l.left_at,l.returned_at
    FROM journey_lunches l JOIN journeys j ON j.id=l.journey_id AND j.company_id=l.company_id
    JOIN users u ON u.id=l.promoter_id AND u.company_id=l.company_id
    WHERE l.company_id=?1${filter} ORDER BY l.left_at DESC,l.id LIMIT ?${values.length}`)
    .bind(...values).all<{ id: string; journey_id: string; local_date: string; promoter_id: string; promoter_name: string; region_id: string | null; left_at: string; returned_at: string | null }>();
  if (!rows.results.length) return [];
  const commentsByLunch = new Map<string, LunchComment[]>();
  const marks = rows.results.map((_, index) => `?${index + 2}`).join(",");
  const comments = await db.prepare(`SELECT id,lunch_id,author_name,support_master_id,comment,created_at FROM journey_lunch_comments
    WHERE company_id=?1 AND lunch_id IN (${marks}) ORDER BY created_at,id`)
    .bind(companyId, ...rows.results.map((row) => row.id))
    .all<{ id: string; lunch_id: string; author_name: string; support_master_id: string | null; comment: string; created_at: string }>();
  for (const row of comments.results) {
    const list = commentsByLunch.get(row.lunch_id) ?? [];
    list.push({ id: row.id, authorName: row.author_name, support: Boolean(row.support_master_id), comment: row.comment, createdAt: row.created_at });
    commentsByLunch.set(row.lunch_id, list);
  }
  return rows.results.map((row) => ({
    id: row.id, journeyId: row.journey_id, localDate: row.local_date, promoterId: row.promoter_id, promoterName: row.promoter_name,
    regionId: row.region_id, leftAt: row.left_at, returnedAt: row.returned_at, comments: commentsByLunch.get(row.id) ?? [],
  }));
}

export function validateLunchComment(value: unknown): { ok: true; comment: string } | { ok: false; error: string } {
  const comment = typeof value === "string" ? value.trim() : "";
  if (!comment) return { ok: false, error: "Escreva o comentário" };
  if (comment.length > LUNCH_COMMENT_MAX) return { ok: false, error: `O comentário aceita até ${LUNCH_COMMENT_MAX} caracteres` };
  return { ok: true, comment };
}

export type CommentAuthor = { id: string; name: string; supportMasterId?: string | null };

/** Comentário do Admin com trilha (quem e quando, relógio do servidor). Devolve null quando o Almoço não é desta Empresa. */
export async function addLunchComment(db: D1Database, companyId: string, lunchId: string, author: CommentAuthor, comment: string): Promise<LunchComment | null> {
  const id = crypto.randomUUID();
  const result = await db.prepare(`INSERT INTO journey_lunch_comments (id,company_id,lunch_id,author_id,author_name,support_master_id,comment)
    SELECT ?1,?2,l.id,?4,?5,?6,?7 FROM journey_lunches l WHERE l.id=?3 AND l.company_id=?2`)
    .bind(id, companyId, lunchId, author.id, author.name, author.supportMasterId ?? null, comment).run();
  if (Number(result.meta.changes) !== 1) return null;
  const row = await db.prepare("SELECT created_at FROM journey_lunch_comments WHERE id=?1 AND company_id=?2").bind(id, companyId).first<{ created_at: string }>();
  return { id, authorName: author.name, support: Boolean(author.supportMasterId), comment, createdAt: row?.created_at ?? "" };
}
