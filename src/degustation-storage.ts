import { joinPdfChunks, sha256Hex, splitPdfIntoChunks, type DegustationInput, type DegustationStatus } from "./degustation-domain";

export interface NewDegustationRequest {
  id: string;
  companyId: string;
  receiptHash: string;
  submissionId: string;
  input: DegustationInput;
  pdf: { filename: string; bytes: Uint8Array };
}

export interface DegustationUsage { pendingCount: number; storedBytes: number; recentCount: number }

export interface DegustationListRow {
  id: string; supervisor: string; event_date: string; starts_at: string; ends_at: string; city: string; address: string; store_name: string; clifor: string;
  product_event: string; seller: string; promoter: string; justification: string; pdf_filename: string; pdf_size: number; pdf_purged_at: string | null; status: DegustationStatus;
  decision_note: string | null; decided_at: string | null; created_at: string; reviewer_name: string | null;
}

export type PdfReadResult = { status: "purged" } | { status: "ok"; filename: string; bytes: Uint8Array<ArrayBuffer> } | { status: "missing" } | { status: "corrupt" };

/** Soma só anexos ainda guardados: depois do descarte o espaço volta a contar como livre. */
export async function degustationUsage(db: D1Database, companyId: string): Promise<DegustationUsage> {
  const row = await db.prepare(`SELECT COUNT(CASE WHEN status='PENDING' THEN 1 END) AS pending,
      COALESCE(SUM(CASE WHEN pdf_purged_at IS NULL THEN pdf_size END),0) AS stored,
      COUNT(CASE WHEN created_at >= datetime('now','-1 hour') THEN 1 END) AS recent
    FROM degustation_requests WHERE company_id=?1`).bind(companyId).first<{ pending: number; stored: number; recent: number }>();
  return { pendingCount: Number(row?.pending ?? 0), storedBytes: Number(row?.stored ?? 0), recentCount: Number(row?.recent ?? 0) };
}

/** Grava o pedido e todas as partes do PDF numa única transação: ou entra tudo, ou nada. */
export async function insertDegustationRequest(db: D1Database, record: NewDegustationRequest): Promise<void> {
  const { id, companyId, receiptHash, submissionId, input: v, pdf } = record;
  const chunks = splitPdfIntoChunks(pdf.bytes);
  const sha256 = await sha256Hex(pdf.bytes);
  await db.batch([
    db.prepare(`INSERT INTO degustation_requests
      (id,company_id,receipt_hash,supervisor,event_date,starts_at,ends_at,city,address,store_name,clifor,product_event,seller,promoter,justification,pdf_filename,pdf_size,pdf_chunks,pdf_sha256,submission_id)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20)`)
      .bind(id, companyId, receiptHash, v.supervisor, v.eventDate, v.startsAt, v.endsAt, v.city, v.address, v.storeName, v.clifor, v.productEvent, v.seller, v.promoter, v.justification, pdf.filename, pdf.bytes.length, chunks.length, sha256, submissionId),
    ...chunks.map((data, index) => db.prepare("INSERT INTO degustation_pdf_chunks(request_id,chunk_index,data_base64) VALUES (?1,?2,?3)").bind(id, index, data)),
  ]);
}

/** Há pedido deste formulário? Serve para o reenvio (resposta perdida) devolver o mesmo código sem duplicar. */
export async function findDegustationBySubmission(db: D1Database, companyId: string, submissionId: string): Promise<boolean> {
  const row = await db.prepare("SELECT 1 AS found FROM degustation_requests WHERE company_id=?1 AND submission_id=?2").bind(companyId, submissionId).first();
  return Boolean(row);
}

export async function findDegustationByReceipt(db: D1Database, companyId: string, receiptHash: string) {
  return db.prepare(`SELECT event_date,starts_at,ends_at,city,store_name,product_event,status,decision_note,decided_at,created_at
    FROM degustation_requests WHERE company_id=?1 AND receipt_hash=?2`).bind(companyId, receiptHash).first();
}

function likePattern(text: string) { return `%${text.replace(/[\\%_]/g, (character) => `\\${character}`)}%`; }

export async function listDegustationRequests(db: D1Database, options: { companyId: string; status: DegustationStatus; page: number; query: string }) {
  const search = options.query ? likePattern(options.query) : null;
  const rows = await db.prepare(`SELECT d.id,d.supervisor,d.event_date,d.starts_at,d.ends_at,d.city,d.address,d.store_name,d.clifor,d.product_event,d.seller,d.promoter,d.justification,
      d.pdf_filename,d.pdf_size,d.pdf_purged_at,d.status,d.decision_note,d.decided_at,d.created_at,
      CASE WHEN d.decided_support_session_id IS NOT NULL THEN 'Suporte Primor' ELSE u.username END AS reviewer_name
    FROM degustation_requests d LEFT JOIN users u ON u.id=d.decided_by AND u.company_id=d.company_id
    WHERE d.company_id=?1 AND d.status=?2
      AND (?3 IS NULL OR d.store_name LIKE ?3 ESCAPE '\\' OR d.seller LIKE ?3 ESCAPE '\\' OR d.promoter LIKE ?3 ESCAPE '\\' OR d.clifor LIKE ?3 ESCAPE '\\' OR d.product_event LIKE ?3 ESCAPE '\\' OR d.city LIKE ?3 ESCAPE '\\')
    ORDER BY CASE WHEN d.status='PENDING' THEN d.event_date END ASC, d.created_at DESC, d.id ASC LIMIT 21 OFFSET ?4`)
    .bind(options.companyId, options.status, search, (options.page - 1) * 20).all<DegustationListRow>();
  return { items: rows.results.slice(0, 20), hasMore: rows.results.length > 20 };
}

export async function readDegustationPdf(db: D1Database, companyId: string, id: string): Promise<PdfReadResult> {
  const meta = await db.prepare("SELECT pdf_filename,pdf_size,pdf_chunks,pdf_sha256,pdf_purged_at FROM degustation_requests WHERE id=?1 AND company_id=?2")
    .bind(id, companyId).first<{ pdf_filename: string; pdf_size: number; pdf_chunks: number; pdf_sha256: string; pdf_purged_at: string | null }>();
  if (!meta) return { status: "missing" };
  if (meta.pdf_purged_at) return { status: "purged" };
  const chunks = await db.prepare("SELECT data_base64 FROM degustation_pdf_chunks WHERE request_id=?1 ORDER BY chunk_index").bind(id).all<{ data_base64: string }>();
  if (chunks.results.length !== meta.pdf_chunks) return { status: "corrupt" };
  const bytes = joinPdfChunks(chunks.results.map((chunk) => chunk.data_base64));
  if (bytes.length !== meta.pdf_size || await sha256Hex(bytes) !== meta.pdf_sha256) return { status: "corrupt" };
  return { status: "ok", filename: meta.pdf_filename, bytes };
}

/** O pedido existe nesta Empresa? Separa "não encontrado" (404) de "já analisado" (409) sem revelar pedido de outra Empresa. */
export async function degustationRequestExists(db: D1Database, companyId: string, id: string): Promise<boolean> {
  return Boolean(await db.prepare("SELECT 1 AS found FROM degustation_requests WHERE id=?1 AND company_id=?2").bind(id, companyId).first());
}

/** Só decide pedido pendente. Devolve false se já foi decidido, não existe ou é de outra Empresa. */
export async function decideDegustation(db: D1Database, input: { id: string; companyId: string; actorId: string; supportSessionId: string | null; status: "APPROVED" | "REJECTED"; note: string }): Promise<boolean> {
  const result = await db.prepare(`UPDATE degustation_requests SET status=?1,decision_note=?2,decided_by=?3,decided_support_session_id=?4,decided_at=datetime('now')
    WHERE id=?5 AND company_id=?6 AND status='PENDING'`).bind(input.status, input.note, input.actorId, input.supportSessionId, input.id, input.companyId).run();
  return Number(result.meta.changes ?? 0) === 1;
}

/**
 * Apaga as partes do PDF de um pedido já decidido (o registro e a decisão ficam). Numa transação:
 * marca o descarte e só então remove as partes. Devolve false se o pedido não existe, é de outra Empresa,
 * ainda está pendente ou já teve o anexo descartado.
 */
export async function purgeDegustationPdf(db: D1Database, companyId: string, id: string): Promise<boolean> {
  const [marked] = await db.batch([
    db.prepare("UPDATE degustation_requests SET pdf_purged_at=datetime('now') WHERE id=?1 AND company_id=?2 AND status<>'PENDING' AND pdf_purged_at IS NULL").bind(id, companyId),
    db.prepare("DELETE FROM degustation_pdf_chunks WHERE request_id=?1 AND EXISTS (SELECT 1 FROM degustation_requests WHERE id=?1 AND company_id=?2 AND pdf_purged_at IS NOT NULL)").bind(id, companyId),
  ]);
  return Number(marked.meta.changes ?? 0) === 1;
}
