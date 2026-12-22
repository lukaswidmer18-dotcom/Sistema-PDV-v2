/**
 * Jornada que começou ou terminou neste aparelho e ainda não chegou ao servidor (spec fila-offline, ticket 06, parte 4). Lógica pura.
 *
 * O início e o fim da Jornada são fatos da fila (`journey-start`, `journey-finish`); neles `visitId` é o UUID da Jornada que o aparelho
 * gerou. Enquanto o servidor não confirmou, a tela mostra o que a fila diz: a Jornada que o Promotor iniciou e ainda não chegou aparece
 * aberta, e a que ele encerrou e ainda não chegou aparece encerrada. Quando o servidor confirma, o registro sai da fila e passa a valer a
 * Jornada que o servidor devolve (com o mesmo UUID).
 */
import type { Journey } from "./app-types";
import type { PendingItem } from "./promoter-drafts";
import { localDateInTimeZone } from "./visit-domain";

export type JourneyView = {
  journey: Journey | null;
  /** A Jornada mostrada só existe neste aparelho: o início ainda não chegou ao servidor. */
  startPending: boolean;
  /** O Promotor encerrou a Jornada e o encerramento ainda não chegou ao servidor. */
  finishPending: boolean;
};

/** Registro que ainda vale para a tela: o recusado de vez não descreve mais o que aconteceu (a pessoa vê o motivo em Envios). */
const counts = (item: PendingItem): boolean => !item.rejected;

const numberOrNull = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

/** A Jornada que o início guardado descreve. O dia local sai do instante do fato no fuso da Região do pacote. */
export function localJourneyOf(start: PendingItem, timeZone: string): Journey {
  const { latitude, longitude, accuracy } = start.payload;
  return {
    id: start.visitId,
    local_date: localDateInTimeZone(start.createdAt, timeZone) ?? "",
    time_zone: timeZone,
    started_at: start.createdAt,
    started_latitude: numberOrNull(latitude),
    started_longitude: numberOrNull(longitude),
    started_accuracy: numberOrNull(accuracy),
    ended_at: null,
  };
}

/**
 * A Jornada que a tela mostra: a que o servidor conhece, ou a que a fila diz ter começado, menos a que a fila diz ter terminado.
 * `serverJourney` é a última Jornada aberta lida do servidor (ou `null`).
 */
export function overlayJourney(serverJourney: Journey | null, items: readonly PendingItem[], timeZone: string): JourneyView {
  const live = items.filter(counts);
  const finishedIds = new Set(live.filter((item) => item.kind === "journey-finish").map((item) => item.visitId));
  // A Jornada que o servidor mostra aberta e que o aparelho já encerrou (o fim espera na fila) não conta mais.
  if (serverJourney && !finishedIds.has(serverJourney.id)) return { journey: serverJourney, startPending: false, finishPending: false };
  // O início guardado vale por si, mesmo quando o servidor ainda mostra outra Jornada (a de ontem, encerrada neste aparelho).
  const start = [...live].reverse().find((item) => item.kind === "journey-start") ?? null;
  if (start && !finishedIds.has(start.visitId)) return { journey: localJourneyOf(start, timeZone), startPending: true, finishPending: false };
  const finishPending = Boolean(serverJourney) || Boolean(start);
  return { journey: null, startPending: false, finishPending };
}

/** O Promotor tem o encerramento de uma Jornada na fila que ainda não chegou (qualquer Jornada, não só a mostrada). */
export const hasJourneyFinishPending = (items: readonly PendingItem[]): boolean => items.some((item) => item.kind === "journey-finish" && counts(item));

export const JOURNEY_STARTED_OFFLINE_NOTICE = "Jornada iniciada neste aparelho. O início será enviado quando houver conexão.";
export const JOURNEY_FINISHED_OFFLINE_NOTICE = "Jornada encerrada neste aparelho.";
export const JOURNEY_FINISHED_PENDING_NOTE = "A Jornada anterior foi encerrada neste aparelho; o encerramento ainda não chegou ao servidor e é enviado sozinho quando houver conexão.";
export const JOURNEY_START_PENDING_NOTE = "O início desta Jornada ainda não chegou ao servidor. Ele é enviado sozinho quando houver conexão.";

/** O servidor recusou o início da Jornada: a Jornada some da tela, e o app diz por quê em vez de deixar a pessoa trabalhar sem Jornada. */
export function startRefusalNotice(items: readonly PendingItem[], today: string, timeZone: string): string {
  // Só a recusa de hoje: a de um dia que passou continua em Envios, mas não vira alerta na Jornada de hoje.
  const refused = [...items].reverse().find((item) => item.kind === "journey-start" && item.rejected === true && localDateInTimeZone(item.createdAt, timeZone) === today);
  return refused ? `O servidor recusou o início da Jornada: ${refused.error ?? "motivo não informado"}. Veja em Envios.` : "";
}
