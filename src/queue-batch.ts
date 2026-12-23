/**
 * Lote de registros da fila do Promotor (spec fila-offline, tarefa 02), lado do servidor e sem acesso a banco.
 *
 * O lote não tem regra de negócio própria: cada registro vira a chamada da rota que já trata aquele fato (formulário,
 * resposta do Checklist, encerramento, remoção), então a validação é uma só. Este módulo monta a chamada, traduz a resposta
 * da rota no resultado do registro e garante a ordem: depois da primeira falha passageira os demais ficam para depois,
 * para o registro seguinte nunca furar a fila.
 */
export const MAX_BATCH_RECORDS = 25;
/** Maior conteúdo processado por registro (em caracteres do JSON). Acima disso o registro é recusado, sem derrubar o lote. */
export const MAX_PAYLOAD_CHARS = 64_000;
/** Maior conteúdo que vai inteiro para a cópia de uma recusa: a cópia fica no banco da Empresa, então não pode ser ilimitada. */
export const MAX_COPY_PAYLOAD_CHARS = 16_000;
/** Maior assinatura lida: a de ECDSA P-256 tem 86 caracteres em base64url; mais que isso nunca é assinatura válida. */
export const MAX_SIGNATURE_CHARS = 200;

export type BatchRecord = {
  /** UUID do fato, gerado no aparelho, em minúsculas. É a chave de idempotência. */
  id: string;
  /** Um dos tipos da fila; um tipo bem formado que o servidor não conhece (app mais novo) chega aqui e volta como "não suportado". */
  kind: string;
  visitId: string;
  formatVersion: number;
  rawAt: string;
  correctedAt: string | null;
  payload: Record<string, unknown>;
  /** Número do fato dentro da Visita, como o aparelho o numerou; entra na assinatura. Ausente quando o app não o enviou. */
  sequence?: number;
  /** Assinatura do registro pela chave do Aparelho (base64url); ausente quando o app não assinou (`queue-signature.ts` decide o que isso vale). */
  signature?: string;
  /** Defeito de formato achado ao ler o corpo: o registro é recusado só ele, e a cópia guardada não leva nada do que veio. */
  problem?: string;
};

export type BatchOutcome = {
  id: string;
  /**
   * Aceito agora, já recebido antes (o resultado original vale), recusado de vez, tente depois, ou tipo que este servidor ainda não trata
   * (`unsupported`: o app mantém o registro na fila; não é recusa e nada é guardado).
   */
  outcome: "accepted" | "duplicate" | "refused" | "retry_later" | "unsupported";
  code?: string;
  /** Motivo em português, para mostrar ao Promotor. */
  message?: string;
  /** O que falta, quando a recusa traz uma lista (por exemplo, o que impede encerrar a Visita). */
  details?: string[];
};

/** Quando o fato aconteceu, como o aparelho o mediu (bruto e corrigido): a rota do fato o usa no lugar da hora da chegada (`fact-time.ts`). */
export type BatchFact = { rawAt: string; correctedAt: string | null };
export type BatchRequest = { method: "POST" | "PATCH" | "DELETE"; path: string; body: Record<string, unknown>; recordId: string; fact?: BatchFact };
export type DispatchResult = { status: number; body: Record<string, unknown> };
export type Dispatch = (request: BatchRequest) => Promise<DispatchResult>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Identificadores que viram trecho de caminho: nada de barra, ponto ou espaço. */
const PATH_SEGMENT = /^[A-Za-z0-9_-]{1,64}$/;
const KIND_NAME = /^[a-z][a-z0-9-]{0,39}$/;
/** Instante em ISO 8601 com fuso, no formato que `toISOString()` do aparelho produz. Texto livre iria inteiro para a cópia da recusa. */
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
/** Instante plausível: ano de 2020 a 2100. Fora disso o valor não é um relógio errado, é lixo, e não serve de dia local nem de ordem. */
const MIN_INSTANT_YEAR = 2020;
const MAX_INSTANT_YEAR = 2100;
const isIso = (value: unknown): value is string => {
  if (typeof value !== "string" || !ISO_INSTANT.test(value)) return false;
  const time = Date.parse(value);
  if (Number.isNaN(time)) return false;
  const year = new Date(time).getUTCFullYear();
  return year >= MIN_INSTANT_YEAR && year <= MAX_INSTANT_YEAR;
};
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export type ParsedBatch = { ok: true; records: BatchRecord[] } | { ok: false; error: string };

/**
 * Lê o corpo do lote. A estrutura (lista de 1 a `MAX_BATCH_RECORDS` registros, cada um com UUID válido e sem repetição) é do aparelho: se
 * falhar não há como responder registro a registro e o lote todo é recusado. Qualquer outro defeito vale só para o registro, que sai
 * marcado em `problem` com valores seguros no lugar do que veio, para uma entrada ruim nunca travar os demais nem entrar na cópia.
 */
export function parseBatch(body: unknown, now: Date = new Date()): ParsedBatch {
  const list = isObject(body) ? body.records : undefined;
  if (!Array.isArray(list) || list.length === 0) return { ok: false, error: "Informe a lista de registros do lote" };
  if (list.length > MAX_BATCH_RECORDS) return { ok: false, error: `O lote aceita até ${MAX_BATCH_RECORDS} registros por vez` };
  const records: BatchRecord[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    if (!isObject(entry) || typeof entry.id !== "string" || !UUID.test(entry.id)) return { ok: false, error: "Identificador de registro inválido" };
    const id = entry.id.toLowerCase();
    if (seen.has(id)) return { ok: false, error: "Identificador de registro repetido no lote" };
    seen.add(id);
    records.push(readRecord(id, entry, now));
  }
  return { ok: true, records };
}

function readRecord(id: string, entry: Record<string, unknown>, now: Date): BatchRecord {
  const { kind, visitId, formatVersion, rawAt, correctedAt, payload, sequence, signature } = entry;
  const problems: string[] = [];
  const check = <T>(valid: boolean, value: T, fallback: T, problem: string): T => { if (!valid) problems.push(problem); return valid ? value : fallback; };
  const safeKind = check(typeof kind === "string" && KIND_NAME.test(kind), kind as string, "invalido", "Tipo de registro inválido");
  const safeVisit = check(typeof visitId === "string" && PATH_SEGMENT.test(visitId), visitId as string, "", "Registro sem Visita válida");
  const safeVersion = check(typeof formatVersion === "number" && Number.isInteger(formatVersion) && formatVersion >= 1, formatVersion as number, 0, "Versão do formato inválida");
  const safeRaw = check(isIso(rawAt), rawAt as string, now.toISOString(), "Instante do registro inválido");
  const noCorrection = correctedAt === undefined || correctedAt === null;
  const safeCorrected = check(noCorrection || isIso(correctedAt), noCorrection ? null : (correctedAt as string), null, "Instante do registro inválido");
  const payloadValid = isObject(payload) && JSON.stringify(payload).length <= MAX_PAYLOAD_CHARS;
  const safePayload = check(payloadValid, payload as Record<string, unknown>, {}, isObject(payload) ? "Conteúdo do registro grande demais" : "Conteúdo do registro inválido");
  return {
    id, kind: safeKind, visitId: safeVisit, formatVersion: safeVersion, rawAt: safeRaw, correctedAt: safeCorrected, payload: safePayload,
    ...(typeof sequence === "number" && Number.isInteger(sequence) && sequence >= 1 ? { sequence } : {}),
    ...(typeof signature === "string" && signature.length > 0 && signature.length <= MAX_SIGNATURE_CHARS ? { signature } : {}),
    ...(problems[0] ? { problem: problems[0] } : {}),
  };
}

/** A chamada da rota existente que trata este registro; `null` quando o lote ainda não sabe tratar o tipo ou o identificador não serve de caminho. */
export function requestFor(record: BatchRecord): BatchRequest | null {
  if (!PATH_SEGMENT.test(record.visitId)) return null;
  const visit = `/visits/${record.visitId}`;
  const recordId = record.id;
  switch (record.kind) {
    // Início e fim de Jornada e início de Visita: o UUID do fato (`visitId`) é o identificador da Jornada ou da Visita, então o reenvio devolve a original.
    case "journey-start": return { method: "POST", path: "/journeys", body: { ...record.payload, clientId: record.visitId }, recordId };
    case "journey-finish": return { method: "PATCH", path: `/journeys/${record.visitId}/finish`, body: record.payload, recordId };
    case "visit-start": return { method: "POST", path: "/visits", body: { ...record.payload, clientId: record.visitId }, recordId };
    // A Justificativa de PDV não visitado não pertence a uma Visita: `visitId` é o UUID dela, que a rota usa como identificador (o reenvio devolve a original).
    case "stop-justification": return { method: "POST", path: "/justifications", body: { ...record.payload, clientId: record.visitId }, recordId };
    case "form-record": return { method: "POST", path: `${visit}/form-records`, body: { ...record.payload, clientId: recordId }, recordId };
    case "checklist-answer": return { method: "POST", path: `${visit}/checklist-answers`, body: { ...record.payload, clientId: recordId }, recordId };
    case "finish": return { method: "PATCH", path: `${visit}/finish`, body: record.payload, recordId };
    case "incomplete": return { method: "PATCH", path: `${visit}/incomplete`, body: record.payload, recordId };
    // O registro da foto não leva os bytes (sobem depois, por rota própria): só os campos que a rota conhece, e o UUID do registro é o identificador da foto.
    case "photo": {
      const { photoKind, checklistItemId, sha256, byteSize, capturedAtClient } = record.payload;
      return { method: "POST", path: `${visit}/photo-records`, body: { kind: photoKind, checklistItemId, sha256, byteSize, capturedAt: capturedAtClient, clientId: recordId }, recordId };
    }
    case "remove": {
      const { targetId, targetKind } = record.payload;
      if (typeof targetId !== "string" || !PATH_SEGMENT.test(targetId)) return null;
      if (targetKind === "form-record") return { method: "DELETE", path: `${visit}/form-records/${targetId}`, body: {}, recordId };
      if (targetKind === "photo") return { method: "DELETE", path: `${visit}/photo-records/${targetId}`, body: {}, recordId };
      return null;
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
  // "Servidor ocupado" (tempo esgotado, muitas requisições) não é defeito do registro: o app espera sem contar tentativa contra ele.
  if (status === 408 || status === 429) return later("busy");
  // App velho demais para a rota: o fato já aconteceu, então o registro fica guardado até o app atualizar (nunca é recusado nem apagado).
  if (status === 426 || code === "app_outdated") return later("app_outdated");
  if (status >= 500) return later("server");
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
const NOT_SAVED = "Não foi possível guardar a recusa agora; o envio será repetido.";
/** Código de "tente depois" que não culpa o registro: a falha foi de guardar a cópia da recusa, e o app espera sem contar tentativa dele. */
export const REFUSAL_NOT_SAVED = "refusal_not_saved";

/** O que o log recebe quando um registro não pôde ser processado: só o UUID e a causa, nunca o conteúdo do registro. */
export type BatchLogEntry = { event: "queue_batch_dispatch_failed" | "queue_batch_refusal_not_saved"; recordId: string; name: string; message: string };
const logToConsole = (entry: BatchLogEntry): void => console.error(JSON.stringify(entry));
const describeCause = (cause: unknown): { name: string; message: string } =>
  cause instanceof Error ? { name: cause.name, message: cause.message.slice(0, 300) } : { name: "desconhecido", message: "erro desconhecido" };

export type RefusalCopy = { record: BatchRecord; outcome: BatchOutcome };
/** Julga o registro antes de ele ser entregue à rota: `null` deixa seguir; uma recusa para o registro ali (e entra na cópia guardada como qualquer recusa). */
export type Judge = (record: BatchRecord) => Promise<BatchOutcome | null>;

/**
 * Processa os registros um por vez, na ordem recebida. Recusa definitiva de um registro não impede os seguintes; falha
 * passageira (ou pausa da fila) deixa todos os que vêm depois para depois, sem processá-los.
 * `known` traz as recusas que o servidor já guardou: reenviar o mesmo UUID devolve o resultado original, sem processar de novo.
 * `save` guarda a cópia de cada recusa nova antes de ela ser devolvida. O app tira da fila o que o servidor recusou, então recusa que
 * não foi guardada vira "tente depois" e para a fila ali: nada some do aparelho sem cópia para o Admin, e a ordem se mantém.
 */
export async function processBatch(
  records: readonly BatchRecord[], dispatch: Dispatch, known: ReadonlyMap<string, BatchOutcome> = new Map(), save?: (copy: RefusalCopy) => Promise<void>,
  log: (entry: BatchLogEntry) => void = logToConsole, judge?: Judge,
): Promise<BatchOutcome[]> {
  const outcomes: BatchOutcome[] = [];
  let stopped = false;
  for (const record of records) {
    const original = known.get(record.id);
    if (original) { outcomes.push(original); continue; }
    if (stopped) { outcomes.push({ id: record.id, outcome: "retry_later", code: "after_failure", message: AFTER_FAILURE }); continue; }
    let outcome = await attempt(record, dispatch, log, judge);
    if (outcome.outcome === "refused" && save) {
      try { await save({ record, outcome }); }
      catch (cause) {
        log({ event: "queue_batch_refusal_not_saved", recordId: record.id, ...describeCause(cause) });
        outcome = { id: record.id, outcome: "retry_later", code: REFUSAL_NOT_SAVED, message: NOT_SAVED };
      }
    }
    if (outcome.outcome === "retry_later") stopped = true;
    outcomes.push(outcome);
  }
  return outcomes;
}

async function attempt(record: BatchRecord, dispatch: Dispatch, log: (entry: BatchLogEntry) => void, judge?: Judge): Promise<BatchOutcome> {
  if (record.problem) return { id: record.id, outcome: "refused", code: "invalid_record", message: record.problem };
  const request = requestFor(record);
  if (!request) return { id: record.id, outcome: "unsupported", code: "unsupported_record", message: UNSUPPORTED };
  try {
    const verdict = judge ? await judge(record) : null;
    if (verdict) return verdict;
    return outcomeFor(record, await dispatch({ ...request, fact: { rawAt: record.rawAt, correctedAt: record.correctedAt } }));
  } catch (cause) {
    log({ event: "queue_batch_dispatch_failed", recordId: record.id, ...describeCause(cause) });
    return { id: record.id, outcome: "retry_later", code: "server", message: FAILED_CALL };
  }
}

/** Campos de localização: o servidor só os guarda com o consentimento do Promotor, conferido pela rota que trata o registro. */
const LOCATION_KEYS: ReadonlySet<string> = new Set(["latitude", "longitude", "accuracy"]);

/**
 * O que fica guardado de um registro recusado. A cópia não passa pela rota, então nunca leva a localização (a retenção das
 * coordenadas e o consentimento não alcançam esta tabela). `full: false` (cota do dia estourada), um defeito de formato ou um conteúdo
 * grande demais guardam só o essencial para investigar, com a marca `payloadOmitted`.
 */
export function refusalCopyOf(record: BatchRecord, full: boolean): Omit<BatchRecord, "problem"> & { payloadOmitted?: true } {
  const { problem, ...rest } = record;
  if (!full || problem || JSON.stringify(record.payload).length > MAX_COPY_PAYLOAD_CHARS) return { ...rest, payload: {}, payloadOmitted: true };
  return { ...rest, payload: Object.fromEntries(Object.entries(record.payload).filter(([key]) => !LOCATION_KEYS.has(key))) };
}
