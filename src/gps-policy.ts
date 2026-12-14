/**
 * Política "Início e fim da Jornada no painel" (chave `journey_times` da Empresa, migration 0039). Pura: recebe as linhas que o
 * servidor já leu e tira delas o horário de início e de fim da Jornada quando a chave está desligada. O registro no banco não muda.
 */
import type { HistoryRow, LiveRow } from "./gps-points";

/** Ao vivo: o horário em que a Jornada começou deixa de ir ao painel. */
export function hideJourneyStartInLive(rows: readonly LiveRow[]): LiveRow[] {
  return rows.map((row) => ({ ...row, journey_started_at: null }));
}

/** Histórico: os eventos "Início da Jornada" e "Fim da Jornada" saem; o "Fim da Visita" continua. */
export function hideJourneyEventsInHistory(rows: readonly HistoryRow[]): HistoryRow[] {
  return rows.filter((row) => row.event_type !== "journey_start" && row.event_type !== "journey_end");
}
