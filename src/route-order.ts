/**
 * Ordem da Rota (rotas-nota-e-importacao/11). Regra pura: o servidor monta a lista das paradas do dia e esta função diz se o
 * PDV pedido é o próximo da ordem, outro PDV da Rota ou um PDV fora da Rota.
 *
 * A ordem nunca bloqueia: sair dela, ou da Rota, exige uma justificativa do Promotor e a Visita nasce "a revisar".
 * Não muda Cobertura nem Nota.
 */

export const START_JUSTIFICATION_MIN = 10;
export const START_JUSTIFICATION_MAX = 500;

/** Motivo gravado na pendência de revisão, por tipo de saída. */
export const START_REVIEW_REASONS = { out_of_order: "out_of_order", off_route: "route_deviation" } as const;

/** Por que o início de uma Visita pede justificativa. */
export type StartJustificationKind = "out_of_order" | "off_route";

export type RouteStopForOrder = {
  routeStopId: string;
  pdvId: string;
  pdvName: string;
  /** A parada já tem Visita completa. Visita incompleta não conta: o PDV continua esperado. */
  completed: boolean;
};

export type StartPlacement =
  | { kind: "in_order"; routeStopId: string }
  | { kind: "out_of_order"; routeStopId: string; expectedPdvName: string }
  | { kind: "off_route"; routeStopId: null; expectedPdvName: string | null };

/**
 * `stops` são as paradas ativas (não retiradas) da Rota do Promotor naquele dia, na ordem que o Admin definiu.
 * O PDV esperado é a primeira parada ainda sem Visita completa.
 */
export function classifyStart(pdvId: string, stops: readonly RouteStopForOrder[]): StartPlacement {
  const expected = stops.find((stop) => !stop.completed) ?? null;
  const target = stops.find((stop) => stop.pdvId === pdvId) ?? null;
  if (!target) return { kind: "off_route", routeStopId: null, expectedPdvName: expected?.pdvName ?? null };
  if (expected && expected.pdvId !== pdvId) return { kind: "out_of_order", routeStopId: target.routeStopId, expectedPdvName: expected.pdvName };
  return { kind: "in_order", routeStopId: target.routeStopId };
}

/** Mensagem da recusa 422 quando falta a justificativa. Sempre cita "justificativa": o app usa isso para abrir a janela. */
export function justificationRequiredMessage(placement: StartPlacement): string {
  const limits = `Informe uma justificativa de ${START_JUSTIFICATION_MIN} a ${START_JUSTIFICATION_MAX} caracteres.`;
  if (placement.kind === "out_of_order") return `A sequência esperada começa em ${placement.expectedPdvName}. ${limits}`;
  return `Visita fora da rota exige justificativa de ${START_JUSTIFICATION_MIN} a ${START_JUSTIFICATION_MAX} caracteres.`;
}

export const justificationLengthOk = (text: string): boolean => text.length >= START_JUSTIFICATION_MIN && text.length <= START_JUSTIFICATION_MAX;
