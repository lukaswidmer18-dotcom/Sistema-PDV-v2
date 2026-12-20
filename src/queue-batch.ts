/**
 * Lote de registros da fila do Promotor (spec fila-offline, tarefa 02), lado do servidor e sem acesso a banco.
 *
 * O lote não tem regra de negócio própria: cada registro vira a chamada da rota que já trata aquele fato (formulário,
 * resposta do Checklist, encerramento, remoção), então a validação é uma só. Este módulo monta a chamada, traduz a resposta
 * da rota no resultado do registro e garante a ordem: depois da primeira falha passageira os demais ficam para depois,
 * para o registro seguinte nunca furar a fila.
 */
import { QUEUE_KINDS, type QueueKind } from "./offline-queue";

export const MAX_BATCH_RECORDS = 50;
/** Maior conteúdo aceito por registro (em caracteres do JSON): a cópia de uma recusa fica no banco da Empresa, então não pode ser ilimitada. */
export const MAX_PAYLOAD_CHARS = 64_000;

export type BatchRecord = {
  /** UUID do fato, gerado no aparelho. É a chave de idempotência. */
  id: string;
  kind: QueueKind;
  visitId: string;
  formatVersion: number;
  rawAt: string;
  correctedAt: string | null;
  payload: Record<string, unknown>;
};

export type BatchOutcome = {
  id: string;
  /** Aceito agora, já recebido antes (o resultado original vale), recusado de vez, ou tente depois. */
  outcome: "accepted" | "duplicate" | "refused" | "retry_later";
  code?: string;
  /** Motivo em português, para mostrar ao Promotor. */
  message?: string;
  /** O que falta, quando a recusa traz uma lista (por exemplo, o que impede encerrar a Visita). */
  details?: string[];
};

export type BatchRequest = { method: "POST" | "PATCH" | "DELETE"; path: string; body: Record<string, unknown>; recordId: string };
export type DispatchResult = { status: number; body: Record<string, unknown> };
export type Dispatch = (request: BatchRequest) => Promise<DispatchResult>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Identificadores que viram trecho de caminho: nada de barra, ponto ou espaço. */
const PATH_SEGMENT = /^[A-Za-z0-9_-]{1,64}$/;
const isIso = (value: unknown): value is string => typeof value === "string" && value !== "" && !Number.isNaN(Date.parse(value));
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export type ParsedBatch = { ok: true; records: BatchRecord[] } | { ok: false; error: string };

/** Lê o corpo do lote. Qualquer registro fora do formato recusa o lote inteiro: o aparelho nunca monta isso, então é defeito, não dado. */
export function parseBatch(body: unknown): ParsedBatch {
  const list = isObject(body) ? body.records : undefined;
  if (!Array.isArray(list) || list.length === 0) return { ok: false, error: "Informe a lista de registros do lote" };
  if (list.length > MAX_BATCH_RECORDS) return { ok: false, error: `O lote aceita até ${MAX_BATCH_RECORDS} registros por vez` };
  const records: BatchRecord[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    if (!isObject(entry)) return { ok: false, error: "Registro do lote inválido" };
    const { id, kind, visitId, formatVersion, rawAt, correctedAt, payload } = entry;
    if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: "Identificador de registro inválido" };
    if (seen.has(id)) return { ok: false, error: "Identificador de registro repetido no lote" };
    seen.add(id);
    if (!QUEUE_KINDS.includes(kind as QueueKind)) return { ok: false, error: "Tipo de registro desconhecido" };
    if (typeof visitId !== "string" || visitId === "") return { ok: false, error: "Registro sem Visita" };
    if (typeof formatVersion !== "number" || !Number.isInteger(formatVersion) || formatVersion < 1) return { ok: false, error: "Versão do formato inválida" };
    if (!isIso(rawAt) || (correctedAt !== undefined && correctedAt !== null && !isIso(correctedAt))) return { ok: false, error: "Instante do registro inválido" };
    if (!isObject(payload)) return { ok: false, error: "Conteúdo do registro inválido" };
    if (JSON.stringify(payload).length > MAX_PAYLOAD_CHARS) return { ok: false, error: "Conteúdo do registro grande demais" };
    records.push({ id, kind: kind as QueueKind, visitId, formatVersion, rawAt, correctedAt: typeof correctedAt === "string" ? correctedAt : null, payload });
  }
  return { ok: true, records };
}

/** A chamada da rota existente que trata este registro; `null` quando o lote ainda não sabe tratar o tipo ou o identificador não serve de caminho. */
export function requestFor(record: BatchRecord): BatchRequest | null {
  if (!PATH_SEGMENT.test(record.visitId)) return null;
  const visit = `/visits/${record.visitId}`;
  const recordId = record.id;
  switch (record.kind) {
    case "form-record": return { method: "POST", path: `${visit}/form-records`, body: { ...record.payload, clientId: recordId }, recordId };
    case "checklist-answer": return { method: "POST", path: `${visit}/checklist-answers`, body: { ...record.payload, clientId: recordId }, recordId };
    case "finish": return { method: "PATCH", path: `${visit}/finish`, body: record.payload, recordId };
    case "incomplete": return { method: "PATCH", path: `${visit}/incomplete`, body: record.payload, recordId };
    case "remove": {
      const { targetId, targetKind } = record.payload;
      if (targetKind !== "form-record" || typeof targetId !== "string" || !PATH_SEGMENT.test(targetId)) return null;
      return { method: "DELETE", path: `${visit}/form-records/${targetId}`, body: {}, recordId };
    }
    default: return null;
  }
}

/** Códigos que não dizem nada sobre o registro: a fila toda precisa esperar (login, Liberação do Aparelho, primeiro acesso). */
const PAUSE_CODES = new Set(["device_sync_only", "device_not_authorized", "password_change_required", "mfa_setup_required"]);
const text = (value: unknown): string | undefined => (typeof value === "string" && value.trim() !== "" ? value : undefined);

/** O que a resposta de uma rota quer dizer para o registro que a motivou. */
export function outcomeFor(record: BatchRecord, result: DispatchResult): BatchOutcome {
  const { status, body } = result;
  const id = record.id;
  const code = text(body.code);
  const message = text(body.error);
  if (status >= 200 && status < 300) return { id, outcome: body.duplicate === true || body.replay === true ? "duplicate" : "accepted" };
  const later = (laterCode: string): BatchOutcome => ({ id, outcome: "retry_later", code: laterCode, ...(message ? { message } : {}) });
  if (status === 401) return later("session");
  if (status === 403 && code && PAUSE_CODES.has(code)) return later(code);
  if (status === 408 || status === 429 || status >= 500) return later("server");
  if (code === "concurrent_submit") return later(code);
  // Remover o que já foi removido: o efeito pedido já aconteceu.
  if (record.kind === "remove" && code === "record_not_found") return { id, outcome: "duplicate" };
  const details = Array.isArray(body.details) ? body.details.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "") : [];
  return {
    id, outcome: "refused", code: code ?? (status === 403 ? "forbidden" : "invalid_record"),
    message: message ?? "O servidor recusou este registro.", ...(details.length ? { details } : {}),
  };
}

const AFTER_FAILURE = "Aguardando o registro anterior, que ainda não pôde ser enviado.";
const UNSUPPORTED = "Este tipo de registro ainda não é aceito pelo envio em lote.";
const FAILED_CALL = "Não foi possível processar este registro agora.";

/**
 * Processa os registros um por vez, na ordem recebida. Recusa definitiva de um registro não impede os seguintes; falha
 * passageira (ou pausa da fila) deixa todos os que vêm depois para depois, sem processá-los.
 * `known` traz as recusas que o servidor já guardou: reenviar o mesmo UUID devolve o resultado original, sem processar de novo.
 */
export async function processBatch(records: readonly BatchRecord[], dispatch: Dispatch, known: ReadonlyMap<string, BatchOutcome> = new Map()): Promise<BatchOutcome[]> {
  const outcomes: BatchOutcome[] = [];
  let stopped = false;
  for (const record of records) {
    const original = known.get(record.id);
    if (original) { outcomes.push(original); continue; }
    if (stopped) { outcomes.push({ id: record.id, outcome: "retry_later", code: "after_failure", message: AFTER_FAILURE }); continue; }
    const request = requestFor(record);
    if (!request) { outcomes.push({ id: record.id, outcome: "refused", code: "unsupported_record", message: UNSUPPORTED }); continue; }
    let outcome: BatchOutcome;
    try {
      outcome = outcomeFor(record, await dispatch(request));
    } catch {
      outcome = { id: record.id, outcome: "retry_later", code: "server", message: FAILED_CALL };
    }
    if (outcome.outcome === "retry_later") stopped = true;
    outcomes.push(outcome);
  }
  return outcomes;
}

export type RefusalCopy = { record: BatchRecord; outcome: BatchOutcome };

const NOT_SAVED = "Não foi possível guardar a recusa agora; o envio será repetido.";

/**
 * Guarda a cópia de cada recusa nova antes de devolvê-la. O app tira da fila o que o servidor recusou, então recusa que não
 * foi guardada vira "tente depois": nada some do aparelho sem cópia para o Admin investigar.
 */
export async function persistRefusals(
  records: readonly BatchRecord[], outcomes: readonly BatchOutcome[], known: ReadonlyMap<string, BatchOutcome>,
  save: (entries: RefusalCopy[]) => Promise<void>,
): Promise<BatchOutcome[]> {
  const byId = new Map(records.map((record) => [record.id, record]));
  const fresh = outcomes.flatMap((outcome) => {
    const record = byId.get(outcome.id);
    return outcome.outcome === "refused" && !known.has(outcome.id) && record ? [{ record, outcome }] : [];
  });
  if (fresh.length === 0) return [...outcomes];
  try {
    await save(fresh);
    return [...outcomes];
  } catch {
    const unsaved = new Set(fresh.map((entry) => entry.outcome.id));
    return outcomes.map((outcome): BatchOutcome => (unsaved.has(outcome.id) ? { id: outcome.id, outcome: "retry_later", code: "server", message: NOT_SAVED } : outcome));
  }
}
