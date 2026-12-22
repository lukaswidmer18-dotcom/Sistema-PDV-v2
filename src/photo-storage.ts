/**
 * Armazenamento das fotos da Visita.
 *
 * ATENÇÃO, SÓ PARA VOLUME DE PILOTO: enquanto o R2 não está habilitado na conta Cloudflare, os bytes de cada foto ficam em base64 numa
 * linha de `visit_photo_blobs`, na D1 da própria Empresa. Um banco D1 de 10 GB enche em poucos dias no volume de produção. O R2 precisa
 * ser habilitado antes do lançamento real; basta outra implementação de `PhotoStorage` (os metadados em `visit_photos` não mudam).
 * Por isso há um teto por Empresa (`PHOTO_COMPANY_CAP_BYTES`): ao atingi-lo o envio é recusado com mensagem explícita, nunca cortado.
 *
 * Escrita atômica: evento da Visita, metadados e bytes entram num único `db.batch()`. Os limites (máximo por item, teto da Empresa,
 * Visita ainda em andamento) são conferidos DENTRO do batch, para que envios simultâneos não passem do limite.
 *
 * A foto também pode entrar em duas etapas (ticket 02 da fila offline): `register` grava evento e metadados com a foto `WAITING`
 * (sem bytes, sem contar espaço) e `receive` grava os bytes depois e a passa a `RECEIVED`. O registro vale para encerrar a Visita; os bytes
 * podem chegar depois do encerramento, porque a foto foi registrada enquanto a Visita estava em andamento.
 */
import { VISIT_OPEN_FOR_RECORDS_SQL } from "./late-closure";
import { PHOTO_COMPANY_CAP_BYTES, PHOTO_WATERMARK_VERSION, sha256OfBytes, type PhotoKind, type PhotoStorageUsage } from "./photo-domain";

/** `WAITING`: registrada, esperando os bytes. `RECEIVED`: com os bytes. `REJECTED`: removida. `EXPIRED`: passou da retenção. */
export type PhotoState = "WAITING" | "RECEIVED" | "EXPIRED" | "REJECTED";

export interface StoredPhoto {
  id: string;
  visitId: string;
  kind: PhotoKind;
  checklistItemId: string | null;
  byteSize: number;
  sha256: string;
  /** Horário do servidor ao receber a foto. */
  capturedAt: string;
  /** Horário que o aparelho informou; só informativo. */
  capturedAtClient: string | null;
  createdAt: string;
  clientId: string | null;
  state: PhotoState;
}

export interface SavePhotoInput {
  companyId: string;
  visitId: string;
  kind: PhotoKind;
  checklistItemId: string | null;
  /** Máximo de fotos neste alvo (1 na fachada; o máximo do item no checklist). */
  maxForTarget: number;
  clientId: string;
  sha256: string;
  bytes: Uint8Array;
  capturedAtClient: string | null;
  /** Quando o fato aconteceu (instante do aparelho, corrigido) no registro pela fila; sem isto vale a chegada. */
  factAt?: Date;
}

/** O registro da foto sem os bytes: o hash e o tamanho dizem o que os bytes terão de ser. */
export type RegisterPhotoInput = Omit<SavePhotoInput, "bytes"> & { byteSize: number };

export interface ReceivePhotoInput {
  companyId: string;
  visitId: string;
  clientId: string;
  bytes: Uint8Array;
}

export type ReceivePhotoResult =
  | { status: "received"; photo: StoredPhoto }
  | { status: "replay"; photo: StoredPhoto }
  /** Não há foto registrada com este identificador nesta Visita, ou ela já foi removida. */
  | { status: "not_found" }
  /** Os bytes não são os que foram registrados: tamanho ou hash diferente. */
  | { status: "mismatch"; reason: "size" | "hash" }
  | { status: "rejected"; reason: "storage_full" };

export type SavePhotoResult =
  | { status: "saved"; photo: StoredPhoto }
  | { status: "replay"; photo: StoredPhoto }
  | { status: "client_conflict" }
  | { status: "duplicate_content"; photo: StoredPhoto }
  | { status: "rejected"; reason: "max_photos" | "storage_full" | "visit_closed" };

export type PhotoReadResult = { status: "ok"; photo: StoredPhoto; bytes: Uint8Array<ArrayBuffer> } | { status: "missing" } | { status: "corrupt" } | { status: "expired" };

/** Foto que passou dos 12 meses: o registro fica, os bytes não existem mais. */
export interface ExpiredPhoto { id: string; kind: PhotoKind; checklistItemId: string | null; capturedAt: string }

export interface PhotoCountFilter { kind?: PhotoKind; checklistItemId?: string }

export interface PhotoStorage {
  save(input: SavePhotoInput): Promise<SavePhotoResult>;
  /** Primeira etapa: evento e metadados, foto `WAITING`. Os resultados são os do `save`, menos `storage_full` (o teto vale quando os bytes chegam). */
  register(input: RegisterPhotoInput): Promise<SavePhotoResult>;
  /** Segunda etapa: confere os bytes contra o registro, grava e passa a foto a `RECEIVED`. Vale com a Visita já encerrada. */
  receive(input: ReceivePhotoInput): Promise<ReceivePhotoResult>;
  read(companyId: string, visitId: string, photoId: string): Promise<PhotoReadResult>;
  list(companyId: string, visitId: string): Promise<StoredPhoto[]>;
  /** Fotos da Visita já expiradas (12 meses), só o registro. */
  listExpired(companyId: string, visitId: string): Promise<ExpiredPhoto[]>;
  findByClientId(companyId: string, visitId: string, clientId: string): Promise<StoredPhoto | null>;
  count(companyId: string, visitId: string, filter?: PhotoCountFilter): Promise<number>;
  usage(companyId: string): Promise<PhotoStorageUsage>;
  /** Remove a foto de uma Visita em andamento. Devolve false se não existe, já foi removida ou a Visita já encerrou. */
  /** `removedAt`: o instante do fato quando a remoção vem da fila; sem ele, a chegada. */
  remove(companyId: string, visitId: string, photoId: string, removedAt?: Date): Promise<boolean>;
}

type PhotoRow = {
  id: string; visit_id: string; photo_type: PhotoKind; checklist_item_id: string | null; byte_size: number; sha256: string;
  captured_at: string; captured_at_client: string | null; created_at: string; client_id: string | null; upload_state: PhotoState;
};

const PHOTO_COLUMNS = "id,visit_id,photo_type,checklist_item_id,byte_size,sha256,captured_at,captured_at_client,created_at,client_id,upload_state";
const ACTIVE_STATES = "('WAITING','RECEIVED')";

function toStoredPhoto(row: PhotoRow): StoredPhoto {
  return {
    id: row.id, visitId: row.visit_id, kind: row.photo_type, checklistItemId: row.checklist_item_id, byteSize: Number(row.byte_size), sha256: row.sha256,
    capturedAt: row.captured_at, capturedAtClient: row.captured_at_client, createdAt: row.created_at, clientId: row.client_id, state: row.upload_state,
  };
}

/** Os bytes são os do registro? Tamanho primeiro (barato), depois o hash. `null` quando conferem. */
export async function bytesMismatch(photo: Pick<StoredPhoto, "byteSize" | "sha256">, bytes: Uint8Array): Promise<"size" | "hash" | null> {
  if (bytes.length !== photo.byteSize) return "size";
  return (await sha256OfBytes(bytes)) === photo.sha256 ? null : "hash";
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** Foto expirada: o registro existe, os bytes não. A leitura devolve "expirada" em vez de "não encontrada". */
export async function isExpired(db: D1Database, companyId: string, visitId: string, photoId: string): Promise<boolean> {
  const row = await db.prepare("SELECT 1 AS found FROM visit_photos WHERE id=?1 AND company_id=?2 AND visit_id=?3 AND upload_state='EXPIRED'").bind(photoId, companyId, visitId).first();
  return Boolean(row);
}

function errorText(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

export class D1PhotoStorage implements PhotoStorage {
  constructor(private readonly db: D1Database, private readonly options: { capBytes?: number } = {}) {}

  private get capBytes(): number {
    return this.options.capBytes ?? PHOTO_COMPANY_CAP_BYTES;
  }

  async findByClientId(companyId: string, visitId: string, clientId: string): Promise<StoredPhoto | null> {
    const row = await this.db.prepare(`SELECT ${PHOTO_COLUMNS} FROM visit_photos WHERE company_id=?1 AND visit_id=?2 AND client_id=?3`)
      .bind(companyId, visitId, clientId).first<PhotoRow>();
    return row ? toStoredPhoto(row) : null;
  }

  async findActiveByHash(companyId: string, visitId: string, sha256: string): Promise<StoredPhoto | null> {
    const row = await this.db.prepare(`SELECT ${PHOTO_COLUMNS} FROM visit_photos WHERE company_id=?1 AND visit_id=?2 AND sha256=?3 AND upload_state IN ${ACTIVE_STATES}`)
      .bind(companyId, visitId, sha256).first<PhotoRow>();
    return row ? toStoredPhoto(row) : null;
  }

  async list(companyId: string, visitId: string): Promise<StoredPhoto[]> {
    const rows = await this.db.prepare(`SELECT ${PHOTO_COLUMNS} FROM visit_photos WHERE company_id=?1 AND visit_id=?2 AND upload_state IN ${ACTIVE_STATES} ORDER BY created_at,rowid`)
      .bind(companyId, visitId).all<PhotoRow>();
    return rows.results.map(toStoredPhoto);
  }

  async listExpired(companyId: string, visitId: string): Promise<ExpiredPhoto[]> {
    const rows = await this.db.prepare("SELECT id,photo_type,checklist_item_id,captured_at FROM visit_photos WHERE company_id=?1 AND visit_id=?2 AND upload_state='EXPIRED' ORDER BY captured_at,rowid")
      .bind(companyId, visitId).all<{ id: string; photo_type: PhotoKind; checklist_item_id: string | null; captured_at: string }>();
    return rows.results.map((row) => ({ id: row.id, kind: row.photo_type, checklistItemId: row.checklist_item_id, capturedAt: row.captured_at }));
  }

  async count(companyId: string, visitId: string, filter: PhotoCountFilter = {}): Promise<number> {
    const row = await this.db.prepare(`SELECT COUNT(*) AS n FROM visit_photos WHERE company_id=?1 AND visit_id=?2 AND upload_state IN ${ACTIVE_STATES}
      AND (?3 IS NULL OR photo_type=?3) AND (?4 IS NULL OR checklist_item_id=?4)`)
      .bind(companyId, visitId, filter.kind ?? null, filter.checklistItemId ?? null).first<{ n: number }>();
    return Number(row?.n ?? 0);
  }

  async usage(companyId: string): Promise<PhotoStorageUsage> {
    const row = await this.db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(byte_size),0) AS bytes FROM visit_photos WHERE company_id=?1 AND upload_state='RECEIVED'")
      .bind(companyId).first<{ n: number; bytes: number }>();
    return { usedBytes: Number(row?.bytes ?? 0), photoCount: Number(row?.n ?? 0), capBytes: this.capBytes };
  }

  async save(input: SavePhotoInput): Promise<SavePhotoResult> {
    const replay = await this.replayOrConflict(input);
    if (replay) return replay;
    const sameContent = await this.findActiveByHash(input.companyId, input.visitId, input.sha256);
    if (sameContent) return { status: "duplicate_content", photo: sameContent };

    const photoId = crypto.randomUUID();
    const eventId = crypto.randomUUID();
    const capturedAt = new Date().toISOString();
    const metadataDigest = await sha256OfBytes(new TextEncoder().encode([input.visitId, input.kind, input.checklistItemId ?? "", input.clientId, input.sha256, input.bytes.length, capturedAt].join("|")));
    const payload = JSON.stringify({ photoId, kind: input.kind, checklistItemId: input.checklistItemId, clientId: input.clientId, sha256: input.sha256, byteSize: input.bytes.length });
    const { companyId, visitId } = input;
    try {
      await this.db.batch([
        this.db.prepare(`INSERT INTO visit_events (id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json)
          SELECT ?1,?2,?3,COALESCE((SELECT MAX(sequence_number)+1 FROM visit_events WHERE company_id=?2 AND visit_id=?3),1),'photo_recorded',?4,1,?5
          WHERE EXISTS (SELECT 1 FROM visits WHERE id=?3 AND company_id=?2 AND status='IN_PROGRESS')`)
          .bind(eventId, companyId, visitId, capturedAt, payload),
        this.db.prepare(`INSERT INTO visit_photos (id,company_id,visit_id,event_id,photo_type,checklist_item_id,object_key,mime_type,byte_size,sha256,upload_state,captured_at,
            watermark_version,metadata_signature,client_id,captured_at_client)
          SELECT ?1,?2,?3,?4,?5,?6,?7,'image/jpeg',?8,?9,'RECEIVED',?10,?11,?12,?13,?14
          WHERE (SELECT COUNT(*) FROM visit_photos WHERE company_id=?2 AND visit_id=?3 AND photo_type=?5 AND checklist_item_id IS ?6 AND upload_state IN ${ACTIVE_STATES}) < ?15
            AND (SELECT COALESCE(SUM(byte_size),0) FROM visit_photos WHERE company_id=?2 AND upload_state='RECEIVED') + ?8 <= ?16`)
          .bind(photoId, companyId, visitId, eventId, input.kind, input.checklistItemId, `d1:visit-photo:${photoId}`, input.bytes.length, input.sha256, capturedAt,
            PHOTO_WATERMARK_VERSION, `unsigned-v1:${metadataDigest}`, input.clientId, input.capturedAtClient, input.maxForTarget, this.capBytes),
        // A chave estrangeira faz esta inserção falhar (e desfazer o batch inteiro) quando o limite acima recusou a linha dos metadados.
        this.db.prepare("INSERT INTO visit_photo_blobs (photo_id,company_id,byte_size,data_base64) VALUES (?1,?2,?3,?4)")
          .bind(photoId, companyId, input.bytes.length, encodeBase64(input.bytes)),
      ]);
    } catch (error) {
      return this.classifyFailure(error, input);
    }
    const saved = await this.db.prepare(`SELECT ${PHOTO_COLUMNS} FROM visit_photos WHERE id=?1 AND company_id=?2`).bind(photoId, companyId).first<PhotoRow>();
    if (!saved) throw new Error("A foto foi gravada mas não pôde ser relida");
    return { status: "saved", photo: toStoredPhoto(saved) };
  }

  async register(input: RegisterPhotoInput): Promise<SavePhotoResult> {
    const replay = await this.replayOrConflict(input);
    if (replay) return replay;
    const sameContent = await this.findActiveByHash(input.companyId, input.visitId, input.sha256);
    if (sameContent) return { status: "duplicate_content", photo: sameContent };

    const photoId = crypto.randomUUID();
    const eventId = crypto.randomUUID();
    const capturedAt = (input.factAt ?? new Date()).toISOString();
    const metadataDigest = await sha256OfBytes(new TextEncoder().encode([input.visitId, input.kind, input.checklistItemId ?? "", input.clientId, input.sha256, input.byteSize, capturedAt].join("|")));
    const payload = JSON.stringify({ photoId, kind: input.kind, checklistItemId: input.checklistItemId, clientId: input.clientId, sha256: input.sha256, byteSize: input.byteSize });
    const { companyId, visitId } = input;
    // As mesmas regras valem no evento e na foto: se o limite do item ou o estado da Visita recusa, nenhum dos dois entra e o batch não deixa evento solto.
    const guard = `EXISTS (SELECT 1 FROM visits WHERE id=?3 AND company_id=?2 AND ${VISIT_OPEN_FOR_RECORDS_SQL})
      AND (SELECT COUNT(*) FROM visit_photos WHERE company_id=?2 AND visit_id=?3 AND photo_type=?6 AND checklist_item_id IS ?7 AND upload_state IN ${ACTIVE_STATES}) < ?8`;
    try {
      await this.db.batch([
        this.db.prepare(`INSERT INTO visit_events (id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json)
          SELECT ?1,?2,?3,COALESCE((SELECT MAX(sequence_number)+1 FROM visit_events WHERE company_id=?2 AND visit_id=?3),1),'photo_recorded',?4,1,?5 WHERE ${guard}`)
          .bind(eventId, companyId, visitId, capturedAt, payload, input.kind, input.checklistItemId, input.maxForTarget),
        this.db.prepare(`INSERT INTO visit_photos (id,company_id,visit_id,event_id,photo_type,checklist_item_id,object_key,mime_type,byte_size,sha256,upload_state,captured_at,
            watermark_version,metadata_signature,client_id,captured_at_client)
          SELECT ?9,?2,?3,?1,?6,?7,NULL,'image/jpeg',?10,?11,'WAITING',?4,?12,?13,?14,?15 WHERE ${guard}`)
          .bind(eventId, companyId, visitId, capturedAt, payload, input.kind, input.checklistItemId, input.maxForTarget, photoId, input.byteSize, input.sha256,
            PHOTO_WATERMARK_VERSION, `unsigned-v1:${metadataDigest}`, input.clientId, input.capturedAtClient),
      ]);
    } catch (error) {
      return this.classifyRegisterFailure(error, input);
    }
    const saved = await this.db.prepare(`SELECT ${PHOTO_COLUMNS} FROM visit_photos WHERE id=?1 AND company_id=?2`).bind(photoId, companyId).first<PhotoRow>();
    if (!saved) return this.classifyRegisterRejection(input);
    return { status: "saved", photo: toStoredPhoto(saved) };
  }

  private async classifyRegisterFailure(error: unknown, input: RegisterPhotoInput): Promise<SavePhotoResult> {
    const text = errorText(error);
    if (/UNIQUE constraint failed/i.test(text)) {
      const replay = await this.replayOrConflict(input);
      if (replay) return replay;
      const sameContent = await this.findActiveByHash(input.companyId, input.visitId, input.sha256);
      if (sameContent) return { status: "duplicate_content", photo: sameContent };
    }
    if (/FOREIGN KEY constraint failed|Photo event and checklist item must match visit/i.test(text)) return this.classifyRegisterRejection(input);
    throw error;
  }

  private async classifyRegisterRejection(input: RegisterPhotoInput): Promise<SavePhotoResult> {
    // Duas chamadas do mesmo registro ao mesmo tempo: a que perde não insere nada (o item já está cheio, com a foto da outra) e é repetição, não excesso.
    const replay = await this.replayOrConflict(input);
    if (replay) return replay;
    const sameContent = await this.findActiveByHash(input.companyId, input.visitId, input.sha256);
    if (sameContent) return { status: "duplicate_content", photo: sameContent };
    const visit = await this.db.prepare(`SELECT ${VISIT_OPEN_FOR_RECORDS_SQL} AS open FROM visits WHERE id=?1 AND company_id=?2`).bind(input.visitId, input.companyId).first<{ open: number }>();
    if (!visit || !visit.open) return { status: "rejected", reason: "visit_closed" };
    const onTarget = await this.count(input.companyId, input.visitId, { kind: input.kind, ...(input.checklistItemId ? { checklistItemId: input.checklistItemId } : {}) });
    if (onTarget >= input.maxForTarget) return { status: "rejected", reason: "max_photos" };
    throw new Error("O registro da foto não foi gravado e o motivo não pôde ser identificado");
  }

  async receive(input: ReceivePhotoInput): Promise<ReceivePhotoResult> {
    const { companyId, visitId, clientId, bytes } = input;
    const photo = await this.findByClientId(companyId, visitId, clientId);
    if (!photo || (photo.state !== "WAITING" && photo.state !== "RECEIVED")) return { status: "not_found" };
    const mismatch = await bytesMismatch(photo, bytes);
    if (mismatch) return { status: "mismatch", reason: mismatch };
    if (photo.state === "RECEIVED") return { status: "replay", photo };

    const objectKey = `d1:visit-photo:${photo.id}`;
    let changes = 0;
    try {
      // A foto sai de `WAITING` e os bytes entram juntos; o teto da Empresa é conferido dentro do batch. Sem a linha atualizada, a segunda instrução não insere nada.
      const results = await this.db.batch([
        this.db.prepare(`UPDATE visit_photos SET upload_state='RECEIVED',object_key=?4 WHERE id=?1 AND company_id=?2 AND visit_id=?3 AND upload_state='WAITING'
          AND (SELECT COALESCE(SUM(byte_size),0) FROM visit_photos WHERE company_id=?2 AND upload_state='RECEIVED') + byte_size <= ?5`)
          .bind(photo.id, companyId, visitId, objectKey, this.capBytes),
        this.db.prepare(`INSERT INTO visit_photo_blobs (photo_id,company_id,byte_size,data_base64)
          SELECT id,company_id,byte_size,?4 FROM visit_photos WHERE id=?1 AND company_id=?2 AND visit_id=?3 AND upload_state='RECEIVED' AND object_key=?5`)
          .bind(photo.id, companyId, visitId, encodeBase64(bytes), objectKey),
      ]);
      changes = Number(results[0]?.meta?.changes ?? 0);
    } catch (error) {
      // Dois envios dos mesmos bytes ao mesmo tempo: o segundo bate na chave dos bytes que o primeiro gravou.
      if (!/UNIQUE constraint failed/i.test(errorText(error))) throw error;
    }
    return changes === 1 ? this.afterReceive(companyId, visitId, clientId, "received") : this.afterReceive(companyId, visitId, clientId, "lost");
  }

  /** Relê a foto depois da escrita: `received` quando este envio gravou; `lost` quando não gravou e é preciso ver por quê (outro envio, remoção ou teto). */
  private async afterReceive(companyId: string, visitId: string, clientId: string, outcome: "received" | "lost"): Promise<ReceivePhotoResult> {
    const current = await this.findByClientId(companyId, visitId, clientId);
    if (!current) return { status: "not_found" };
    if (outcome === "received") return { status: "received", photo: current };
    if (current.state === "RECEIVED") return { status: "replay", photo: current };
    return current.state === "WAITING" ? { status: "rejected", reason: "storage_full" } : { status: "not_found" };
  }

  private async replayOrConflict(input: Pick<SavePhotoInput, "companyId" | "visitId" | "clientId" | "sha256">): Promise<SavePhotoResult | null> {
    const existing = await this.findByClientId(input.companyId, input.visitId, input.clientId);
    if (!existing) return null;
    return existing.sha256 === input.sha256 ? { status: "replay", photo: existing } : { status: "client_conflict" };
  }

  private async classifyFailure(error: unknown, input: SavePhotoInput): Promise<SavePhotoResult> {
    const text = errorText(error);
    if (/UNIQUE constraint failed/i.test(text)) {
      const replay = await this.replayOrConflict(input);
      if (replay) return replay;
      const sameContent = await this.findActiveByHash(input.companyId, input.visitId, input.sha256);
      if (sameContent) return { status: "duplicate_content", photo: sameContent };
    }
    if (/FOREIGN KEY constraint failed|Photo event and checklist item must match visit/i.test(text)) {
      const visit = await this.db.prepare("SELECT status FROM visits WHERE id=?1 AND company_id=?2").bind(input.visitId, input.companyId).first<{ status: string }>();
      if (!visit || visit.status !== "IN_PROGRESS") return { status: "rejected", reason: "visit_closed" };
      const [onTarget, usage] = await Promise.all([
        this.count(input.companyId, input.visitId, { kind: input.kind, ...(input.checklistItemId ? { checklistItemId: input.checklistItemId } : {}) }),
        this.usage(input.companyId),
      ]);
      if (onTarget >= input.maxForTarget) return { status: "rejected", reason: "max_photos" };
      if (usage.usedBytes + input.bytes.length > this.capBytes) return { status: "rejected", reason: "storage_full" };
    }
    throw error;
  }

  async read(companyId: string, visitId: string, photoId: string): Promise<PhotoReadResult> {
    const row = await this.db.prepare(`SELECT p.id AS id,p.visit_id AS visit_id,p.photo_type AS photo_type,p.checklist_item_id AS checklist_item_id,p.byte_size AS byte_size,p.sha256 AS sha256,
        p.captured_at AS captured_at,p.captured_at_client AS captured_at_client,p.created_at AS created_at,p.client_id AS client_id,p.upload_state AS upload_state,b.data_base64 AS data_base64
      FROM visit_photos p JOIN visit_photo_blobs b ON b.photo_id=p.id AND b.company_id=p.company_id
      WHERE p.id=?1 AND p.company_id=?2 AND p.visit_id=?3 AND p.upload_state='RECEIVED'`)
      .bind(photoId, companyId, visitId).first<PhotoRow & { data_base64: string }>();
    if (!row) return (await isExpired(this.db, companyId, visitId, photoId)) ? { status: "expired" } : { status: "missing" };
    const bytes = decodeBase64(row.data_base64);
    if (bytes.length !== Number(row.byte_size) || await sha256OfBytes(bytes) !== row.sha256) return { status: "corrupt" };
    return { status: "ok", photo: toStoredPhoto(row), bytes };
  }

  async remove(companyId: string, visitId: string, photoId: string, at?: Date): Promise<boolean> {
    const removedAt = (at ?? new Date()).toISOString();
    const results = await this.db.batch([
      this.db.prepare(`INSERT INTO visit_events (id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json)
        SELECT ?1,?2,?3,COALESCE((SELECT MAX(sequence_number)+1 FROM visit_events WHERE company_id=?2 AND visit_id=?3),1),'record_removed',?4,1,
          json_object('photoId',p.id,'kind',p.photo_type,'checklistItemId',p.checklist_item_id,'sha256',p.sha256,'byteSize',p.byte_size)
        FROM visit_photos p WHERE p.id=?5 AND p.company_id=?2 AND p.visit_id=?3 AND p.upload_state IN ${ACTIVE_STATES}
          AND EXISTS (SELECT 1 FROM visits WHERE id=?3 AND company_id=?2 AND ${VISIT_OPEN_FOR_RECORDS_SQL})`)
        .bind(crypto.randomUUID(), companyId, visitId, removedAt, photoId),
      this.db.prepare(`UPDATE visit_photos SET upload_state='REJECTED',removed_at=?4 WHERE id=?1 AND company_id=?2 AND visit_id=?3 AND upload_state IN ${ACTIVE_STATES}
        AND EXISTS (SELECT 1 FROM visits WHERE id=?3 AND company_id=?2 AND ${VISIT_OPEN_FOR_RECORDS_SQL})`)
        .bind(photoId, companyId, visitId, removedAt),
      this.db.prepare("DELETE FROM visit_photo_blobs WHERE photo_id=?1 AND company_id=?2 AND EXISTS (SELECT 1 FROM visit_photos WHERE id=?1 AND company_id=?2 AND upload_state='REJECTED')")
        .bind(photoId, companyId),
    ]);
    return Number(results[1]?.meta?.changes ?? 0) === 1;
  }
}
