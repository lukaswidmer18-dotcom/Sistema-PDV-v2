import { VISIT_FILTER_STATUSES, type VisitFilterStatus } from "./visit-list-filters";

/** Filtros e página da tela Visitas do painel (o que se guarda entre aberturas e o que vira consulta em `GET /api/visits`). */

export const VISITS_PAGE_SIZE = 50;

export interface VisitFilterState {
  readonly from: string;
  readonly to: string;
  readonly promoterId: string;
  readonly status: VisitFilterStatus | "";
  readonly q: string;
  readonly page: number;
}

export const EMPTY_VISIT_FILTERS: VisitFilterState = { from: "", to: "", promoterId: "", status: "", q: "", page: 1 };

/** Mudar qualquer filtro volta para a página 1; trocar só a página mantém os filtros. */
export function changeVisitFilters(current: VisitFilterState, change: Partial<VisitFilterState>): VisitFilterState {
  return { ...current, ...change, page: change.page ?? 1 };
}

export const hasActiveVisitFilters = (state: VisitFilterState): boolean => Boolean(state.from || state.to || state.promoterId || state.status || state.q.trim());

export function visitFiltersProblem(state: VisitFilterState): string {
  return state.from && state.to && state.to < state.from ? "A data final não pode ser anterior à data inicial." : "";
}

export function visitsQuery(state: VisitFilterState): string {
  // `missedStops`: a tela também lista a parada de Rota encerrada sem Visita, como "Não visitada".
  const params = new URLSearchParams({ page: String(state.page), pageSize: String(VISITS_PAGE_SIZE), missedStops: "1" });
  const optional: Array<[string, string]> = [["from", state.from], ["to", state.to], ["promoterId", state.promoterId], ["status", state.status], ["q", state.q.trim()]];
  for (const [name, value] of optional) if (value) params.set(name, value);
  return `/api/visits?${params.toString()}`;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isText = (value: unknown): value is string => typeof value === "string";

/** Valida o que veio do armazenamento (que pode ter sido editado, ser de outra versão ou estar corrompido). */
export function parseStoredVisitFilters(raw: unknown): VisitFilterState | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { from, to, promoterId, status, q, page } = raw as Record<string, unknown>;
  if (!isText(from) || !isText(to) || !isText(promoterId) || !isText(status) || !isText(q)) return null;
  if ((from && !DAY.test(from)) || (to && !DAY.test(to))) return null;
  if (status && !(VISIT_FILTER_STATUSES as readonly string[]).includes(status)) return null;
  if (typeof page !== "number" || !Number.isInteger(page) || page < 1 || page > 100_000) return null;
  return { from, to, promoterId: promoterId.slice(0, 80), status: status as VisitFilterStatus | "", q: q.slice(0, 80), page };
}
