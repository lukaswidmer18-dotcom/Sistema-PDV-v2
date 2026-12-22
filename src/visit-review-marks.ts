/**
 * Marcas de revisão que o instante do fato cria na Visita (spec fila-offline, tarefa 06). Nunca recusam o registro: só põem a Visita na lista de
 * revisão do Admin. O peso de cada uma é da spec `revisao-e-antifraude`.
 *
 * - `before_facade`: algum registro vigente tem instante anterior ao da foto da fachada (o Promotor registrou antes de fotografar a fachada).
 *   Foto de Checklist antes da fachada também conta; a fachada em si não.
 * - `duplicate_visit`: chegou o encerramento de uma segunda Visita completa do mesmo Promotor, PDV e dia. O encerramento é recusado (com cópia
 *   guardada pelo lote) e a primeira Visita ganha esta marca para o Admin ver que houve a tentativa.
 */
export const BEFORE_FACADE_REASON = "before_facade";
export const DUPLICATE_VISIT_REASON = "duplicate_visit";

/** Eventos dos registros que ainda valem na Visita (os removidos saem), para comparar com o instante da fachada. */
const LIVE_RECORD_EVENTS = `
  SELECT event_id FROM visit_validities WHERE company_id=?2 AND visit_id=?3
  UNION ALL SELECT event_id FROM visit_stockouts WHERE company_id=?2 AND visit_id=?3
  UNION ALL SELECT event_id FROM visit_price_checks WHERE company_id=?2 AND visit_id=?3
  UNION ALL SELECT event_id FROM visit_checklist_answers WHERE company_id=?2 AND visit_id=?3
  UNION ALL SELECT event_id FROM visit_photos WHERE company_id=?2 AND visit_id=?3 AND photo_type='checklist' AND upload_state IN ('WAITING','RECEIVED')`;

/** Marca a Visita quando algum registro vigente é anterior à foto da fachada. Repetir não duplica a marca. */
export async function flagRecordsBeforeFacade(db: D1Database, companyId: string, visitId: string): Promise<void> {
  await db.prepare(`INSERT OR IGNORE INTO visit_review_flags (id,company_id,visit_id,reason,audience)
    SELECT ?1,?2,?3,'${BEFORE_FACADE_REASON}','BOTH'
    WHERE EXISTS (
      SELECT 1 FROM visit_photos f
      WHERE f.company_id=?2 AND f.visit_id=?3 AND f.photo_type='facade' AND f.upload_state IN ('WAITING','RECEIVED')
        AND EXISTS (SELECT 1 FROM visit_events e WHERE e.company_id=?2 AND e.visit_id=?3 AND e.id<>f.event_id AND julianday(e.happened_at)<julianday(f.captured_at)
          AND e.id IN (${LIVE_RECORD_EVENTS})))`).bind(crypto.randomUUID(), companyId, visitId).run();
}

/**
 * Marca a Visita sem desfazer o que já valeu: uma falha aqui só fica no log. Usada no encerramento do Promotor e também a cada registro aceito
 * numa Visita ainda encerrada pelo sistema, que não passa mais por um encerramento do Promotor.
 */
export async function markSequenceSafely(db: D1Database, companyId: string, visitId: string): Promise<void> {
  try { await flagRecordsBeforeFacade(db, companyId, visitId); }
  catch (error) { console.error("Falha ao marcar registro anterior à fachada", error instanceof Error ? error.message : "erro desconhecido"); }
}

export type DuplicateVisit = { id: string; completed_at: string | null };

/** A Visita completa e não anulada do mesmo Promotor, PDV e dia que já existe (a que fica), ou `null`. */
export function findDuplicateCompletedVisit(db: D1Database, input: { companyId: string; promoterId: string; pdvId: string; localDate: string; visitId: string }): Promise<DuplicateVisit | null> {
  return db.prepare(`SELECT id,completed_at FROM visits WHERE company_id=?1 AND promoter_id=?2 AND pdv_id=?3 AND local_date=?4
      AND status='COMPLETED' AND annulled_at IS NULL AND id<>?5 ORDER BY completed_at,id LIMIT 1`)
    .bind(input.companyId, input.promoterId, input.pdvId, input.localDate, input.visitId).first<DuplicateVisit>();
}

/** Deixa na Visita que ficou a marca de que uma segunda Visita completa foi recusada. Repetir não duplica a marca. */
export async function flagDuplicateVisit(db: D1Database, companyId: string, keptVisitId: string): Promise<void> {
  await db.prepare(`INSERT OR IGNORE INTO visit_review_flags (id,company_id,visit_id,reason,audience)
    SELECT ?1,?2,?3,'${DUPLICATE_VISIT_REASON}','ADMIN' WHERE EXISTS (SELECT 1 FROM visits WHERE id=?3 AND company_id=?2)`)
    .bind(crypto.randomUUID(), companyId, keptVisitId).run();
}
