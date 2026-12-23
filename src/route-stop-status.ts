/** Situação de cada parada da Rota na tela de Rotas. Regra pura, sem tela nem banco. */

export type StopRow = { route_stop_id?: string | null; route_date: string; promoter_id: string; pdv_id: string };
export type StopVisit = {
  pdv_id: string;
  status: string;
  started_at: string;
  promoter_id?: string | null;
  route_stop_id?: string | null;
  local_date?: string | null;
  annulled_at?: string | null;
};

export type StopStatus = "Pendente" | "Em atendimento" | "Atendido" | "Não atendido";

/**
 * A Visita pertence à parada quando guarda o `route_stop_id` dela. Visita antiga, sem esse vínculo, só vale se for do mesmo
 * Promotor, no mesmo PDV e no mesmo dia da Rota. Visita anulada não conta. A lista vem da mais recente para a mais antiga.
 */
export function visitForStop(row: StopRow, visits: readonly StopVisit[]): StopVisit | undefined {
  return visits.find((visit) => {
    if (visit.annulled_at) return false;
    if (visit.route_stop_id) return Boolean(row.route_stop_id) && visit.route_stop_id === row.route_stop_id;
    return visit.pdv_id === row.pdv_id && visit.promoter_id === row.promoter_id && Boolean(visit.local_date) && visit.local_date === row.route_date;
  });
}

export function routeStopStatus(row: StopRow, visits: readonly StopVisit[]): StopStatus {
  const visit = visitForStop(row, visits);
  if (!visit) return "Pendente";
  if (visit.status === "COMPLETED") return "Atendido";
  if (visit.status === "IN_PROGRESS") return "Em atendimento";
  return "Não atendido";
}

/**
 * Parada de um dia que já passou (`today` é AAAA-MM-DD, data local de quem olha a tela) e que não foi encerrada: sem Visita
 * ou com a Visita ainda em andamento. É um aviso a mais ao lado da situação, que não muda; Atendido e Não atendido nunca atrasam.
 */
export function routeStopIsLate(row: StopRow, visits: readonly StopVisit[], today: string): boolean {
  const status = routeStopStatus(row, visits);
  return (status === "Pendente" || status === "Em atendimento") && row.route_date < today;
}
