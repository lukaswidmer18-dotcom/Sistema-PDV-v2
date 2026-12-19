/**
 * Relógio corrigido (spec fila-offline, tarefa 01): a cada resposta do servidor o app mede a diferença entre o relógio do
 * aparelho e o do servidor e a guarda. O registro da fila leva o instante do aparelho mais essa diferença (corrigido) e também
 * o instante bruto. Sem contato ainda, não há correção. O servidor julga pelo instante do fato; divergência grande é Sinal,
 * nunca recusa (spec revisao-e-antifraude).
 */
import type { ClockOffset } from "./offline-queue";
import { browserStorage, type StorageLike } from "./promoter-drafts";

export const CLOCK_OFFSET_KEY = "primor:clock-offset:v1";

/** O cabeçalho `Date` tem resolução de 1 s e vem truncado: o instante real do servidor está, em média, meio segundo depois. */
const HEADER_RESOLUTION_BIAS_MS = 500;
/** Resposta que demorou mais que isso (rede ruim, aba dormindo) não diz nada confiável sobre o relógio do servidor. */
const MAX_ROUND_TRIP_MS = 30_000;

/** Servidor menos aparelho, medido no ponto médio entre o envio e a chegada da resposta. */
export function measureOffset(serverDate: string | null | undefined, sentAtMs: number, receivedAtMs: number): ClockOffset | null {
  if (!serverDate || receivedAtMs < sentAtMs || receivedAtMs - sentAtMs > MAX_ROUND_TRIP_MS) return null;
  const serverMs = Date.parse(serverDate);
  if (Number.isNaN(serverMs)) return null;
  const midpoint = sentAtMs + (receivedAtMs - sentAtMs) / 2;
  return { offsetMs: serverMs + HEADER_RESOLUTION_BIAS_MS - midpoint, measuredAt: new Date(receivedAtMs).toISOString() };
}

export function saveClockOffset(storage: StorageLike, offset: ClockOffset): void {
  try { storage.setItem(CLOCK_OFFSET_KEY, JSON.stringify(offset)); } catch { /* sem espaço: segue com a última diferença guardada */ }
}

export function readClockOffset(storage: StorageLike = browserStorage()): ClockOffset | null {
  try {
    const raw = storage.getItem(CLOCK_OFFSET_KEY);
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (typeof value !== "object" || value === null) return null;
    const { offsetMs, measuredAt } = value as { offsetMs?: unknown; measuredAt?: unknown };
    if (typeof offsetMs !== "number" || !Number.isFinite(offsetMs) || typeof measuredAt !== "string" || Number.isNaN(Date.parse(measuredAt))) return null;
    return { offsetMs, measuredAt };
  } catch {
    return null;
  }
}

/** Chamado a cada resposta do servidor. Nunca falha: a requisição não pode depender de a diferença ter sido guardada. */
export function recordServerContact(headers: Headers | undefined, sentAtMs: number, receivedAtMs: number, storage?: StorageLike): void {
  try {
    const offset = measureOffset(headers?.get("date"), sentAtMs, receivedAtMs);
    if (offset) saveClockOffset(storage ?? browserStorage(), offset);
  } catch { /* o relógio corrigido é um extra; sem ele o registro leva só o instante bruto */ }
}
