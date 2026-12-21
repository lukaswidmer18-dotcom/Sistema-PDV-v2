/**
 * Recusas do envio em lote da fila (migration 0047): a cópia do que o servidor recusou de forma definitiva, com o motivo.
 * Tudo é filtrado pela Empresa que vem da sessão. Reenviar o mesmo UUID devolve a recusa original; o Admin lista as da Empresa.
 */
import { refusalCopyOf, type BatchOutcome, type RefusalCopy } from "./queue-batch";

export const REFUSAL_PAGE_SIZE = 50;
/** Cópias completas por Promotor a cada 24 horas. Passada a cota a recusa continua guardada (o app só descarta com cópia), mas sem o conteúdo. */
export const REFUSAL_FULL_COPIES_PER_DAY = 100;

export type RefusalItem = {
  id: string; promoterId: string; promoterName: string | null; visitId: string; kind: string; code: string; reason: string; details: string[];
  record: unknown; formatVersion: number; rawAt: string; correctedAt: string | null; receivedAt: string;
};

type StoredRefusal = { id: string; code: string; reason: string; details_json: string | null };

const parseList = (value: string | null): string[] => {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === "string") : [];
  } catch { return []; }
};

/** Página pedida na URL: inteiro a partir de 1; ausente vale 1; qualquer outra coisa é inválida (`null`). */
export function parsePage(value: string | undefined): number | null {
  if (value === undefined) return 1;
  return /^[1-9][0-9]{0,5}$/.test(value) ? Number(value) : null;
}

/** As recusas que este Promotor já tem guardadas entre os UUIDs pedidos, no formato do resultado do lote. */
export async function findRefusals(db: D1Database, companyId: string, promoterId: string, ids: readonly string[]): Promise<Map<string, BatchOutcome>> {
  const found = new Map<string, BatchOutcome>();
  if (ids.length === 0) return found;
  const marks = ids.map((_, index) => `?${index + 3}`).join(",");
  const rows = await db.prepare(`SELECT id,code,reason,details_json FROM queue_refusals WHERE company_id=?1 AND promoter_id=?2 AND id IN (${marks})`)
    .bind(companyId, promoterId, ...ids).all<StoredRefusal>();
  for (const row of rows.results) {
    const details = parseList(row.details_json);
    found.set(row.id, { id: row.id, outcome: "refused", code: row.code, message: row.reason, ...(details.length ? { details } : {}) });
  }
  return found;
}

/**
 * Guarda a cópia de uma recusa. UUID já guardado para este Promotor não é sobrescrito: a primeira recusa é a que vale.
 * A cota e a escolha entre cópia completa e sem conteúdo são decididas no próprio INSERT, então valem também com envios simultâneos.
 */
export async function saveRefusal(db: D1Database, companyId: string, promoterId: string, { record, outcome }: RefusalCopy, minimal = false): Promise<void> {
  await db.prepare(`INSERT OR IGNORE INTO queue_refusals
      (id,company_id,promoter_id,visit_id,kind,code,reason,details_json,record_json,format_version,raw_at,corrected_at)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,
        CASE WHEN (SELECT COUNT(*) FROM queue_refusals WHERE company_id=?2 AND promoter_id=?3 AND received_at>datetime('now','-1 day'))<?9 AND ?15=0 THEN ?10 ELSE ?11 END,
        ?12,?13,?14)`)
    .bind(record.id, companyId, promoterId, record.visitId, record.kind, outcome.code ?? "invalid_record", outcome.message ?? "O servidor recusou este registro.",
      outcome.details?.length ? JSON.stringify(outcome.details) : null, REFUSAL_FULL_COPIES_PER_DAY,
      JSON.stringify(refusalCopyOf(record, true)), JSON.stringify(refusalCopyOf(record, false)), record.formatVersion, record.rawAt, record.correctedAt, minimal ? 1 : 0).run();
}

/** Recusas da Empresa, da mais recente para a mais antiga. */
export async function listRefusals(db: D1Database, companyId: string, page: number): Promise<{ items: RefusalItem[]; page: number; hasMore: boolean }> {
  const rows = await db.prepare(`SELECT r.id,r.promoter_id,u.username AS promoter_name,r.visit_id,r.kind,r.code,r.reason,r.details_json,r.record_json,r.format_version,r.raw_at,r.corrected_at,r.received_at
    FROM queue_refusals r LEFT JOIN users u ON u.id=r.promoter_id AND u.company_id=r.company_id
    WHERE r.company_id=?1 ORDER BY r.received_at DESC,r.id DESC LIMIT ${REFUSAL_PAGE_SIZE + 1} OFFSET ?2`)
    .bind(companyId, (page - 1) * REFUSAL_PAGE_SIZE).all<{
      id: string; promoter_id: string; promoter_name: string | null; visit_id: string; kind: string; code: string; reason: string; details_json: string | null;
      record_json: string; format_version: number; raw_at: string; corrected_at: string | null; received_at: string;
    }>();
  const items = rows.results.slice(0, REFUSAL_PAGE_SIZE).map((row): RefusalItem => {
    let record: unknown = null;
    try { record = JSON.parse(row.record_json); } catch { record = null; }
    return {
      id: row.id, promoterId: row.promoter_id, promoterName: row.promoter_name, visitId: row.visit_id, kind: row.kind, code: row.code, reason: row.reason,
      details: parseList(row.details_json), record, formatVersion: row.format_version, rawAt: row.raw_at, correctedAt: row.corrected_at, receivedAt: row.received_at,
    };
  });
  return { items, page, hasMore: rows.results.length > REFUSAL_PAGE_SIZE };
}
