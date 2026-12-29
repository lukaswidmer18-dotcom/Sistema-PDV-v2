/**
 * Rotinas agendadas de uma Empresa (Cron Trigger). Cada função recebe o D1 da Empresa, o id da Empresa e o relógio, trabalha em lote
 * limitado, é idempotente (uma segunda execução seguida não muda nada) e devolve só contadores, nunca dado pessoal.
 *
 *  - Encerramento pelo sistema da Visita e da Jornada esquecidas, às 03:00 locais do dia seguinte (tickets 08, 09 e 11).
 *  - Retenção de 12 meses: coordenadas (gps-access), anexo PDF da Degustação decidida (ticket 14) e bytes das fotos da Visita (ADR 0009).
 *  - Retenção de 90 dias das cópias de recusas da fila do Promotor (`queue_refusals`).
 *
 * O encerramento nunca inventa horário: o fim registrado é o instante do último registro do Promotor, nunca as 03:00 (ticket 11, item 2),
 * e nenhuma coordenada é lida nem editada. As rotinas nunca mexem em instantes já gravados.
 */
import { purgeExpiredLocationData } from "./gps-access";
import { purgeExportLog } from "./export-log";
import { purgeDegustationPdf } from "./degustation-storage";
import { RETENTION_MONTHS, forgottenAfter, monthsBefore, normalizeDbTimestamp, toDbTimestamp, utcDate } from "./scheduled-time";
import { localDateInTimeZone } from "./visit-domain";
import { ADMIN_CLOSED_FLAG_REASON, ADMIN_FORCE_CLOSE_SOURCE, FORGOTTEN_VISIT_REASON, SYSTEM_CLOSED_FLAG_REASON } from "./late-closure";

export { FORGOTTEN_VISIT_REASON, SYSTEM_CLOSED_FLAG_REASON };

export const SCHEDULED_LIMITS = {
  /** Quantas Jornadas ou Visitas esquecidas são encerradas por execução. */
  closeBatch: 100,
  /** Quantas linhas abertas são lidas para achar as vencidas (as mais antigas vêm primeiro). */
  closeScan: 500,
  /** Anexos PDF descartados por execução (cada um apaga partes de até 1 MB). */
  pdfBatch: 20,
  /** Fotos expiradas por execução (cada uma apaga até ~1,9 MB de base64). */
  photoBatch: 25,
  /** Cópias de recusas da fila apagadas por execução (texto curto, então o lote é grande). */
  refusalBatch: 500,
} as const;
/** A cópia de uma recusa serve para investigar logo, não para guardar: some depois disso (sempre menos que os 12 meses das coordenadas). */
export const REFUSAL_RETENTION_DAYS = 90;
export type ScheduledLimits = { [Key in keyof typeof SCHEDULED_LIMITS]: number };

export const FORGOTTEN_JOURNEY_REASON = "esquecida";

export type CloseCounters = { closed: number; /** Vencidas que ficaram para a próxima execução (lote cheio). */ remaining: number; /** Não encerradas por motivo seguro (ver cada função). */ skipped: number };
export type PurgeCounters = { purged: number; failed: number; more: boolean };

const changesOf = (result: unknown): number => Number((result as { meta?: { changes?: number } } | undefined)?.meta?.changes ?? 0);
const LAST_RECORD = (column: string) => `strftime('%Y-%m-%d %H:%M:%S', ${column})`;

type LastRecordRow = { id: string; last_at: string | null };

/** Último registro de cada Visita da lista (início, eventos e fotos), em "YYYY-MM-DD HH:MM:SS". */
async function lastVisitRecords(db: D1Database, companyId: string, visitIds: readonly string[]): Promise<Map<string, string>> {
  const rows = await db.prepare(`SELECT id,MAX(t) AS last_at FROM (
      SELECT v.id AS id,${LAST_RECORD("v.started_at")} AS t FROM visits v WHERE v.company_id=?1 AND v.id IN (SELECT value FROM json_each(?2))
      UNION ALL SELECT e.visit_id,${LAST_RECORD("e.happened_at")} FROM visit_events e WHERE e.company_id=?1 AND e.visit_id IN (SELECT value FROM json_each(?2))
      UNION ALL SELECT p.visit_id,${LAST_RECORD("p.captured_at")} FROM visit_photos p WHERE p.company_id=?1 AND p.visit_id IN (SELECT value FROM json_each(?2))
    ) GROUP BY id`).bind(companyId, JSON.stringify(visitIds)).all<LastRecordRow>();
  return new Map(rows.results.filter((row) => row.last_at).map((row) => [row.id, row.last_at as string]));
}

/**
 * Último registro de cada Jornada da lista: início e fim das Visitas dela, eventos e fotos. Jornada sem nada fica fora do mapa.
 * O instante em que o Admin encerrou uma Visita à força (ticket 13) não é registro do Promotor: nem o fim da Visita nem o evento contam.
 */
async function lastJourneyRecords(db: D1Database, companyId: string, journeyIds: readonly string[]): Promise<Map<string, string>> {
  const rows = await db.prepare(`SELECT id,MAX(t) AS last_at FROM (
      SELECT v.journey_id AS id,${LAST_RECORD("v.started_at")} AS t FROM visits v WHERE v.company_id=?1 AND v.journey_id IN (SELECT value FROM json_each(?2))
      UNION ALL SELECT v.journey_id,${LAST_RECORD("v.completed_at")} FROM visits v WHERE v.company_id=?1 AND v.journey_id IN (SELECT value FROM json_each(?2))
        AND NOT (v.completed_raw_at IS NULL AND EXISTS (SELECT 1 FROM visit_review_flags f
          WHERE f.visit_id=v.id AND f.company_id=v.company_id AND f.reason='${ADMIN_CLOSED_FLAG_REASON}'))
      UNION ALL SELECT v.journey_id,${LAST_RECORD("e.happened_at")} FROM visit_events e JOIN visits v ON v.id=e.visit_id AND v.company_id=e.company_id
        WHERE e.company_id=?1 AND v.journey_id IN (SELECT value FROM json_each(?2)) AND json_extract(e.payload_json,'$.source') IS NOT '${ADMIN_FORCE_CLOSE_SOURCE}'
      UNION ALL SELECT v.journey_id,${LAST_RECORD("p.captured_at")} FROM visit_photos p JOIN visits v ON v.id=p.visit_id AND v.company_id=p.company_id
        WHERE p.company_id=?1 AND v.journey_id IN (SELECT value FROM json_each(?2))
    ) GROUP BY id`).bind(companyId, JSON.stringify(journeyIds)).all<LastRecordRow>();
  return new Map(rows.results.filter((row) => row.last_at).map((row) => [row.id, row.last_at as string]));
}

/** Fim registrado: o último registro (nunca antes do início), limitado ao corte das 03:00 e ao relógio. Nunca é o corte por si só. */
export function systemEndInstant(startedAt: string, lastRecord: string | null | undefined, closing: Date, now: Date): string {
  const start = normalizeDbTimestamp(startedAt) ?? startedAt;
  const ceiling = toDbTimestamp(new Date(Math.min(closing.getTime(), now.getTime())));
  const candidate = lastRecord && lastRecord > start ? lastRecord : start;
  return candidate > ceiling && ceiling >= start ? ceiling : candidate;
}

type OpenVisitRow = { id: string; started_at: string; local_date: string | null; zone: string | null };

/**
 * Encerra como incompleta ("Esquecida") a Visita em andamento cujo dia local já passou das 03:00 do dia seguinte, e a põe na revisão do Admin
 * (motivo `closed_by_system`, só Admin). Fim = último registro da Visita. Sem leitura de localização. Visita sem fuso conhecido é pulada.
 */
export async function closeForgottenVisits(db: D1Database, companyId: string, now: Date, limits: ScheduledLimits = SCHEDULED_LIMITS): Promise<CloseCounters> {
  const open = (await db.prepare(`SELECT v.id,v.started_at,v.local_date,COALESCE(v.time_zone,j.time_zone,rg.time_zone) AS zone
      FROM visits v
      LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
      LEFT JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
      LEFT JOIN regions rg ON rg.id=u.region_id AND rg.company_id=v.company_id
      WHERE v.company_id=?1 AND v.status='IN_PROGRESS' AND COALESCE(v.local_date,substr(v.started_at,1,10))<=?2
      ORDER BY v.started_at,v.id LIMIT ?3`).bind(companyId, utcDate(now), limits.closeScan).all<OpenVisitRow>()).results;
  let skipped = 0;
  const due: Array<{ row: OpenVisitRow; closing: Date; localDate: string }> = [];
  for (const row of open) {
    const localDate = row.local_date ?? (row.zone ? localDateInTimeZone(row.started_at, row.zone) : null);
    const closing = localDate && row.zone ? forgottenAfter(localDate, row.zone) : null;
    if (!localDate || !closing) { skipped += 1; continue; }
    if (closing.getTime() <= now.getTime()) due.push({ row, closing, localDate });
  }
  const batch = due.slice(0, limits.closeBatch);
  if (!batch.length) return { closed: 0, remaining: 0, skipped };
  const last = await lastVisitRecords(db, companyId, batch.map(({ row }) => row.id));
  const statements = batch.flatMap(({ row, closing, localDate }) => {
    const endedAt = systemEndInstant(row.started_at, last.get(row.id), closing, now);
    return [
      db.prepare(`UPDATE visits SET status='INCOMPLETE',completed_at=?1,incomplete_reason=?2,local_date=COALESCE(local_date,?3)
        WHERE id=?4 AND company_id=?5 AND status='IN_PROGRESS'`).bind(endedAt, FORGOTTEN_VISIT_REASON, localDate, row.id, companyId),
      db.prepare(`INSERT OR IGNORE INTO visit_review_flags (id,company_id,visit_id,reason,audience)
        SELECT ?1,?2,?3,?4,'ADMIN' WHERE EXISTS (SELECT 1 FROM visits WHERE id=?3 AND company_id=?2 AND status='INCOMPLETE' AND incomplete_reason=?5)`)
        .bind(crypto.randomUUID(), companyId, row.id, SYSTEM_CLOSED_FLAG_REASON, FORGOTTEN_VISIT_REASON),
    ];
  });
  const results = await db.batch(statements);
  const closed = results.reduce((sum, result, index) => sum + (index % 2 === 0 ? changesOf(result) : 0), 0);
  return { closed, remaining: due.length - batch.length, skipped };
}

type OpenJourneyRow = { id: string; local_date: string; time_zone: string; started_at: string; has_open_visit: number };

/**
 * Encerra pelo sistema a Jornada aberta cujo dia local já passou das 03:00 do dia seguinte (`ended_by_system=1`, motivo "esquecida").
 * O fim é o último registro do Promotor naquela Jornada (nunca as 03:00; sem nenhum registro, igual ao início), sem leitura de localização
 * e sem editar o início. Jornada com Visita ainda em andamento do mesmo Promotor NÃO é encerrada (a regra "encerrar a Jornada exige Visita
 * encerrada" vale; a Visita esquecida é encerrada antes, em `closeForgottenVisits`) e fica para a execução seguinte.
 */
export async function closeForgottenJourneys(db: D1Database, companyId: string, now: Date, limits: ScheduledLimits = SCHEDULED_LIMITS): Promise<CloseCounters> {
  const open = (await db.prepare(`SELECT j.id,j.local_date,j.time_zone,j.started_at,
        EXISTS (SELECT 1 FROM visits v WHERE v.company_id=j.company_id AND v.promoter_id=j.promoter_id AND v.status='IN_PROGRESS') AS has_open_visit
      FROM journeys j WHERE j.company_id=?1 AND j.ended_at IS NULL AND j.local_date<=?2
      ORDER BY j.local_date,j.id LIMIT ?3`).bind(companyId, utcDate(now), limits.closeScan).all<OpenJourneyRow>()).results;
  let skipped = 0;
  const due: Array<{ row: OpenJourneyRow; closing: Date }> = [];
  for (const row of open) {
    const closing = forgottenAfter(row.local_date, row.time_zone);
    if (!closing) { skipped += 1; continue; }
    if (closing.getTime() > now.getTime()) continue;
    if (row.has_open_visit) { skipped += 1; continue; }
    due.push({ row, closing });
  }
  const batch = due.slice(0, limits.closeBatch);
  if (!batch.length) return { closed: 0, remaining: 0, skipped };
  const last = await lastJourneyRecords(db, companyId, batch.map(({ row }) => row.id));
  const statements = batch.flatMap(({ row, closing }) => {
    const endedAt = systemEndInstant(row.started_at, last.get(row.id), closing, now);
    return [
      db.prepare(`UPDATE journeys SET ended_at=?1,ended_by_system=1,end_reason=?2
        WHERE id=?3 AND company_id=?4 AND ended_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM visits v WHERE v.company_id=?4 AND v.promoter_id=journeys.promoter_id AND v.status='IN_PROGRESS')`)
        .bind(endedAt, FORGOTTEN_JOURNEY_REASON, row.id, companyId),
      db.prepare(`DELETE FROM live_locations WHERE journey_id=?1 AND company_id=?2
        AND EXISTS (SELECT 1 FROM journeys WHERE id=?1 AND company_id=?2 AND ended_at IS NOT NULL)`).bind(row.id, companyId),
    ];
  });
  const results = await db.batch(statements);
  const closed = results.reduce((sum, result, index) => sum + (index % 2 === 0 ? changesOf(result) : 0), 0);
  return { closed, remaining: due.length - batch.length, skipped };
}

/** Retenção de 12 meses das coordenadas, do registro de acesso e do registro de exportações (reaproveita `purgeExpiredLocationData`, lote limitado por tabela). */
export async function purgeLocations(db: D1Database, companyId: string, batch?: number) {
  const result = await purgeExpiredLocationData(db, companyId, batch);
  return { ...result, exportLog: await purgeExportLog(db, companyId, batch) };
}

/** Descarta o anexo PDF das Degustações já decididas cuja data do evento passou de 12 meses. Pendente nunca entra (consulta e função recusam). */
export async function purgeDegustationPdfs(db: D1Database, companyId: string, now: Date, limits: ScheduledLimits = SCHEDULED_LIMITS): Promise<PurgeCounters> {
  const cutoff = utcDate(monthsBefore(now, RETENTION_MONTHS));
  const rows = (await db.prepare(`SELECT id FROM degustation_requests
      WHERE company_id=?1 AND status<>'PENDING' AND pdf_purged_at IS NULL AND event_date<?2
      ORDER BY event_date,id LIMIT ?3`).bind(companyId, cutoff, limits.pdfBatch + 1).all<{ id: string }>()).results;
  let purged = 0;
  let failed = 0;
  for (const { id } of rows.slice(0, limits.pdfBatch)) {
    try { if (await purgeDegustationPdf(db, companyId, id)) purged += 1; } catch { failed += 1; }
  }
  return { purged, failed, more: rows.length > limits.pdfBatch };
}

/**
 * Expira as fotos da Visita recebidas há mais de 12 meses: `upload_state` vira EXPIRED e os bytes saem de `visit_photo_blobs`.
 * O registro (hash, tamanho, tipo, instante) fica; o gatilho do banco só deixa apagar os bytes de foto já EXPIRED. Libera o teto da Empresa.
 */
export async function expireVisitPhotos(db: D1Database, companyId: string, now: Date, limits: ScheduledLimits = SCHEDULED_LIMITS): Promise<PurgeCounters> {
  const cutoff = monthsBefore(now, RETENTION_MONTHS).toISOString();
  const rows = (await db.prepare(`SELECT id FROM visit_photos WHERE company_id=?1 AND upload_state='RECEIVED' AND captured_at<?2
      ORDER BY captured_at,id LIMIT ?3`).bind(companyId, cutoff, limits.photoBatch + 1).all<{ id: string }>()).results;
  const ids = rows.slice(0, limits.photoBatch).map((row) => row.id);
  if (!ids.length) return { purged: 0, failed: 0, more: false };
  const list = JSON.stringify(ids);
  const [expired] = await db.batch([
    db.prepare("UPDATE visit_photos SET upload_state='EXPIRED' WHERE company_id=?1 AND upload_state='RECEIVED' AND id IN (SELECT value FROM json_each(?2))").bind(companyId, list),
    db.prepare(`DELETE FROM visit_photo_blobs WHERE company_id=?1 AND photo_id IN (SELECT value FROM json_each(?2))
      AND EXISTS (SELECT 1 FROM visit_photos p WHERE p.id=visit_photo_blobs.photo_id AND p.company_id=?1 AND p.upload_state='EXPIRED')`).bind(companyId, list),
  ]);
  return { purged: changesOf(expired), failed: 0, more: rows.length > limits.photoBatch };
}

/** Apaga as cópias de recusas da fila (`queue_refusals`) recebidas há mais de `REFUSAL_RETENTION_DAYS`. */
export async function purgeQueueRefusals(db: D1Database, companyId: string, now: Date, limits: ScheduledLimits = SCHEDULED_LIMITS): Promise<PurgeCounters> {
  const cutoff = toDbTimestamp(new Date(now.getTime() - REFUSAL_RETENTION_DAYS * 86_400_000));
  const result = await db.prepare(`DELETE FROM queue_refusals WHERE rowid IN
      (SELECT rowid FROM queue_refusals WHERE company_id=?1 AND received_at<?2 ORDER BY received_at LIMIT ?3)`).bind(companyId, cutoff, limits.refusalBatch).run();
  const purged = changesOf(result);
  return { purged, failed: 0, more: purged >= limits.refusalBatch };
}
