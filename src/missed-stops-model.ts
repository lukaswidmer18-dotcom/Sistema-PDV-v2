/**
 * Parada de Rota encerrada e sem Visita, mostrada na tela Visitas como "Não visitada" (pendencias-e-paineis, ticket 15).
 * É calculada na leitura: não existe linha em `visits`, por isso não tem detalhe nem ação.
 */

export type JustificationState = "PENDING" | "APPROVED" | "REJECTED";

export type MissedStopRow = {
  readonly id: string;
  readonly missed_stop: true;
  readonly status: "NOT_ATTENDED";
  /** Dia da Rota, AAAA-MM-DD. */
  readonly local_date: string;
  readonly started_at: null;
  readonly completed_at: null;
  readonly pdv_id: string;
  readonly pdv_name: string;
  readonly clifor: string;
  readonly promoter_id: string;
  readonly promoter_name: string;
  readonly justification_state: JustificationState | null;
  readonly justification_text: string | null;
};

type Dated = { readonly local_date?: unknown; readonly started_at?: unknown };

const dayOf = (row: Dated): string => String(row.local_date ?? row.started_at ?? "").slice(0, 10);

/** Visitas e paradas numa lista só, do dia mais novo para o mais antigo. No mesmo dia a ordem de entrada vale: Visitas antes. */
export function mergeByDay<V extends Dated, S extends Dated>(visits: readonly V[], stops: readonly S[]): Array<V | S> {
  return [...visits, ...stops].sort((a, b) => dayOf(b).localeCompare(dayOf(a)));
}

/** Dia mais antigo da lista, ou vazio. */
export const oldestDay = (rows: readonly Dated[]): string => rows.map(dayOf).sort()[0] ?? "";

export const isMissedStop = (row: object): row is MissedStopRow => "missed_stop" in row && row.missed_stop === true;

export const routeDayLabel = (day: string): string => `Rota de ${day.split("-").reverse().join("/")}`;

const STATE_LABEL: Record<JustificationState, string> = { PENDING: "aguardando decisão", APPROVED: "aprovada", REJECTED: "reprovada" };

export function missedStopReason(row: MissedStopRow): string {
  return row.justification_state ? `${row.justification_text} (${STATE_LABEL[row.justification_state]})` : "Sem justificativa";
}
