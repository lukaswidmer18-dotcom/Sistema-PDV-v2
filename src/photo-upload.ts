/**
 * Envio das fotos da fila local para `POST /api/visits/:id/photos`.
 *
 * Cada recusa vira uma de três saídas: enviada, tentar de novo (rede, sessão, armazenamento cheio, erro do servidor:
 * a foto continua na fila) ou recusada de vez (o servidor disse que esta foto nunca vai ser aceita: só descartar).
 * O `clientId` torna o reenvio seguro: o servidor devolve a foto original se a primeira resposta se perdeu.
 */
import { ApiError, isNetworkFailure, requestJson } from "./api-client";
import { sortForUpload, type OutboxEntry, type OutboxStore } from "./photo-outbox";
import { DEVICE_CODES } from "./queue-send-rules";
import type { ServerPhoto } from "./visit-photos-model";

/** `device`: o Aparelho ainda não pode enviar (Liberação, troca de senha ou segundo fator pendentes); a foto espera, não é recusada. */
export type RetryReason = "offline" | "session" | "device" | "storage_full" | "server";

export type UploadOutcome =
  | { status: "sent"; photo: ServerPhoto; replay: boolean }
  | { status: "retry"; reason: RetryReason; message: string }
  | { status: "rejected"; message: string; code: string | null };

export type SendRequest = <T>(url: string, init?: RequestInit) => Promise<T>;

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
  // A fachada ainda não chegou (ou chegou fora de ordem): a ordem de envio resolve sozinha na próxima rodada.
  if (code === "facade_required" || code === "hash_mismatch") return { status: "retry", reason: "server", message: error.message };
  if (error.status === 408 || error.status === 429 || error.status >= 500) return { status: "retry", reason: "server", message: error.message || SERVER_MESSAGE };
  if (error.status === 413) return { status: "rejected", message: error.message, code: code ?? "too_large" };
  // Qualquer outra recusa 4xx (formato, máximo do item, Visita encerrada, duplicada...) é definitiva: os mesmos bytes dão o mesmo resultado.
  return { status: "rejected", message: error.message, code };
}

/** Monta o multipart. O `File` leva o nome só para o servidor reconhecer a parte; o conteúdo é o JPEG já reduzido. */
export function buildUploadForm(entry: OutboxEntry): FormData {
  const form = new FormData();
  form.set("kind", entry.kind);
  if (entry.checklistItemId) form.set("checklistItemId", entry.checklistItemId);
  form.set("clientId", entry.clientId);
  form.set("sha256", entry.sha256);
  form.set("capturedAt", entry.capturedAtClient);
  form.set("photo", new File([entry.bytes], `${entry.clientId}.jpg`, { type: "image/jpeg" }));
  return form;
}

export async function uploadPhoto(entry: OutboxEntry, send: SendRequest = requestJson): Promise<UploadOutcome> {
  try {
    const response = await send<{ photo: ServerPhoto; replay?: boolean }>(`/api/visits/${entry.visitId}/photos`, { method: "POST", body: buildUploadForm(entry) });
    return { status: "sent", photo: response.photo, replay: Boolean(response.replay) };
  } catch (error) {
    return classifyUploadError(error);
  }
}

export type FlushHooks = {
  onSent?: (entry: OutboxEntry, photo: ServerPhoto) => void;
  onProgress?: (entry: OutboxEntry, state: "uploading") => void;
  onFailed?: (entry: OutboxEntry, outcome: Exclude<UploadOutcome, { status: "sent" }>) => void;
};

export type FlushSummary = { sent: number; failed: number; stoppedBy: RetryReason | null };

/** Um envio por vez por fila e Visita: a tela da Visita e o "Reenviar" não podem mandar a mesma foto ao mesmo tempo. */
const flushChains = new WeakMap<OutboxStore, Map<string, Promise<unknown>>>();

/**
 * Envia as fotos da Visita uma a uma, fachada primeiro. Para na primeira falha que também derrubaria as próximas
 * (sem rede, sessão expirada, armazenamento cheio). Foto já marcada como recusada de vez não é reenviada.
 * Dois pedidos para a mesma Visita e a mesma fila esperam um ao outro; o segundo só lê a fila depois de o primeiro terminar.
 */
export function flushOutbox(store: OutboxStore, visitId: string, send: SendRequest = requestJson, hooks: FlushHooks = {}): Promise<FlushSummary> {
  let chains = flushChains.get(store);
  if (!chains) { chains = new Map(); flushChains.set(store, chains); }
  const run = (chains.get(visitId) ?? Promise.resolve()).then(() => flushVisit(store, visitId, send, hooks));
  const tail = run.then(() => undefined, () => undefined);
  chains.set(visitId, tail);
  const known = chains;
  void tail.then(() => { if (known.get(visitId) === tail) known.delete(visitId); });
  return run;
}

async function flushVisit(store: OutboxStore, visitId: string, send: SendRequest, hooks: FlushHooks): Promise<FlushSummary> {
  const entries = sortForUpload((await store.list(visitId)).filter((entry) => !entry.permanent));
  let sent = 0;
  let failed = 0;
  for (const entry of entries) {
    hooks.onProgress?.(entry, "uploading");
    const outcome = await uploadPhoto(entry, send);
    if (outcome.status === "sent") {
      await store.remove(entry.clientId);
      hooks.onSent?.(entry, outcome.photo);
      sent += 1;
      continue;
    }
    failed += 1;
    await store.put({ ...entry, attempts: entry.attempts + 1, lastError: outcome.message, permanent: outcome.status === "rejected" });
    hooks.onFailed?.(entry, outcome);
    if (outcome.status === "retry" && outcome.reason !== "server") return { sent, failed, stoppedBy: outcome.reason };
  }
  return { sent, failed, stoppedBy: null };
}
