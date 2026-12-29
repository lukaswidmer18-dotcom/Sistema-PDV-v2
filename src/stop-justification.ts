/**
 * Justificativa de PDV não visitado, lado do servidor (migration 0052). A Empresa e o Promotor vêm sempre da sessão. Todo SQL é
 * parametrizado e filtrado por `company_id`. Nasce PENDING; decide uma vez (a tabela recusa mudar depois).
 */
import { checkDecisionNote, checkJustificationText, justificationWindow, type JustificationState } from "./stop-justification-rules";
import { isRealCalendarDate, localDateInTimeZone } from "./visit-domain";

export type Justification = {
  id: string; pdvId: string; routeDate: string; text: string; state: JustificationState;
  createdAt: string; decidedAt: string | null; decisionNote: string | null;
};
export type JustificationEntry = Justification & { promoterId: string; promoterName: string; regionId: string | null; pdvName: string; clifor: string; decidedByName: string | null };

type Row = { id: string; pdv_id: string; route_date: string; text: string; state: JustificationState; created_at: string; decided_at: string | null; decision_note: string | null };
const toJustification = (row: Row): Justification => ({
  id: row.id, pdvId: row.pdv_id, routeDate: row.route_date, text: row.text, state: row.state,
  createdAt: row.created_at, decidedAt: row.decided_at, decisionNote: row.decision_note,
});
const COLUMNS = "id,pdv_id,route_date,text,state,created_at,decided_at,decision_note";

export type CreateResult =
  | { ok: true; justification: Justification; duplicate: boolean }
  | { ok: false; status: 400 | 409 | 422; error: string; code: string };
const refuse = (status: 400 | 409 | 422, code: string, error: string): CreateResult => ({ ok: false, status, error, code });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * `clientId` é o UUID que o aparelho deu ao fato (a fila offline reenvia o mesmo): reenviar devolve a original, antes de qualquer outra conferência,
 * porque a resposta pode ter se perdido depois de o fato já estar gravado (e decidido, ou fora do prazo de hoje). `now` é o instante do fato:
 * o prazo de 2 dias vale pelo dia em que o Promotor justificou, não pelo da chegada.
 */
export async function createJustification(db: D1Database, actor: { id: string; company_id: string }, input: { pdvId: unknown; routeDate: unknown; text: unknown; clientId?: unknown }, now: Date = new Date()): Promise<CreateResult> {
  if (typeof input.pdvId !== "string" || !input.pdvId) return refuse(400, "invalid_pdv", "Informe o PDV");
  if (typeof input.routeDate !== "string" || !isRealCalendarDate(input.routeDate)) return refuse(400, "invalid_date", "Informe a data da Rota no formato AAAA-MM-DD");
  const checked = checkJustificationText(input.text);
  if (!checked.ok) return refuse(400, "invalid_text", checked.error);
  let clientId: string | null = null;
  if (input.clientId !== undefined && input.clientId !== null) {
    if (typeof input.clientId !== "string" || !UUID.test(input.clientId)) return refuse(400, "invalid_client_id", "Identificador do envio inválido");
    clientId = input.clientId.toLowerCase();
    const known = await db.prepare(`SELECT promoter_id,${COLUMNS} FROM stop_justifications WHERE id=?1 AND company_id=?2`).bind(clientId, actor.company_id).first<Row & { promoter_id: string }>();
    if (known) {
      if (known.promoter_id !== actor.id) return refuse(409, "already_justified", "Este identificador de envio já foi usado");
      return { ok: true, justification: toJustification(known), duplicate: true };
    }
  }

  const region = await db.prepare(`SELECT r.id,r.time_zone FROM users u JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id
    WHERE u.id=?1 AND u.company_id=?2 AND u.active=1`).bind(actor.id, actor.company_id).first<{ id: string; time_zone: string }>();
  if (!region) return refuse(409, "no_region", "Seu usuário precisa de uma Região ativa");
  const today = localDateInTimeZone(now, region.time_zone);
  if (!today) return refuse(409, "invalid_time_zone", "Fuso horário da Região inválido");
  const window = justificationWindow(today, input.routeDate);
  if (window === "future") return refuse(422, "future_date", "Não dá para justificar uma Rota que ainda não aconteceu");
  if (window === "expired") return refuse(422, "expired", "O prazo de 2 dias para justificar esta parada já passou");

  const onRoute = await db.prepare(`SELECT 1 AS found FROM routes r JOIN route_stops rs ON rs.route_id=r.id
    WHERE r.company_id=?1 AND r.promoter_id=?2 AND r.route_date=?3 AND r.deleted_at IS NULL AND rs.pdv_id=?4 AND rs.removed_at IS NULL LIMIT 1`)
    .bind(actor.company_id, actor.id, input.routeDate, input.pdvId).first();
  if (!onRoute) return refuse(422, "not_on_route", "Este PDV não está na sua Rota desse dia");

  const visited = await db.prepare(`SELECT 1 AS found FROM visits v WHERE v.company_id=?1 AND v.promoter_id=?2 AND v.pdv_id=?3 AND v.status='COMPLETED' AND v.annulled_at IS NULL
    AND COALESCE(v.local_date,substr(v.started_at,1,10))>=?4 LIMIT 1`).bind(actor.company_id, actor.id, input.pdvId, input.routeDate).first();
  if (visited) return refuse(409, "already_visited", "Este PDV já tem Visita concluída: não precisa de Justificativa");

  const id = clientId ?? crypto.randomUUID();
  const inserted = await db.prepare(`INSERT OR IGNORE INTO stop_justifications (id,company_id,promoter_id,pdv_id,route_date,region_id,text)
    VALUES (?1,?2,?3,?4,?5,?6,?7)`).bind(id, actor.company_id, actor.id, input.pdvId, input.routeDate, region.id, checked.text).run();
  if (!inserted.meta.changes) return refuse(409, "already_justified", "Este PDV já tem Justificativa para esse dia");
  const row = await db.prepare(`SELECT ${COLUMNS} FROM stop_justifications WHERE id=?1 AND company_id=?2`).bind(id, actor.company_id).first<Row>();
  return { ok: true, justification: toJustification(row as Row), duplicate: false };
}

/** As Justificativas do próprio Promotor dos últimos dias (a janela do app). */
export async function listOwnJustifications(db: D1Database, actor: { id: string; company_id: string }, sinceDate: string): Promise<Justification[]> {
  const rows = await db.prepare(`SELECT ${COLUMNS} FROM stop_justifications WHERE company_id=?1 AND promoter_id=?2 AND route_date>=?3 ORDER BY route_date DESC,created_at DESC LIMIT 200`)
    .bind(actor.company_id, actor.id, sinceDate).all<Row>();
  return rows.results.map(toJustification);
}

export async function listJustifications(db: D1Database, companyId: string, filter: { regionId?: string; state?: JustificationState; limit?: number }): Promise<JustificationEntry[]> {
  const rows = await db.prepare(`SELECT j.id,j.pdv_id,j.route_date,j.text,j.state,j.created_at,j.decided_at,j.decision_note,j.promoter_id,j.region_id,
      u.username AS promoter_name,p.name AS pdv_name,p.clifor,d.username AS decided_by_name
    FROM stop_justifications j JOIN users u ON u.id=j.promoter_id AND u.company_id=j.company_id
    JOIN pdvs p ON p.id=j.pdv_id AND p.company_id=j.company_id LEFT JOIN users d ON d.id=j.decided_by AND d.company_id=j.company_id
    WHERE j.company_id=?1 AND (?2 IS NULL OR j.region_id=?2) AND (?3 IS NULL OR j.state=?3)
    ORDER BY CASE j.state WHEN 'PENDING' THEN 0 ELSE 1 END,j.route_date DESC,j.created_at DESC LIMIT ?4`)
    .bind(companyId, filter.regionId ?? null, filter.state ?? null, filter.limit ?? 200)
    .all<Row & { promoter_id: string; region_id: string | null; promoter_name: string; pdv_name: string; clifor: string; decided_by_name: string | null }>();
  return rows.results.map((row) => ({
    ...toJustification(row), promoterId: row.promoter_id, promoterName: row.promoter_name, regionId: row.region_id,
    pdvName: row.pdv_name, clifor: row.clifor, decidedByName: row.decided_by_name,
  }));
}

export type DecideResult = { ok: true; justification: Justification } | { ok: false; status: 400 | 404 | 409; error: string };

export async function decideJustification(db: D1Database, actor: { id: string; company_id: string }, input: { id: string; decision: unknown; note: unknown; regionId?: string }): Promise<DecideResult> {
  if (input.decision !== "APPROVED" && input.decision !== "REJECTED") return { ok: false, status: 400, error: "Decisão precisa ser APPROVED ou REJECTED" };
  const note = checkDecisionNote(input.note);
  if (!note.ok) return { ok: false, status: 400, error: note.error };
  const current = await db.prepare(`SELECT state,region_id FROM stop_justifications WHERE id=?1 AND company_id=?2`).bind(input.id, actor.company_id).first<{ state: JustificationState; region_id: string | null }>();
  if (!current || (input.regionId !== undefined && current.region_id !== input.regionId)) return { ok: false, status: 404, error: "Justificativa não encontrada" };
  if (current.state !== "PENDING") return { ok: false, status: 409, error: "Esta Justificativa já foi decidida e não muda" };
  const updated = await db.prepare(`UPDATE stop_justifications SET state=?3,decided_by=?4,decided_at=datetime('now'),decision_note=?5
    WHERE id=?1 AND company_id=?2 AND state='PENDING'`).bind(input.id, actor.company_id, input.decision, actor.id, note.note).run();
  if (!updated.meta.changes) return { ok: false, status: 409, error: "Esta Justificativa já foi decidida e não muda" };
  const row = await db.prepare(`SELECT ${COLUMNS} FROM stop_justifications WHERE id=?1 AND company_id=?2`).bind(input.id, actor.company_id).first<Row>();
  return { ok: true, justification: toJustification(row as Row) };
}
