/**
 * Envio dos bytes das fotos da fila local, para `PUT /api/visits/:id/photos/:clientId/bytes`.
 *
 * A foto vai em duas etapas: o registro (hash e tamanho) segue pelo lote da fila, junto dos outros fatos; os bytes sobem depois, por
 * aqui, uma foto por requisição. Cada recusa vira uma de três saídas: enviada, tentar de novo (rede, sessão, armazenamento cheio,
 * erro do servidor: a foto continua na fila) ou recusada de vez (o servidor disse que estes bytes nunca vão ser aceitos: só descartar).
 * O servidor guarda os bytes uma vez só: repetir o envio devolve o resultado original (`replay`).
 */
import { ApiError, UPLOAD_TIMEOUT_MS, isNetworkFailure, requestJson } from "./api-client";
import { DEVICE_CODES } from "./queue-send-rules";

/** `device`: o Aparelho ainda não pode enviar (Liberação, troca de senha ou segundo fator pendentes); a foto espera, não é recusada. */
export type RetryReason = "offline" | "session" | "device" | "storage_full" | "server";

export type UploadOutcome =
  | { status: "sent"; replay: boolean }
  | { status: "retry"; reason: RetryReason; message: string }
  | { status: "rejected"; message: string; code: string | null };

export type SendRequest = <T>(url: string, init?: RequestInit & { timeoutMs?: number }) => Promise<T>;

export const OFFLINE_MESSAGE = "Sem conexão com a internet. A foto está guardada neste aparelho; toque em Tentar de novo quando o sinal voltar.";
export const SESSION_MESSAGE = "Sua sessão expirou. Entre de novo; a foto continua guardada neste aparelho.";
const SERVER_MESSAGE = "O servidor não respondeu direito. A foto continua guardada neste aparelho; tente de novo em instantes.";

export function classifyUploadError(error: unknown): Exclude<UploadOutcome, { status: "sent" }> {
  if (isNetworkFailure(error) || !(error instanceof ApiError)) return { status: "retry", reason: "offline", message: OFFLINE_MESSAGE };
  const code = error.code ?? null;
  if (error.status === 401) return { status: "retry", reason: "session", message: SESSION_MESSAGE };
  // O servidor barra o Aparelho (não a foto): quando for liberado os mesmos bytes sobem, então não é recusa definitiva.
  if (error.status === 403 && code && DEVICE_CODES.has(code)) return { status: "retry", reason: "device", message: error.message };
  if (error.status === 507 || code === "storage_full") return { status: "retry", reason: "storage_full", message: error.message };
  // Bytes que chegaram diferentes do registro (cortados ou trocados no caminho): os mesmos bytes, mandados de novo, podem chegar inteiros.
  if (code === "size_mismatch" || code === "hash_mismatch") return { status: "retry", reason: "server", message: error.message };
  if (error.status === 408 || error.status === 429 || error.status >= 500) return { status: "retry", reason: "server", message: error.message || SERVER_MESSAGE };
  if (error.status === 413) return { status: "rejected", message: error.message, code: code ?? "too_large" };
  // Qualquer outra recusa 4xx (formato, foto que o servidor não tem mais...) é definitiva: os mesmos bytes dão o mesmo resultado.
  return { status: "rejected", message: error.message, code };
}

export type PhotoBytes = { visitId: string; clientId: string; bytes: ArrayBuffer };

/** Sobe os bytes (o JPEG já reduzido) de uma foto que o servidor já registrou. */
export async function uploadPhotoBytes(photo: PhotoBytes, send: SendRequest = requestJson): Promise<UploadOutcome> {
  const url = `/api/visits/${encodeURIComponent(photo.visitId)}/photos/${encodeURIComponent(photo.clientId)}/bytes`;
  try {
    // Fotos sobem em rede móvel lenta: o limite de uma mutação comum cortaria o envio no meio.
    const response = await send<{ replay?: boolean } | undefined>(url, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: photo.bytes, timeoutMs: UPLOAD_TIMEOUT_MS });
    return { status: "sent", replay: Boolean(response?.replay) };
  } catch (error) {
    return classifyUploadError(error);
  }
}
