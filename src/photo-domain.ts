/**
 * Regras puras da foto da Visita, compartilhadas entre o Worker e o app do Promotor.
 * Nada aqui toca banco, rede ou DOM, para poder ser testado direto.
 */

export const PHOTO_KINDS = ["facade", "checklist"] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

/** Maior foto aceita: 1,4 MB brutos viram ~1,87 MB em base64, abaixo dos 2 MB por linha do D1. O app nunca gera isso. */
export const PHOTO_MAX_BYTES = 1_400_000;
/** Um JPEG de câmera nunca é menor que isto; abaixo disso o arquivo está vazio ou truncado. */
export const PHOTO_MIN_BYTES = 1_024;
/** Lado maior da foto depois da redução no aparelho (ticket 08). */
export const PHOTO_MAX_EDGE = 1600;
/** Qualidade JPEG inicial; o alvo é de 250 a 500 KB por foto. */
export const PHOTO_JPEG_QUALITY = 0.7;
export const PHOTO_TARGET_BYTES = 500_000;
/** Margem do corpo multipart (campos e cabeçalhos) acima do tamanho da foto. */
export const PHOTO_REQUEST_OVERHEAD_BYTES = 64 * 1024;
/**
 * Teto de bytes de foto por Empresa enquanto elas ficam na D1 (limite de 10 GB por banco; base64 pesa ~33% a mais).
 * Atingido o teto, o envio é recusado com aviso explícito; nunca se corta nem se descarta foto.
 */
export const PHOTO_COMPANY_CAP_BYTES = 1_500_000_000;
/** A partir desta fração do teto o Admin vê o aviso de armazenamento quase cheio. */
export const PHOTO_COMPANY_WARN_RATIO = 0.8;
/** 1 = sem marca d'água queimada nos pixels (data, hora e coordenada ficam para a versão 2). */
export const PHOTO_WATERMARK_VERSION = 1;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_PATTERN = /^[0-9a-f]{64}$/i;

export type PhotoErrorCode =
  | "unauthenticated" | "forbidden" | "invalid_request" | "visit_not_found" | "visit_closed" | "not_jpeg" | "too_small" | "too_large"
  | "hash_mismatch" | "facade_required" | "no_checklist" | "item_not_found" | "item_inactive" | "item_no_photo" | "max_photos" | "storage_full"
  | "duplicate_photo" | "client_conflict" | "photo_not_found" | "photo_corrupt" | "photo_expired" | "size_mismatch" | "record_not_found";

export type PhotoRejection = { status: 400 | 401 | 403 | 404 | 409 | 410 | 413 | 422 | 500 | 507; code: PhotoErrorCode; message: string };

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function isPhotoKind(value: unknown): value is PhotoKind {
  return value === "facade" || value === "checklist";
}

export function formatMegabytes(bytes: number): string {
  return (bytes / 1_000_000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

export type JpegInspection = "ok" | "too_small" | "not_jpeg" | "truncated";

/** Confere a assinatura do JPEG (FF D8 FF no começo) e o marcador de fim (FF D9, tolerando zeros de preenchimento). */
export function inspectJpeg(bytes: Uint8Array): JpegInspection {
  if (bytes.length < PHOTO_MIN_BYTES) return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? "too_small" : "not_jpeg";
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return "not_jpeg";
  let end = bytes.length;
  while (end > 2 && bytes[end - 1] === 0x00) end -= 1;
  return bytes[end - 2] === 0xff && bytes[end - 1] === 0xd9 ? "ok" : "truncated";
}

export type PhotoFields = {
  kind: PhotoKind;
  checklistItemId: string | null;
  clientId: string;
  capturedAtClient: string | null;
  declaredSha256: string | null;
};

type RawPhotoFields = { kind: unknown; checklistItemId: unknown; clientId: unknown; capturedAt: unknown; sha256: unknown };

function reject(status: PhotoRejection["status"], code: PhotoErrorCode, message: string): { ok: false; rejection: PhotoRejection } {
  return { ok: false, rejection: { status, code, message } };
}

/** Valida os campos de texto do multipart. Não olha os bytes. */
export function parsePhotoFields(raw: RawPhotoFields): { ok: true; value: PhotoFields } | { ok: false; rejection: PhotoRejection } {
  if (!isPhotoKind(raw.kind)) return reject(400, "invalid_request", "Informe se a foto é da fachada ou de um item do checklist.");
  if (!isUuid(raw.clientId)) return reject(400, "invalid_request", "Identificador da foto inválido. Tire a foto de novo.");
  const itemId = typeof raw.checklistItemId === "string" && raw.checklistItemId.trim() ? raw.checklistItemId.trim() : null;
  if (raw.kind === "facade" && itemId) return reject(400, "invalid_request", "A foto da fachada não pertence a um item do checklist.");
  if (raw.kind === "checklist" && !itemId) return reject(400, "invalid_request", "Informe o item do checklist desta foto.");
  const sha = typeof raw.sha256 === "string" && raw.sha256.trim() ? raw.sha256.trim().toLowerCase() : null;
  if (sha !== null && !SHA256_PATTERN.test(sha)) return reject(400, "invalid_request", "Checksum da foto inválido.");
  let capturedAt: string | null = null;
  if (typeof raw.capturedAt === "string" && raw.capturedAt.trim()) {
    const parsed = new Date(raw.capturedAt.trim());
    if (!Number.isFinite(parsed.getTime())) return reject(400, "invalid_request", "Horário de captura inválido.");
    capturedAt = parsed.toISOString();
  }
  return { ok: true, value: { kind: raw.kind, checklistItemId: itemId, clientId: raw.clientId, capturedAtClient: capturedAt, declaredSha256: sha } };
}

export type PhotoRecordFields = PhotoFields & { declaredSha256: string; byteSize: number };

type RawPhotoRecordFields = RawPhotoFields & { byteSize: unknown };

/**
 * Valida o registro da foto, que chega antes dos bytes (ticket 02 da fila offline): os mesmos campos do envio completo e mais o hash e o
 * tamanho que os bytes terão. O servidor só aceita os bytes que baterem com os dois, então aqui os dois são obrigatórios.
 */
export function parsePhotoRecordFields(raw: RawPhotoRecordFields): { ok: true; value: PhotoRecordFields } | { ok: false; rejection: PhotoRejection } {
  const parsed = parsePhotoFields(raw);
  if (!parsed.ok) return parsed;
  if (!parsed.value.declaredSha256) return reject(400, "invalid_request", "Informe o checksum da foto.");
  const size = raw.byteSize;
  if (typeof size !== "number" || !Number.isInteger(size)) return reject(400, "invalid_request", "Informe o tamanho da foto.");
  if (size > PHOTO_MAX_BYTES) return reject(413, "too_large", `A foto tem ${formatMegabytes(size)} MB e o limite é ${formatMegabytes(PHOTO_MAX_BYTES)} MB. Tire a foto de novo.`);
  if (size < PHOTO_MIN_BYTES) return reject(422, "too_small", "A foto veio vazia ou incompleta. Tire a foto de novo.");
  return { ok: true, value: { ...parsed.value, declaredSha256: parsed.value.declaredSha256, byteSize: size } };
}

/** Valida o arquivo (tamanho e formato) antes de qualquer consulta ao banco. */
export function validatePhotoBytes(bytes: Uint8Array): PhotoRejection | null {
  if (bytes.length > PHOTO_MAX_BYTES) {
    return { status: 413, code: "too_large", message: `A foto tem ${formatMegabytes(bytes.length)} MB e o limite é ${formatMegabytes(PHOTO_MAX_BYTES)} MB. Tire a foto de novo.` };
  }
  const inspection = inspectJpeg(bytes);
  if (inspection === "not_jpeg") return { status: 422, code: "not_jpeg", message: "O arquivo não é uma foto JPEG. Tire a foto pela câmera." };
  if (inspection === "too_small") return { status: 422, code: "too_small", message: "A foto veio vazia ou incompleta. Tire a foto de novo." };
  if (inspection === "truncated") return { status: 422, code: "too_small", message: "A foto chegou cortada. Tire a foto de novo." };
  return null;
}

export type PhotoRuleContext = {
  kind: PhotoKind;
  hasChecklist: boolean;
  /** Item do checklist da Visita (null se o id não pertence à versão fixada na Visita). */
  item: { active: boolean; maxPhotos: number; acceptsPhotos: boolean } | null;
  facadeCount: number;
  itemPhotoCount: number;
  usedBytes: number;
  incomingBytes: number;
  capBytes: number;
};

/** Regras de negócio do envio. Devolve o motivo da recusa ou null. */
export function evaluatePhotoRules(context: PhotoRuleContext): PhotoRejection | null {
  if (context.kind === "facade") {
    if (context.facadeCount >= 1) return { status: 409, code: "max_photos", message: "A foto da fachada já foi enviada. Remova-a antes de tirar outra." };
  } else {
    if (!context.hasChecklist) return { status: 409, code: "no_checklist", message: "Esta Visita não tem checklist de fotos." };
    if (!context.item) return { status: 422, code: "item_not_found", message: "Este item não faz parte do checklist desta Visita." };
    if (!context.item.active) return { status: 422, code: "item_inactive", message: "Este item foi desativado e não aceita fotos." };
    // Só o item de Foto e o item cuja resposta exige foto recebem fotos (ticket 05).
    if (!context.item.acceptsPhotos) return { status: 422, code: "item_no_photo", message: "Este item não pede foto." };
    if (context.facadeCount < 1) return { status: 409, code: "facade_required", message: "Tire primeiro a foto da fachada; ela libera o resto da Visita." };
    if (context.itemPhotoCount >= context.item.maxPhotos) {
      return { status: 409, code: "max_photos", message: `Este item aceita no máximo ${context.item.maxPhotos} ${plural(context.item.maxPhotos, "foto", "fotos")}.` };
    }
  }
  if (context.usedBytes + context.incomingBytes > context.capBytes) {
    return { status: 507, code: "storage_full", message: "O armazenamento de fotos desta Empresa está cheio. Avise o Admin; a foto não foi enviada e continua neste aparelho." };
  }
  return null;
}

export type PhotoStorageUsage = { usedBytes: number; photoCount: number; capBytes: number };

export function photoStorageLevel(usage: PhotoStorageUsage): "ok" | "warning" | "full" {
  if (usage.usedBytes >= usage.capBytes) return "full";
  return usage.usedBytes >= usage.capBytes * PHOTO_COMPANY_WARN_RATIO ? "warning" : "ok";
}

/** Reduz as dimensões para caber em `maxEdge` no lado maior, sem ampliar e sem deformar. */
export function fitWithin(width: number, height: number, maxEdge: number = PHOTO_MAX_EDGE): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) return { width: 1, height: 1 };
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width: Math.round(width), height: Math.round(height) };
  const scale = maxEdge / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function sha256OfBytes(bytes: Uint8Array): Promise<string> {
  return bytesToHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource)));
}
