/**
 * Instante do fato (spec fila-offline, tarefa 06). O servidor julga um registro da fila pelo momento em que o fato aconteceu, não pelo da
 * chegada: usa o instante do aparelho corrigido pelo relógio do servidor e guarda também o bruto e o de recebimento. Lógica pura.
 *
 * Instante no futuro, relógio muito divergente e envio com muito atraso são só marcas: o registro é sempre aceito. O peso de cada marca
 * é da spec `revisao-e-antifraude`. Os limites abaixo são iniciais e ajustáveis depois da medição em aparelho (ticket 17).
 */
import { normalizeDbTimestamp, toDbTimestamp } from "./scheduled-time";

/** Folga do relógio: um fato até este tanto à frente do recebimento ainda vale como "agora" (relógio do servidor e do aparelho nunca coincidem). */
export const FUTURE_TOLERANCE_MS = 5 * 60_000;
/** Diferença entre o instante corrigido e o bruto a partir da qual o relógio do aparelho conta como muito errado. */
export const CLOCK_DIVERGENCE_MS = 10 * 60_000;
/** Atraso entre o fato e a chegada a partir do qual o envio conta como "com muito atraso" (o pacote do dia vale 2 dias). */
export const LATE_DELIVERY_MS = 48 * 60 * 60_000;

export type FactMark = "future" | "divergent" | "late";

export type FactInstant = {
  /** Quando o fato aconteceu: o corrigido, ou o bruto quando o aparelho ainda não tinha medido o relógio do servidor; nunca depois do recebimento. */
  at: Date;
  rawAt: Date;
  receivedAt: Date;
  marks: FactMark[];
  /** O instante veio do lote da fila (assinado, pela chamada interna do Worker), não de um pedido direto do cliente. */
  fromQueue: boolean;
};

export type FactInput = { rawAt: string; correctedAt?: string | null };

export function resolveFactInstant(input: FactInput, receivedAt: Date): FactInstant {
  const rawAt = new Date(input.rawAt);
  const corrected = input.correctedAt ? new Date(input.correctedAt) : null;
  const claimed = corrected ?? rawAt;
  const marks: FactMark[] = [];
  const future = claimed.getTime() - receivedAt.getTime() > FUTURE_TOLERANCE_MS;
  if (future) marks.push("future");
  // Fato no futuro é marcado e contido na chegada: um relógio adiantado não muda o dia da Jornada nem empurra o fato para amanhã. O bruto fica como veio.
  const at = future ? receivedAt : claimed;
  if (corrected && Math.abs(corrected.getTime() - rawAt.getTime()) > CLOCK_DIVERGENCE_MS) marks.push("divergent");
  if (receivedAt.getTime() - at.getTime() > LATE_DELIVERY_MS) marks.push("late");
  return { at, rawAt, receivedAt, marks, fromQueue: true };
}

/** O instante de um pedido que não veio da fila: o fato é a própria chegada, sem marca. */
export function arrivalInstant(now: Date): FactInstant {
  return { at: now, rawAt: now, receivedAt: now, marks: [], fromQueue: false };
}

/** As marcas como o banco as guarda (lista em JSON); `null` quando não há nenhuma. */
export const marksColumn = (fact: FactInstant): string | null => (fact.marks.length ? JSON.stringify(fact.marks) : null);

/** Os três instantes no formato "AAAA-MM-DD HH:MM:SS" (UTC) das colunas de Jornada e Visita. */
export function dbInstants(fact: FactInstant): { at: string; rawAt: string; receivedAt: string } {
  return { at: toDbTimestamp(fact.at), rawAt: toDbTimestamp(fact.rawAt), receivedAt: toDbTimestamp(fact.receivedAt) };
}

const HEADER_SECRET = "x-fact-secret";
export const FACT_HEADERS = { secret: HEADER_SECRET, rawAt: "x-fact-raw-at", correctedAt: "x-fact-corrected-at" } as const;

/**
 * Instantes de um encerramento: o fato, mas nunca antes do início (relógio do aparelho atrasado não pode dar duração negativa).
 * O instante bruto e o de recebimento ficam como vieram. `startedAt` está no formato do banco.
 */
export function closingInstants(fact: FactInstant, startedAt: string): { at: string; rawAt: string; receivedAt: string; marks: string | null } {
  const instants = dbInstants(fact);
  const start = normalizeDbTimestamp(startedAt) ?? startedAt;
  return { ...instants, at: instants.at < start ? start : instants.at, marks: marksColumn(fact) };
}
