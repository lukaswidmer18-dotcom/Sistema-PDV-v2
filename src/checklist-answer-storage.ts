/**
 * Gravação e leitura das respostas de itens do Checklist (ticket 02 de checklist-tipos-de-item).
 * A resposta nasce junto de um evento `checklist_answered`; o identificador do cliente é o id desse evento, então o
 * reenvio do mesmo envio devolve o resultado original mesmo que a resposta já tenha sido refeita depois.
 * Refazer troca a resposta: a anterior sai com um `record_removed` e as duas ficam na trilha de eventos.
 */
import { batchWithSequenceRetry } from "./form-record-storage";
import type { FactInstant } from "./fact-time";
import { VISIT_OPEN_FOR_RECORDS_SQL, visitAcceptsRecord } from "./late-closure";
import { markSequenceSafely } from "./visit-review-marks";
import { normalizeSubmittedAnswer, parseStoredAnswer, submittedAnswerErrors, type StoredChecklistItem } from "./checklist-answer-domain";

export type RecordAnswerResult =
  | { status: "recorded"; answerId: string; eventId: string; replaced: boolean }
  | { status: "duplicate"; eventId: string }
  | { status: "visit_closed" }
  | { status: "item_not_found" }
  | { status: "invalid"; errors: string[] }
  | { status: "concurrent" };

export type RecordAnswerInput = { companyId: string; promoterId: string; visitId: string; itemId: string; answer: unknown; clientId: string; fact?: FactInstant };

const ITEM_COLUMNS = "id,label,answer_type,required,min_photos,max_photos,choices_json,photo_required";
const MAX_ATTEMPTS = 2;

type ExistingAnswer = { id: string; event_id: string };

async function findDuplicate(db: D1Database, input: RecordAnswerInput): Promise<string | null> {
  const row = await db.prepare("SELECT id FROM visit_events WHERE id=?1 AND company_id=?2 AND visit_id=?3 AND event_type='checklist_answered'")
    .bind(input.clientId, input.companyId, input.visitId).first<{ id: string }>();
  return row?.id ?? null;
}

async function attempt(db: D1Database, input: RecordAnswerInput): Promise<RecordAnswerResult> {
  const visit = await db.prepare("SELECT id,checklist_version_id,status FROM visits WHERE id=?1 AND company_id=?2 AND promoter_id=?3")
    .bind(input.visitId, input.companyId, input.promoterId).first<{ id: string; checklist_version_id: string | null; status: string }>();
  if (!visit) return { status: "visit_closed" };
  // Reenvio do mesmo envio (rede lenta, sessão renovada): devolve o resultado original, mesmo com a Visita já encerrada.
  const duplicate = await findDuplicate(db, input);
  if (duplicate) return { status: "duplicate", eventId: duplicate };
  // Visita que o sistema encerrou às 03:00 ainda aceita a resposta dada antes do corte (o Promotor estava sem sinal).
  if (!(await visitAcceptsRecord(db, input.companyId, input.visitId, visit.status, (input.fact?.at ?? new Date())))) return { status: "visit_closed" };
  if (!visit.checklist_version_id) return { status: "item_not_found" };

  // Só vale item ativo da versão fixada nesta Visita (e desta Empresa).
  const item = await db.prepare(`SELECT ${ITEM_COLUMNS} FROM checklist_items WHERE id=?1 AND company_id=?2 AND checklist_version_id=?3 AND active=1`)
    .bind(input.itemId, input.companyId, visit.checklist_version_id).first<StoredChecklistItem>();
  if (!item) return { status: "item_not_found" };
  const answer = normalizeSubmittedAnswer(item, input.answer);
  const errors = submittedAnswerErrors(item, answer);
  if (errors.length) return { status: "invalid", errors };

  const existing = await db.prepare("SELECT id,event_id FROM visit_checklist_answers WHERE company_id=?1 AND visit_id=?2 AND checklist_item_id=?3")
    .bind(input.companyId, input.visitId, item.id).first<ExistingAnswer>();
  const answerId = crypto.randomUUID();
  const answerJson = JSON.stringify(answer);
  const now = (input.fact?.at ?? new Date()).toISOString();
  const rawAt = input.fact?.rawAt.toISOString() ?? null;
  const receivedAt = input.fact?.receivedAt.toISOString() ?? null;
  const nextSequence = "COALESCE((SELECT MAX(sequence_number)+1 FROM visit_events WHERE company_id=?2 AND visit_id=?3),1)";
  try {
    await batchWithSequenceRetry(db, () => [
      ...(existing ? [
        db.prepare("DELETE FROM visit_checklist_answers WHERE id=?1 AND company_id=?2 AND visit_id=?3").bind(existing.id, input.companyId, input.visitId),
        db.prepare(`INSERT INTO visit_events (id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json)
          VALUES (?1,?2,?3,${nextSequence},'record_removed',?4,1,?5)`)
          .bind(crypto.randomUUID(), input.companyId, input.visitId, now, JSON.stringify({ recordId: existing.id, eventId: existing.event_id, kind: "checklist", checklistItemId: item.id })),
      ] : []),
      // Só entra com a Visita ainda aberta para registros; se ela encerrou agora há pouco, a resposta (que exige o evento) falha junto e o lote desfaz tudo.
      db.prepare(`INSERT INTO visit_events (id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json,raw_at,received_at)
        SELECT ?1,?2,?3,${nextSequence},'checklist_answered',?4,1,?5,?6,?7
        WHERE EXISTS (SELECT 1 FROM visits WHERE id=?3 AND company_id=?2 AND ${VISIT_OPEN_FOR_RECORDS_SQL})`)
        .bind(input.clientId, input.companyId, input.visitId, now, JSON.stringify({ checklistItemId: item.id, checklistVersionId: visit.checklist_version_id, answer }), rawAt, receivedAt),
      db.prepare("INSERT INTO visit_checklist_answers (id,company_id,visit_id,event_id,checklist_version_id,checklist_item_id,answer_json) VALUES (?1,?2,?3,?4,?5,?6,?7)")
        .bind(answerId, input.companyId, input.visitId, input.clientId, visit.checklist_version_id, item.id, answerJson),
    ]);
  } catch (cause) {
    const message = String(cause);
    // Dois envios do mesmo item ao mesmo tempo: o perdedor tenta de novo, agora como "refazer".
    if (message.includes("UNIQUE constraint failed") && /visit_checklist_answers\.(visit_id|checklist_item_id)/.test(message)) return { status: "concurrent" };
    if (message.includes("UNIQUE constraint failed") && /visit_events\.id/.test(message)) {
      const again = await findDuplicate(db, input);
      if (again) return { status: "duplicate", eventId: again };
    }
    throw cause;
  }
  if (visit.status === "INCOMPLETE") await markSequenceSafely(db, input.companyId, input.visitId);
  return { status: "recorded", answerId, eventId: input.clientId, replaced: Boolean(existing) };
}

export async function recordChecklistAnswer(db: D1Database, input: RecordAnswerInput): Promise<RecordAnswerResult> {
  for (let tries = 1; ; tries += 1) {
    const result = await attempt(db, input);
    if (result.status !== "concurrent" || tries >= MAX_ATTEMPTS) return result;
  }
}

export type VisitChecklistAnswer = { itemId: string; answer: unknown; answeredAt: string };

/** Respostas ativas da Visita, uma por item. */
export async function loadVisitChecklistAnswers(db: D1Database, companyId: string, visitId: string): Promise<VisitChecklistAnswer[]> {
  const rows = await db.prepare(`SELECT a.checklist_item_id,a.answer_json,e.happened_at FROM visit_checklist_answers a
    JOIN visit_events e ON e.id=a.event_id AND e.company_id=a.company_id
    WHERE a.company_id=?1 AND a.visit_id=?2 ORDER BY e.sequence_number`).bind(companyId, visitId)
    .all<{ checklist_item_id: string; answer_json: string; happened_at: string }>();
  return rows.results.map((row) => ({ itemId: row.checklist_item_id, answer: parseStoredAnswer(row.answer_json), answeredAt: row.happened_at }));
}
