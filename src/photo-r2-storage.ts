/**
 * Armazenamento das fotos da Visita no R2 privado (ADR 0009, revisada).
 *
 * Os metadados (tipo, hash, tamanho, instante, Visita) continuam na D1 da Empresa, em `visit_photos`; só os bytes vão para o bucket.
 * A coluna `object_key` diz onde cada foto está: `d1:visit-photo:<id>` é foto antiga com bytes em `visit_photo_blobs` (ainda lida
 * pela implementação da D1 até a migração), e qualquer outra chave é um objeto do R2. A chave nova é opaca: Empresa, mês e o id
 * da foto, sem nome de pessoa nem de PDV.
 *
 * Ordem da escrita: os bytes vão primeiro para o R2 (o R2 confere o SHA-256), depois evento e metadados entram num único `db.batch()`.
 * Se a D1 recusar (limite por item, Visita encerrada, conteúdo repetido), o objeto recém-escrito é apagado. Se o Worker cair entre
 * os dois passos, sobra um objeto sem registro; a regra de ciclo de vida de 12 meses do bucket o apaga.
 *
 * Não há teto por Empresa: o limite de 1,5 GB era da D1; o limite por foto continua em `PHOTO_MAX_BYTES`.
 */
import { PHOTO_WATERMARK_VERSION, sha256OfBytes, type PhotoKind } from "./photo-domain";
import {
  D1PhotoStorage, bytesMismatch,
  type ExpiredPhoto, type PhotoCountFilter, type PhotoReadResult, type PhotoStorage, type ReceivePhotoInput, type ReceivePhotoResult, type RegisterPhotoInput,
  type SavePhotoInput, type SavePhotoResult, type StoredPhoto,
} from "./photo-storage";

export const PHOTO_RETENTION_MONTHS = 12;
export const LEGACY_KEY_PREFIX = "d1:";
const ACTIVE_STATES = "('WAITING','RECEIVED')";
const NO_CAP = Number.MAX_SAFE_INTEGER;

export const isLegacyKey = (objectKey: string | null | undefined) => !objectKey || objectKey.startsWith(LEGACY_KEY_PREFIX);

/** Chave opaca do objeto: Empresa, mês da captura e id da foto. Determinística por foto, então regravar não duplica. */
export function photoObjectKey(companyId: string, capturedAt: string, photoId: string) {
  return `c/${companyId}/${capturedAt.slice(0, 7)}/${photoId}`;
}

type PhotoRow = {
  id: string; visit_id: string; photo_type: PhotoKind; checklist_item_id: string | null; byte_size: number; sha256: string;
  captured_at: string; captured_at_client: string | null; created_at: string; client_id: string | null; object_key: string | null; upload_state: string;
};

function toStoredPhoto(row: PhotoRow): StoredPhoto {
  return {
    id: row.id, visitId: row.visit_id, kind: row.photo_type, checklistItemId: row.checklist_item_id, byteSize: Number(row.byte_size), sha256: row.sha256,
    capturedAt: row.captured_at, capturedAtClient: row.captured_at_client, createdAt: row.created_at, clientId: row.client_id, state: row.upload_state as StoredPhoto["state"],
  };
}

function errorText(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

function monthsBefore(now: Date, months: number) {
  const date = new Date(now);
  date.setUTCMonth(date.getUTCMonth() - months);
  return date;
}

export class R2PhotoStorage implements PhotoStorage {
  /** Metadados e fotos antigas (bytes na D1): a implementação da D1, sem o teto de 1,5 GB. */
  private readonly legacy: D1PhotoStorage;

  constructor(private readonly db: D1Database, private readonly bucket: R2Bucket, private readonly options: { now?: () => Date } = {}) {
    this.legacy = new D1PhotoStorage(db, { capBytes: NO_CAP });
  }

  private now() { return this.options.now?.() ?? new Date(); }

  findByClientId(companyId: string, visitId: string, clientId: string) { return this.legacy.findByClientId(companyId, visitId, clientId); }
  list(companyId: string, visitId: string) { return this.legacy.list(companyId, visitId); }
  listExpired(companyId: string, visitId: string): Promise<ExpiredPhoto[]> { return this.legacy.listExpired(companyId, visitId); }
  count(companyId: string, visitId: string, filter?: PhotoCountFilter) { return this.legacy.count(companyId, visitId, filter); }
  usage(companyId: string) { return this.legacy.usage(companyId); }

  /** O registro não tem bytes: evento e metadados são os da D1, iguais para as duas implementações. */
  register(input: RegisterPhotoInput): Promise<SavePhotoResult> { return this.legacy.register(input); }

  /**
   * Os bytes vão para o R2 (que confere o SHA-256) e depois a foto passa a `RECEIVED` na D1. A chave do objeto é determinística por foto
   * (Empresa, mês do registro e id), então repetir o envio regrava o mesmo objeto. Se a foto foi removida enquanto os bytes subiam, o objeto
   * recém-escrito é apagado; se outro envio dos mesmos bytes venceu, o objeto é o mesmo e fica.
   */
  async receive(input: ReceivePhotoInput): Promise<ReceivePhotoResult> {
    const { companyId, visitId, clientId, bytes } = input;
    const photo = await this.legacy.findByClientId(companyId, visitId, clientId);
    if (!photo || (photo.state !== "WAITING" && photo.state !== "RECEIVED")) return { status: "not_found" };
    const mismatch = await bytesMismatch(photo, bytes);
    if (mismatch) return { status: "mismatch", reason: mismatch };
    if (photo.state === "RECEIVED") return { status: "replay", photo };

    const objectKey = photoObjectKey(companyId, photo.capturedAt, photo.id);
    await this.bucket.put(objectKey, bytes, { sha256: photo.sha256, httpMetadata: { contentType: "image/jpeg" } });
    const updated = await this.db.prepare("UPDATE visit_photos SET upload_state='RECEIVED',object_key=?4 WHERE id=?1 AND company_id=?2 AND visit_id=?3 AND upload_state='WAITING'")
      .bind(photo.id, companyId, visitId, objectKey).run();
    const current = await this.legacy.findByClientId(companyId, visitId, clientId);
    if (Number(updated.meta?.changes ?? 0) === 1 && current) return { status: "received", photo: current };
    if (current?.state === "RECEIVED") return { status: "replay", photo: current };
    await this.discardObject(objectKey);
    return { status: "not_found" };
  }

  async save(input: SavePhotoInput): Promise<SavePhotoResult> {
    const existing = await this.legacy.findByClientId(input.companyId, input.visitId, input.clientId);
    if (existing) return existing.sha256 === input.sha256 ? { status: "replay", photo: existing } : { status: "client_conflict" };
    const sameContent = await this.legacy.findActiveByHash(input.companyId, input.visitId, input.sha256);
    if (sameContent) return { status: "duplicate_content", photo: sameContent };

    const photoId = crypto.randomUUID();
    const eventId = crypto.randomUUID();
    const capturedAt = this.now().toISOString();
    const objectKey = photoObjectKey(input.companyId, capturedAt, photoId);
    // O R2 confere o SHA-256 ao gravar: bytes que não batem com o hash não chegam a existir no bucket.
    await this.bucket.put(objectKey, input.bytes, { sha256: input.sha256, httpMetadata: { contentType: "image/jpeg" } });

    const metadataDigest = await sha256OfBytes(new TextEncoder().encode([input.visitId, input.kind, input.checklistItemId ?? "", input.clientId, input.sha256, input.bytes.length, capturedAt].join("|")));
    const payload = JSON.stringify({ photoId, kind: input.kind, checklistItemId: input.checklistItemId, clientId: input.clientId, sha256: input.sha256, byteSize: input.bytes.length });
    const { companyId, visitId } = input;
    // As mesmas regras valem no evento e na foto: se o limite do item ou o estado da Visita recusa, nenhum dos dois entra e o batch não deixa evento solto.
    const guard = `EXISTS (SELECT 1 FROM visits WHERE id=?3 AND company_id=?2 AND status='IN_PROGRESS')
      AND (SELECT COUNT(*) FROM visit_photos WHERE company_id=?2 AND visit_id=?3 AND photo_type=?6 AND checklist_item_id IS ?7 AND upload_state IN ${ACTIVE_STATES}) < ?8`;
    try {
      await this.db.batch([
        this.db.prepare(`INSERT INTO visit_events (id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json)
          SELECT ?1,?2,?3,COALESCE((SELECT MAX(sequence_number)+1 FROM visit_events WHERE company_id=?2 AND visit_id=?3),1),'photo_recorded',?4,1,?5 WHERE ${guard}`)
          .bind(eventId, companyId, visitId, capturedAt, payload, input.kind, input.checklistItemId, input.maxForTarget),
        this.db.prepare(`INSERT INTO visit_photos (id,company_id,visit_id,event_id,photo_type,checklist_item_id,object_key,mime_type,byte_size,sha256,upload_state,captured_at,
            watermark_version,metadata_signature,client_id,captured_at_client)
          SELECT ?9,?2,?3,?1,?6,?7,?10,'image/jpeg',?11,?12,'RECEIVED',?4,?13,?14,?15,?16 WHERE ${guard} AND ?5 IS NOT NULL`)
          .bind(eventId, companyId, visitId, capturedAt, payload, input.kind, input.checklistItemId, input.maxForTarget, photoId, objectKey, input.bytes.length, input.sha256,
            PHOTO_WATERMARK_VERSION, `unsigned-v1:${metadataDigest}`, input.clientId, input.capturedAtClient),
      ]);
    } catch (error) {
      await this.discardObject(objectKey);
      return this.classifyFailure(error, input);
    }
    const saved = await this.db.prepare(`SELECT id,visit_id,photo_type,checklist_item_id,byte_size,sha256,captured_at,captured_at_client,created_at,client_id,object_key,upload_state
      FROM visit_photos WHERE id=?1 AND company_id=?2`).bind(photoId, companyId).first<PhotoRow>();
    if (!saved) {
      await this.discardObject(objectKey);
      return this.classifyRejection(input);
    }
    return { status: "saved", photo: toStoredPhoto(saved) };
  }

  private async classifyFailure(error: unknown, input: SavePhotoInput): Promise<SavePhotoResult> {
    const text = errorText(error);
    if (/UNIQUE constraint failed/i.test(text)) {
      const existing = await this.legacy.findByClientId(input.companyId, input.visitId, input.clientId);
      if (existing) return existing.sha256 === input.sha256 ? { status: "replay", photo: existing } : { status: "client_conflict" };
      const sameContent = await this.legacy.findActiveByHash(input.companyId, input.visitId, input.sha256);
      if (sameContent) return { status: "duplicate_content", photo: sameContent };
    }
    if (/FOREIGN KEY constraint failed|Photo event and checklist item must match visit/i.test(text)) return this.classifyRejection(input);
    throw error;
  }

  private async classifyRejection(input: SavePhotoInput): Promise<SavePhotoResult> {
    const visit = await this.db.prepare("SELECT status FROM visits WHERE id=?1 AND company_id=?2").bind(input.visitId, input.companyId).first<{ status: string }>();
    if (!visit || visit.status !== "IN_PROGRESS") return { status: "rejected", reason: "visit_closed" };
    const onTarget = await this.legacy.count(input.companyId, input.visitId, { kind: input.kind, ...(input.checklistItemId ? { checklistItemId: input.checklistItemId } : {}) });
    if (onTarget >= input.maxForTarget) return { status: "rejected", reason: "max_photos" };
    throw new Error("A foto não foi gravada e o motivo não pôde ser identificado");
  }

  /** Apaga um objeto que não virou foto. Falhar aqui não pode esconder o motivo original; o ciclo de vida do bucket limpa o resto. */
  private async discardObject(objectKey: string) {
    try { await this.bucket.delete(objectKey); } catch (error) { console.error(JSON.stringify({ error: "visit_photo_object_discard_failed", key: objectKey, message: errorText(error) })); }
  }

  async read(companyId: string, visitId: string, photoId: string): Promise<PhotoReadResult> {
    const row = await this.db.prepare(`SELECT id,visit_id,photo_type,checklist_item_id,byte_size,sha256,captured_at,captured_at_client,created_at,client_id,object_key,upload_state
      FROM visit_photos WHERE id=?1 AND company_id=?2 AND visit_id=?3 AND upload_state IN ('RECEIVED','EXPIRED')`).bind(photoId, companyId, visitId).first<PhotoRow>();
    if (!row) return { status: "missing" };
    if (row.upload_state === "EXPIRED") return { status: "expired" };
    if (isLegacyKey(row.object_key)) return this.legacy.read(companyId, visitId, photoId);
    const object = await this.bucket.get(row.object_key as string);
    if (!object) {
      // O ciclo de vida do bucket pode apagar o objeto um pouco antes do Cron marcar a foto como expirada.
      if (row.captured_at < monthsBefore(this.now(), PHOTO_RETENTION_MONTHS).toISOString()) return { status: "expired" };
      console.error(JSON.stringify({ error: "visit_photo_object_missing", visit: visitId, photo: photoId }));
      return { status: "missing" };
    }
    const bytes = new Uint8Array(await object.arrayBuffer());
    if (bytes.length !== Number(row.byte_size) || await sha256OfBytes(bytes) !== row.sha256) return { status: "corrupt" };
    return { status: "ok", photo: toStoredPhoto(row), bytes };
  }

  async remove(companyId: string, visitId: string, photoId: string, removedAt?: Date): Promise<boolean> {
    const row = await this.db.prepare("SELECT object_key,captured_at FROM visit_photos WHERE id=?1 AND company_id=?2 AND visit_id=?3 AND upload_state IN ('WAITING','RECEIVED')")
      .bind(photoId, companyId, visitId).first<{ object_key: string | null; captured_at: string }>();
    const removed = await this.legacy.remove(companyId, visitId, photoId, removedAt);
    // Foto que ainda esperava os bytes não tem chave na linha, mas um envio cruzado pode ter gravado o objeto: a chave é determinística, então sempre se apaga a dela.
    if (removed && row && !row.object_key?.startsWith(LEGACY_KEY_PREFIX)) await this.discardObject(row.object_key ?? photoObjectKey(companyId, row.captured_at, photoId));
    return removed;
  }
}
