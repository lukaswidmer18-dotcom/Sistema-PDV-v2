/**
 * Regras do envio da fila do Promotor (spec fila-offline, tarefa 02), lado do aparelho e sem acesso a disco nem rede.
 *
 * O envio manda os registros em lotes (`POST /api/queue/batch`), na ordem de criação, e cada resposta do servidor diz o
 * que fazer com o registro: sair da fila (aceito ou duplicado), ficar recusado com o motivo, esperar (tente depois) ou ficar como
 * está (tipo que o servidor ainda não trata). A foto vai em duas etapas: o registro dela (hash, tamanho) segue no lote, como qualquer
 * fato, e só depois os bytes sobem, um por requisição. Este módulo decide isso; quem grava na fila e chama a rede é `queue-sender.ts`.
 */
import { ApiError, isNetworkFailure } from "./api-client";
import { orderQueue, type QueueRecord } from "./offline-queue";
import type { RecordPatch } from "./offline-queue-store";
import { MAX_BATCH_RECORDS, type BatchOutcome } from "./queue-batch";

export { MAX_BATCH_RECORDS };
/** Depois de tantas tentativas com erro do servidor, em mais de 24 horas, o item vira "com problema" e sai do caminho da fila. */
export const PROBLEM_MIN_ATTEMPTS = 10;
export const PROBLEM_MIN_AGE_MS = 24 * 60 * 60 * 1000;
export const BACKOFF_BASE_MS = 5_000;
export const BACKOFF_MAX_MS = 5 * 60_000;

/** Por que o envio parou: sem rede, sessão vencida, Aparelho/primeiro acesso pendente ou o servidor (erro ou resposta incompleta). */
export type StopReason = "network" | "session" | "device" | "server";
export type Stop = { reason: StopReason; message: string };

export const NETWORK_STOP_MESSAGE = "Sem conexão com o servidor agora.";
export const SESSION_STOP_MESSAGE = "Sua sessão expirou. Entre de novo; os registros continuam guardados neste aparelho.";
export const DEVICE_STOP_MESSAGE = "Este Aparelho ainda não pode enviar. Peça a Liberação ao escritório; os registros continuam guardados neste aparelho.";
export const SERVER_STOP_MESSAGE = "O servidor não respondeu direito agora. Tente de novo em instantes.";
export const TIMEOUT_STOP_MESSAGE = "A conexão está lenta e o servidor não respondeu a tempo. Nada se perdeu; o envio tenta de novo.";
export const LOCAL_STOP_MESSAGE = "Não foi possível ler ou gravar a fila neste aparelho agora. O que não saiu continua guardado.";
export const UNSUPPORTED_MESSAGE = "O servidor ainda não aceita este tipo de registro; ele continua guardado neste aparelho.";
const REFUSED_MESSAGE = "O servidor recusou este registro.";

/** O servidor não reconhece este Aparelho pela chave (envio sem sessão) ou já tem outra chave para ele: só a Liberação do Admin resolve. */
export const KEY_CODES: ReadonlySet<string> = new Set(["device_not_recognized", "device_key_mismatch"]);
export const KEY_STOP_MESSAGE = "Aparelho não reconhecido. Peça a Liberação ao escritório; os registros continuam guardados neste aparelho.";

/** Mesmos códigos que o servidor trata como "a fila toda espera" (`PAUSE_CODES` em `queue-batch.ts`). */
export const DEVICE_CODES: ReadonlySet<string> = new Set(["device_sync_only", "device_not_authorized", "password_change_required", "mfa_setup_required"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SENDABLE_STATES: readonly QueueRecord["state"][] = ["saved", "sending"];

export type BatchResult = Pick<BatchOutcome, "id" | "outcome" | "code" | "message" | "details">;
/** O que vai ao servidor por registro. `sequence` e `signature` entram na assinatura do Aparelho (`device-signature.ts`); a assinatura só existe depois de assinar. */
export type WireRecord = Pick<QueueRecord, "id" | "kind" | "visitId" | "sequence" | "formatVersion" | "rawAt" | "correctedAt" | "payload"> & { signature?: string };

export type Selection = {
  /** O que vai no próximo lote, na ordem da fila (o chamador corta em `MAX_BATCH_RECORDS`). */
  batch: QueueRecord[];
  /** Sem UUID válido: um só deles faria o servidor recusar o lote inteiro, então nunca entram. */
  invalid: QueueRecord[];
};

/**
 * Escolhe o que mandar agora, tudo na ordem da fila. O registro da foto entra aqui como qualquer fato, e por isso o encerramento da
 * Visita não espera os bytes: o servidor encerra pelos registros, e o registro da foto vem antes do encerramento. A foto que o servidor
 * já registrou não volta ao lote (`selectPhotoBytes`).
 */
export function selectForBatch(records: readonly QueueRecord[], skip: ReadonlySet<string>): Selection {
  const candidates = holdForFacade(orderQueue(records.filter((record) => SENDABLE_STATES.includes(record.state) && !skip.has(record.id) && !(record.kind === "photo" && record.registered === true))));
  return { batch: candidates.filter((record) => UUID.test(record.id)), invalid: candidates.filter((record) => !UUID.test(record.id)) };
}

const isFacade = (record: QueueRecord): boolean => record.kind === "photo" && record.payload.photoKind === "facade";

/**
 * O servidor recusa para sempre a foto de item do Checklist sem fachada (`facade_required`, e reenviar o mesmo UUID devolve a recusa guardada).
 * Quem descarta a fachada e tira outra depois de já ter fotos do Checklist na fila deixa a fachada nova com ordem maior que a delas. Essas fotos
 * esperam no aparelho enquanto a fachada da mesma Visita ainda vai ao servidor; entram no lote seguinte, com a fachada já registrada. Fachada
 * recusada ou com problema não segura ninguém: aí o servidor julga a foto e a recusa é a verdadeira.
 */
function holdForFacade(ordered: readonly QueueRecord[]): QueueRecord[] {
  const pendingFacades = new Set(ordered.filter(isFacade).map((record) => record.visitId));
  if (pendingFacades.size === 0) return [...ordered];
  const laterFacade = (record: QueueRecord, index: number) => ordered.slice(index + 1).some((other) => isFacade(other) && other.visitId === record.visitId);
  return ordered.filter((record, index) => !(record.kind === "photo" && !isFacade(record) && laterFacade(record, index)));
}

/** As fotos que o servidor já registrou e esperam os bytes, na ordem da fila. Foto recusada de vez não sobe. */
export const selectPhotoBytes = (records: readonly QueueRecord[]): QueueRecord[] =>
  orderQueue(records.filter((record) => record.kind === "photo" && record.registered === true && SENDABLE_STATES.includes(record.state)));

export const toWireRecord = (record: QueueRecord): WireRecord => ({
  id: record.id, kind: record.kind, visitId: record.visitId, sequence: record.sequence, formatVersion: record.formatVersion,
  rawAt: record.rawAt, correctedAt: record.correctedAt, payload: record.payload,
});

export type Change = { id: string; remove: true } | { id: string; patch: RecordPatch };

export type Plan = {
  changes: Change[];
  sent: number;
  already: number;
  rejected: number;
  /** Tipos que o servidor ainda não trata: ficam na fila e não se repetem neste ciclo. */
  unsupported: string[];
  /** Itens que viraram "com problema" neste lote. */
  problems: string[];
  stop: Stop | null;
};

/** O motivo da recusa em português e, se houver, o que falta ("Erro: a; b"). */
function describeRefusal(result: BatchResult): string {
  const message = result.message?.trim() || REFUSED_MESSAGE;
  return result.details?.length ? `${message}: ${result.details.join("; ")}` : message;
}

type PlanContext = { now: Date };

/** Erro do servidor neste registro: conta tentativa, guarda a primeira falha e, passado o limite, tira o item do caminho. */
function blameServer(record: QueueRecord, result: BatchResult, now: Date): { change: Change; problem: boolean } {
  const firstFailedAt = record.firstFailedAt ?? now.toISOString();
  const attempts = record.attempts + 1;
  const error = result.message?.trim() || SERVER_STOP_MESSAGE;
  const problem = attempts >= PROBLEM_MIN_ATTEMPTS && now.getTime() - Date.parse(firstFailedAt) > PROBLEM_MIN_AGE_MS;
  return { change: { id: record.id, patch: { ...(problem ? { state: "problem" as const } : {}), attempts, firstFailedAt, error } }, problem };
}

function stopFor(result: BatchResult): Stop {
  if (result.code === "session") return { reason: "session", message: SESSION_STOP_MESSAGE };
  if (result.code && DEVICE_CODES.has(result.code)) return { reason: "device", message: result.message?.trim() || DEVICE_STOP_MESSAGE };
  return { reason: "server", message: result.message?.trim() || SERVER_STOP_MESSAGE };
}

/** O que a resposta do lote faz com a fila. O servidor deixa os registros depois da primeira falha passageira sem processar, então a leitura para nela. */
export function planResults(chunk: readonly QueueRecord[], results: readonly BatchResult[], context: PlanContext): Plan {
  const answers = new Map(results.map((result) => [result.id.toLowerCase(), result]));
  const plan: Plan = { changes: [], sent: 0, already: 0, rejected: 0, unsupported: [], problems: [], stop: null };
  for (const record of chunk) {
    const result = answers.get(record.id.toLowerCase());
    if (!result) { plan.stop = { reason: "server", message: SERVER_STOP_MESSAGE }; break; }
    if (result.outcome === "accepted" || result.outcome === "duplicate") {
      if (record.kind === "photo") {
        // O servidor tem o registro da foto; faltam os bytes. Ela sai da fila quando eles chegarem (e é lá que conta como enviada).
        plan.changes.push({ id: record.id, patch: { registered: true, error: null, attempts: 0, firstFailedAt: null } });
        continue;
      }
      plan.changes.push({ id: record.id, remove: true });
      if (result.outcome === "accepted") plan.sent += 1; else plan.already += 1;
    } else if (result.outcome === "refused") {
      plan.changes.push({ id: record.id, patch: { state: "rejected", error: describeRefusal(result) } });
      plan.rejected += 1;
      // Os outros registros da mesma Visita não são marcados aqui: o servidor ainda não os viu, e só ele julga (e guarda a cópia para o Admin).
    } else if (result.outcome === "unsupported") {
      plan.unsupported.push(record.id);
      if (record.error !== UNSUPPORTED_MESSAGE) plan.changes.push({ id: record.id, patch: { error: UNSUPPORTED_MESSAGE } });
    } else if (result.code === "server") {
      const blamed = blameServer(record, result, context.now);
      plan.changes.push(blamed.change);
      // Com problema o item sai do caminho e a fila segue; sem ele, o servidor não processou os seguintes e a fila espera.
      if (blamed.problem) plan.problems.push(record.id); else plan.stop = stopFor(result);
      break;
    } else {
      plan.stop = stopFor(result);
      break;
    }
  }
  return plan;
}

/** A chamada do lote inteira falhou (nenhum resultado por registro): sem rede, sessão, Aparelho ou o próprio servidor. Nunca culpa um registro. */
export function classifyFailure(cause: unknown): Stop {
  if (cause instanceof ApiError && cause.kind === "timeout") return { reason: "network", message: TIMEOUT_STOP_MESSAGE };
  if (isNetworkFailure(cause)) return { reason: "network", message: NETWORK_STOP_MESSAGE };
  if (cause instanceof ApiError) {
    if (cause.code && KEY_CODES.has(cause.code)) return { reason: "device", message: cause.message || KEY_STOP_MESSAGE };
    if (cause.kind === "auth") return { reason: "session", message: SESSION_STOP_MESSAGE };
    if (cause.status === 403 && cause.code && DEVICE_CODES.has(cause.code)) return { reason: "device", message: cause.message || DEVICE_STOP_MESSAGE };
    return { reason: "server", message: cause.message || SERVER_STOP_MESSAGE };
  }
  return { reason: "server", message: SERVER_STOP_MESSAGE };
}

const STORAGE_FULL_MESSAGE = "O servidor está sem espaço para fotos agora. As fotos continuam guardadas neste aparelho; avise o escritório.";

/** O envio de fotos parou (`RetryReason` de `photo-upload.ts`): o que isso quer dizer para o ciclo. */
export function photoStop(reason: "offline" | "session" | "device" | "storage_full" | "server"): Stop {
  if (reason === "offline") return { reason: "network", message: NETWORK_STOP_MESSAGE };
  if (reason === "session") return { reason: "session", message: SESSION_STOP_MESSAGE };
  if (reason === "device") return { reason: "device", message: DEVICE_STOP_MESSAGE };
  return { reason: "server", message: reason === "storage_full" ? STORAGE_FULL_MESSAGE : SERVER_STOP_MESSAGE };
}

/** Espera antes da próxima tentativa automática depois de `failures` falhas seguidas: dobra a cada falha, até o teto. */
export function backoffDelayMs(failures: number): number {
  if (failures <= 0) return 0;
  return Math.min(BACKOFF_BASE_MS * 2 ** (failures - 1), BACKOFF_MAX_MS);
}

const OUTCOMES: readonly string[] = ["accepted", "duplicate", "refused", "retry_later", "unsupported"];
const text = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? value : undefined);

/** A resposta do lote vem da rede: só entram as entradas com UUID e um dos resultados conhecidos; o resto é ignorado (o registro fica sem resposta e a fila espera). */
export function readResults(response: unknown): BatchResult[] {
  const list = typeof response === "object" && response !== null ? (response as { results?: unknown }).results : undefined;
  if (!Array.isArray(list)) return [];
  const results: BatchResult[] = [];
  for (const entry of list) {
    if (typeof entry !== "object" || entry === null) continue;
    const { id, outcome, code, message, details } = entry as Record<string, unknown>;
    if (typeof id !== "string" || typeof outcome !== "string" || !OUTCOMES.includes(outcome)) continue;
    const listed = Array.isArray(details) ? details.filter((item): item is string => typeof item === "string") : [];
    results.push({
      id, outcome: outcome as BatchResult["outcome"],
      ...(text(code) ? { code: text(code) } : {}), ...(text(message) ? { message: text(message) } : {}), ...(listed.length ? { details: listed } : {}),
    });
  }
  return results;
}
