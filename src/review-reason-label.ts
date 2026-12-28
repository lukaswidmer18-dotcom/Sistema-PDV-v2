/** Nome em português do motivo de uma marca de revisão (`visit_review_flags.reason`). Motivo desconhecido aparece como veio. */
const LABELS: Readonly<Record<string, string>> = {
  route_deviation: "Desvio da Rota",
  out_of_order: "Fora de ordem",
  incomplete_without_facade: "Visita incompleta sem foto da fachada",
  closed_by_system: "Visita esquecida, encerrada pelo sistema",
  closed_by_admin: "Encerrada pelo Admin",
  annulled: "Visita anulada",
  before_facade: "Registro anterior à foto da fachada",
  duplicate_visit: "Segunda Visita completa recusada (duplicada)",
};

export const reviewReasonLabel = (reason: string): string => LABELS[reason] ?? reason;
