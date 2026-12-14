/**
 * Decisão de tela do Almoço no app do Promotor (spec acesso-e-termo, ticket 05). Pura: recebe o que a API devolveu em
 * `/api/journeys/current` e diz o que mostrar. O app só mostra horários; nunca conta horas, compara nem alerta.
 */
import type { LunchState } from "./lunch";

export type LunchPanel =
  | { kind: "hidden" }
  | { kind: "can_leave" }
  | { kind: "out"; leftAt: string }
  | { kind: "done"; leftAt: string; returnedAt: string };

export function lunchPanel(input: { enabled: boolean; hasJourney: boolean; lunch: LunchState | null }): LunchPanel {
  if (!input.enabled || !input.hasJourney) return { kind: "hidden" };
  if (!input.lunch) return { kind: "can_leave" };
  if (input.lunch.returnedAt === null) return { kind: "out", leftAt: input.lunch.leftAt };
  return { kind: "done", leftAt: input.lunch.leftAt, returnedAt: input.lunch.returnedAt };
}

/** Com o Almoço aberto, o app avisa que o retorno vem antes de encerrar a Jornada ou iniciar Visita (o servidor também recusa). */
export const LUNCH_OPEN_NOTE = "Você está em Almoço. Registre o retorno para iniciar uma Visita ou encerrar a Jornada.";
