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

export type StopStatus = "Pendente" | "Em atendimento" | "Atendido" | "Não atendido" | "Atrasado";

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

/**
 * `today` (AAAA-MM-DD, data local de quem olha a tela) liga a regra do dia que passou: parada de dia anterior que não foi
 * encerrada (sem Visita, ou com a Visita ainda em andamento) é "Atrasado", não "Pendente" nem "Em atendimento". O que já foi
 * encerrado (Atendido, Não atendido) mantém a situação. Sem `today` vale a regra de antes.
 */
export function routeStopStatus(row: StopRow, visits: readonly StopVisit[], today?: string): StopStatus {
  const visit = visitForStop(row, visits);
  const status = !visit ? "Pendente" : visit.status === "COMPLETED" ? "Atendido" : visit.status === "IN_PROGRESS" ? "Em atendimento" : "Não atendido";
  const open = status === "Pendente" || status === "Em atendimento";
  return open && today !== undefined && row.route_date < today ? "Atrasado" : status;
}
