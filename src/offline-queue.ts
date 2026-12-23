/**
 * Fila única do Promotor (spec fila-offline, tarefa 01): um registro por fato, com UUID gerado no aparelho.
 * Este módulo é lógica pura: monta registros, decide o que a fila troca ou descarta, ordena e lê dados guardados que
 * possam estar corrompidos. Gravar e ler do disco está em `offline-queue-store.ts`; o envio é da tarefa 02.
 */

/**
 * Versão do formato do registro. O servidor aceita o formato antigo por 30 dias depois de uma mudança.
 * 2: todo registro vai assinado pela chave do Aparelho (tarefa 03). O 1 é o formato anterior à chave; esses registros continuam na fila e são
 * assinados no envio, e o servidor os aceita sem assinatura só no período de transição (`UNSIGNED_ACCEPTED_UNTIL` em `queue-signature.ts`).
 */
export const QUEUE_FORMAT_VERSION = 2;

/**
 * `journey-start`, `journey-finish` e `visit-start` são os fatos que abrem e fecham a Jornada e abrem a Visita. Neles `visitId` é o UUID da Jornada (ou da
 * Visita) que o aparelho gerou: o servidor o usa como identificador (`requestFor` em `queue-batch.ts`), e o reenvio devolve a original.
 * `stop-justification` é a Justificativa de PDV não visitado: não pertence a Visita nenhuma, então `visitId` é o UUID da própria Justificativa.
 */
export const QUEUE_KINDS = ["journey-start", "journey-finish", "visit-start", "form-record", "checklist-answer", "photo", "finish", "incomplete", "remove", "stop-justification"] as const;
export type QueueKind = (typeof QUEUE_KINDS)[number];

export const QUEUE_STATES = ["saved", "sending", "confirmed", "rejected", "problem"] as const;
/**
 * Salvo no aparelho, enviando, confirmado pelo servidor, recusado de forma definitiva ou "com problema" (o servidor falhou com erro
 * 500 vezes demais neste item: ele sai do caminho da fila, continua guardado e a pessoa pode descartá-lo).
 */
export type QueueState = (typeof QUEUE_STATES)[number];

/** Diferença medida contra o relógio do servidor no último contato (servidor menos aparelho). */
export type ClockOffset = { offsetMs: number; measuredAt: string };

export type QueueRecord = {
  /** UUID do fato, gerado no aparelho. Reenviar o mesmo UUID nunca duplica. */
  id: string;
  userId: string;
  visitId: string;
  /** Número do fato dentro da Visita, a partir de 1. O cliente numera; o servidor continua dono da ordem de gravação. */
  sequence: number;
  /** Ordem de criação neste aparelho para este usuário; é ela que manda na fila, não o relógio. */
  order: number;
  kind: QueueKind;
  state: QueueState;
  formatVersion: number;
  /** Instante do aparelho como estava, sem correção. */
  rawAt: string;
  /** Instante do aparelho mais a diferença medida contra o servidor; `null` quando ainda não houve contato. */
  correctedAt: string | null;
  /** Texto curto para a lista de envios, ex.: "Validade · Leite 1 L". */
  label: string;
  /** Conteúdo do fato. Para foto: só metadados e hash; os bytes ficam em armazenamento próprio ligado ao registro. */
  payload: Record<string, unknown>;
  attempts: number;
  /** Instante (do aparelho) da primeira falha do servidor neste item; com as tentativas, decide quando ele vira "com problema". */
  firstFailedAt?: string;
  /** Último motivo de falha em português. */
  error?: string;
  /** Identificador do item nas caixas antigas; impede converter o mesmo item duas vezes. */
  legacyId?: string;
  /**
   * Só em foto: o servidor já tem o registro dela (aceito ou duplicado em `photo-records`) e falta subir os bytes, por rota própria.
   * Foto registrada não volta ao lote; sai da fila quando os bytes chegam. Descartá-la antes disso pede a remoção do registro.
   */
  registered?: boolean;
};

export type NewRecordInput = {
  id: string;
  userId: string;
  visitId: string;
  kind: QueueKind;
  label: string;
  payload: Record<string, unknown>;
  sequence: number;
  order: number;
  now: Date;
  offset: ClockOffset | null;
  state?: QueueState;
  attempts?: number;
  error?: string;
  legacyId?: string;
};

export function stampInstant(now: Date, offset: ClockOffset | null): { rawAt: string; correctedAt: string | null } {
  return {
    rawAt: now.toISOString(),
    correctedAt: offset ? new Date(now.getTime() + offset.offsetMs).toISOString() : null,
  };
}

export function buildRecord(input: NewRecordInput): QueueRecord {
  return {
    id: input.id, userId: input.userId, visitId: input.visitId, sequence: input.sequence, order: input.order,
    kind: input.kind, state: input.state ?? "saved", formatVersion: QUEUE_FORMAT_VERSION,
    ...stampInstant(input.now, input.offset),
    label: input.label, payload: structuredClone(input.payload), attempts: input.attempts ?? 0,
    ...(input.error ? { error: input.error } : {}),
    ...(input.legacyId ? { legacyId: input.legacyId } : {}),
  };
}

/** Resultado de mudar a fila: os registros que ficam e os UUIDs que saíram (quem grava apaga também os bytes das fotos). */
export type Placement = { records: QueueRecord[]; dropped: string[] };

const CLOSING_KINDS: readonly QueueKind[] = ["finish", "incomplete"];
/**
 * Só o que nunca chegou ao servidor pode ser trocado ou apagado; o que está em envio, já confirmado ou com o registro aceito (foto) fica como está.
 * A foto é mais cautelosa: ela conta nos limites da Visita (máximo por item, uma fachada) e, se o registro chegou e a resposta do lote se perdeu,
 * o servidor guarda uma foto que o aparelho não sabe que existe. Por isso a foto salva, mesmo sem a marca de registrada, pode ter chegado; só a
 * recusa do servidor prova que não. Descartar uma foto assim deixa a remoção, que o servidor trata como duplicada se a foto nunca chegou.
 */
export const neverReachedServer = (record: Pick<QueueRecord, "kind" | "state" | "registered">): boolean => {
  if (record.registered === true) return false;
  if (record.kind === "photo") return record.state === "rejected";
  return record.state === "saved" || record.state === "rejected" || record.state === "problem";
};

type Replaceable = Pick<QueueRecord, "id" | "kind" | "visitId" | "state" | "payload" | "registered">;

/** O `record` novo toma o lugar do `candidate` já guardado (mesmo UUID, mesma pergunta do Checklist ou mesmo encerramento da Visita)? */
export function supersededBy(candidate: Replaceable, record: Replaceable): boolean {
  if (candidate.id === record.id) return true;
  if (!neverReachedServer(candidate) || candidate.visitId !== record.visitId) return false;
  if (record.kind === "checklist-answer") {
    // Sem identificador de item não há como saber que é a mesma pergunta: nada é trocado.
    const itemId = record.payload.itemId;
    return candidate.kind === "checklist-answer" && typeof itemId === "string" && itemId !== "" && candidate.payload.itemId === itemId;
  }
  // Encerrar e "não consegui concluir" são exclusivos por Visita: só um deles fica guardado.
  if (CLOSING_KINDS.includes(record.kind)) return CLOSING_KINDS.includes(candidate.kind);
  return false;
}

/** Põe o registro ao final da fila. Repetir o UUID troca o registro; responder de novo o mesmo item ou encerrar de novo troca o guardado. */
export function placeRecord(records: readonly QueueRecord[], record: QueueRecord): Placement {
  const kept = records.filter((candidate) => !supersededBy(candidate, record));
  const dropped = records.filter((candidate) => candidate.id !== record.id && supersededBy(candidate, record)).map((candidate) => candidate.id);
  return { records: [...kept, record], dropped };
}

/**
 * Apagar e refazer. Item que nunca chegou ao servidor sai da fila antes do envio; item em envio ou já confirmado fica e a
 * fila ganha um registro de remoção (criado por `removal`, que recebe o item e devolve o registro novo). A foto é diferente: o
 * registro dela sai da fila de qualquer jeito (com os bytes, que não devem mais subir) e só a remoção fica, para o servidor
 * tirar o registro que já tenha aceitado (ver `neverReachedServer`: só a foto recusada sai sem remoção).
 */
export function discardRecord(records: readonly QueueRecord[], id: string, removal: (target: QueueRecord) => QueueRecord): Placement {
  const target = records.find((record) => record.id === id);
  if (!target) return { records: [...records], dropped: [] };
  if (neverReachedServer(target)) return { records: records.filter((record) => record.id !== id), dropped: [id] };
  if (target.kind === "photo") {
    const placed = placeRecord(records.filter((record) => record.id !== id), removal(target));
    return { records: placed.records, dropped: [id, ...placed.dropped] };
  }
  return placeRecord(records, removal(target));
}

export const orderQueue = (records: readonly QueueRecord[]): QueueRecord[] => [...records].sort((a, b) => a.order - b.order);

/** O que o chip "N a enviar" mostra: tudo o que o servidor ainda não confirmou, inclusive o recusado que espera decisão. */
export const countToSend = (records: readonly QueueRecord[]): number => records.filter((record) => record.state !== "confirmed").length;

export type CorruptEntry = { id: string | null; reason: string };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isIso = (value: unknown): value is string => typeof value === "string" && value !== "" && !Number.isNaN(Date.parse(value));

/** Valida um item lido do disco. Devolve o registro (com os campos opcionais completados) ou o motivo de ele ser inválido. */
function parseRecord(value: unknown): QueueRecord | string {
  if (!isRecord(value)) return "o item guardado não é um registro";
  const { id, userId, visitId, sequence, order, kind, state, formatVersion, rawAt, correctedAt, label, payload, attempts, firstFailedAt, error, legacyId, registered } = value;
  if (typeof id !== "string" || !id) return "sem identificador";
  if (typeof userId !== "string" || !userId) return "sem usuário";
  if (typeof visitId !== "string" || !visitId) return "sem Visita";
  if (!QUEUE_KINDS.includes(kind as QueueKind)) return "tipo de registro desconhecido";
  if (!QUEUE_STATES.includes(state as QueueState)) return "estado desconhecido";
  if (!isCount(sequence) || !isCount(order)) return "sequência ou ordem inválida";
  if (!isIso(rawAt) || (correctedAt !== null && !isIso(correctedAt))) return "instante inválido";
  if (!isRecord(payload)) return "conteúdo inválido";
  return {
    id, userId, visitId, sequence, order, kind: kind as QueueKind, state: state as QueueState,
    formatVersion: isCount(formatVersion) ? formatVersion : QUEUE_FORMAT_VERSION,
    rawAt, correctedAt: correctedAt as string | null,
    label: typeof label === "string" && label ? label : "Envio guardado",
    payload,
    attempts: isCount(attempts) ? attempts : 0,
    ...(isIso(firstFailedAt) ? { firstFailedAt } : {}),
    ...(typeof error === "string" && error ? { error } : {}),
    ...(typeof legacyId === "string" && legacyId ? { legacyId } : {}),
    ...(registered === true ? { registered: true } : {}),
  };
}

/** Lê o que veio do disco: item inválido é ignorado e reportado, os outros ficam. */
export function readRecords(raw: readonly unknown[]): { records: QueueRecord[]; corrupt: CorruptEntry[] } {
  const records: QueueRecord[] = [];
  const corrupt: CorruptEntry[] = [];
  for (const entry of raw) {
    const parsed = parseRecord(entry);
    if (typeof parsed === "string") corrupt.push({ id: isRecord(entry) && typeof entry.id === "string" ? entry.id : null, reason: parsed });
    else records.push(parsed);
  }
  return { records, corrupt };
}
