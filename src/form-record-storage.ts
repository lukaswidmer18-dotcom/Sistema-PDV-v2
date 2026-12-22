import type { FormKind } from "./form-fields-model";
import { VISIT_OPEN_FOR_RECORDS_SQL, visitAcceptsRecord } from "./late-closure";

const RECORD_TABLES: Record<FormKind, string> = { validity: "visit_validities", stockout: "visit_stockouts", price: "visit_price_checks" };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_SEQUENCE_ATTEMPTS = 3;

/** undefined: o app não enviou identificador; null: enviou algo que não é um UUID. */
export function parseClientId(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  return typeof value === "string" && UUID_PATTERN.test(value) ? value.toLowerCase() : null;
}

export type FormRecordInsertFailure = "product_already_recorded" | "concurrent_submit" | "duplicate_client_id" | "unknown";

/** Distingue as três colisões UNIQUE possíveis ao salvar um registro, que antes saíam todas como "Produto já registrado". */
export function classifyFormRecordInsertError(cause: unknown): FormRecordInsertFailure {
  const message = String(cause);
  if (!message.includes("UNIQUE constraint failed")) return "unknown";
  if (/visit_events\.(visit_id|sequence_number)/.test(message)) return "concurrent_submit";
  if (/(visit_stockouts|visit_price_checks|visit_validities)\.visit_id,\s*\w+\.product_id/.test(message)) return "product_already_recorded";
  if (/(visit_stockouts|visit_price_checks|visit_validities|visit_events)\.id\b/.test(message)) return "duplicate_client_id";
  return "unknown";
}

/** O número de sequência do evento é calculado no próprio INSERT; se dois envios chegarem juntos, o perdedor recalcula e tenta de novo. */
export async function batchWithSequenceRetry(db: D1Database, build: () => D1PreparedStatement[]): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await db.batch(build());
      return;
    } catch (cause) {
      if (attempt >= MAX_SEQUENCE_ATTEMPTS || classifyFormRecordInsertError(cause) !== "concurrent_submit") throw cause;
    }
  }
}

export async function findFormRecordById(db: D1Database, companyId: string, visitId: string, kind: FormKind, recordId: string): Promise<{ id: string; eventId: string } | null> {
  const row = await db.prepare(`SELECT id,event_id FROM ${RECORD_TABLES[kind]} WHERE id=?1 AND company_id=?2 AND visit_id=?3`)
    .bind(recordId, companyId, visitId).first<{ id: string; event_id: string }>();
  return row ? { id: row.id, eventId: row.event_id } : null;
}

/** O registro foi criado e depois removido nesta Visita (rastro `record_removed`): reenviar a criação não pode recriá-lo nem virar recusa. */
export async function wasFormRecordRemoved(db: D1Database, companyId: string, visitId: string, recordId: string): Promise<boolean> {
  const row = await db.prepare(`SELECT 1 AS found FROM visit_events
      WHERE company_id=?1 AND visit_id=?2 AND event_type='record_removed' AND json_extract(payload_json,'$.recordId')=?3 LIMIT 1`)
    .bind(companyId, visitId, recordId).first();
  return row !== null;
}

export type RemoveFormRecordResult =
  | { status: "removed"; kind: FormKind; eventId: string }
  | { status: "already_removed"; eventId: string }
  | { status: "visit_not_found" }
  | { status: "record_not_found" };

/** A remoção que este UUID da fila já fez (o UUID é o id do evento `record_removed`), só se a Visita for do Promotor. */
async function findRemovalById(db: D1Database, input: { companyId: string; promoterId: string; visitId: string; removalId: string }): Promise<string | null> {
  const row = await db.prepare(`SELECT e.id FROM visit_events e JOIN visits v ON v.id=e.visit_id AND v.company_id=e.company_id
      WHERE e.id=?1 AND e.company_id=?2 AND e.visit_id=?3 AND v.promoter_id=?4 AND e.event_type='record_removed'`)
    .bind(input.removalId, input.companyId, input.visitId, input.promoterId).first<{ id: string }>();
  return row?.id ?? null;
}

/**
 * Remove um registro de formulário da Visita em andamento do próprio Promotor e deixa o rastro `record_removed` no
 * registro de eventos. O evento original fica (o log é só de acréscimo); somem a linha do registro e as respostas extras.
 * Com `removalId` (UUID do registro da fila) o evento leva esse id, e repetir a mesma remoção, mesmo depois da Visita fechar, devolve `already_removed`.
 */
export async function removeFormRecord(db: D1Database, input: { companyId: string; promoterId: string; visitId: string; recordId: string; removalId?: string; fact?: { at: Date; rawAt: Date; receivedAt: Date } }): Promise<RemoveFormRecordResult> {
  if (input.removalId) {
    const done = await findRemovalById(db, { ...input, removalId: input.removalId });
    if (done) return { status: "already_removed", eventId: done };
  }
  const visit = await db.prepare(`SELECT id,status FROM visits WHERE id=?1 AND company_id=?2 AND promoter_id=?3 AND ${VISIT_OPEN_FOR_RECORDS_SQL}`)
    .bind(input.visitId, input.companyId, input.promoterId).first<{ id: string; status: string }>();
  // Visita encerrada pelo sistema: a remoção feita antes do corte ainda vale (o Promotor a fez sem sinal); depois do corte, não.
  if (!visit || !(await visitAcceptsRecord(db, input.companyId, visit.id, visit.status, input.fact?.at ?? new Date()))) return { status: "visit_not_found" };
  for (const kind of Object.keys(RECORD_TABLES) as FormKind[]) {
    const found = await db.prepare(`SELECT id,event_id,product_id FROM ${RECORD_TABLES[kind]} WHERE id=?1 AND company_id=?2 AND visit_id=?3`)
      .bind(input.recordId, input.companyId, input.visitId).first<{ id: string; event_id: string; product_id: string }>();
    if (!found) continue;
    const removalEventId = input.removalId ?? crypto.randomUUID();
    const payload = JSON.stringify({ recordId: found.id, eventId: found.event_id, kind, productId: found.product_id });
    try {
      await batchWithSequenceRetry(db, () => [
        db.prepare("DELETE FROM visit_form_extra_answers WHERE company_id=?1 AND visit_id=?2 AND event_id=?3").bind(input.companyId, input.visitId, found.event_id),
        db.prepare(`DELETE FROM ${RECORD_TABLES[kind]} WHERE id=?1 AND company_id=?2 AND visit_id=?3`).bind(found.id, input.companyId, input.visitId),
        db.prepare(`INSERT INTO visit_events (id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json)
          VALUES (?1,?2,?3,COALESCE((SELECT MAX(sequence_number)+1 FROM visit_events WHERE company_id=?2 AND visit_id=?3),1),'record_removed',?4,1,?5)`)
          .bind(removalEventId, input.companyId, input.visitId, (input.fact?.at ?? new Date()).toISOString(), payload),
      ]);
    } catch (cause) {
      // A mesma remoção chegando duas vezes ao mesmo tempo: a outra já gravou o evento com este id.
      if (input.removalId && classifyFormRecordInsertError(cause) === "duplicate_client_id") return { status: "already_removed", eventId: removalEventId };
      throw cause;
    }
    return { status: "removed", kind, eventId: removalEventId };
  }
  return { status: "record_not_found" };
}
