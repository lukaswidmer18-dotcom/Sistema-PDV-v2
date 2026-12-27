/** Quadro da tela de Rotas: uma linha por Promotor, uma célula por dia. Regra pura, sem tela nem banco. */
import { routeStopIsLate, routeStopStatus, type StopRow, type StopStatus, type StopVisit } from "./route-stop-status";

export type BoardRow = StopRow & { id: string; promoter_name: string; pdv_name: string; clifor: string; order_index: number };
export type BoardStop = { key: string; routeId: string; pdvId: string; order: number; pdvName: string; clifor: string; place: string; status: StopStatus; late: boolean };
export type BoardCell = { date: string; stops: BoardStop[]; routeIds: string[] };
export type BoardLine = { promoterId: string; promoterName: string; cells: BoardCell[] };

export type BoardInput = {
  rows: readonly BoardRow[];
  visits: readonly StopVisit[];
  /** AAAA-MM-DD, data local de quem olha a tela. */
  today: string;
  dates: readonly string[];
  promoters: readonly { id: string; username: string }[];
  /** Cadastro dos PDVs, para o endereço do cartão. */
  pdvs?: readonly BoardPdv[];
};

export type BoardPdv = { id: string; address?: string | null; city?: string | null };

function buildCell(date: string, rows: readonly BoardRow[], visits: readonly StopVisit[], today: string, places: ReadonlyMap<string, string>): BoardCell {
  const stops = [...rows]
    .sort((a, b) => a.order_index - b.order_index)
    .map((row) => ({
      key: `${row.id}-${row.pdv_id}`,
      routeId: row.id,
      pdvId: row.pdv_id,
      place: places.get(row.pdv_id) ?? "",
      order: row.order_index,
      pdvName: row.pdv_name,
      clifor: row.clifor,
      status: routeStopStatus(row, visits),
      late: routeStopIsLate(row, visits, today),
    }));
  return { date, stops, routeIds: [...new Set(rows.map((row) => row.id))] };
}

/** Todo Promotor da lista tem linha, mesmo sem Rota na semana; parada de quem não está na lista também aparece. */
export function buildBoard({ rows, visits, today, dates, promoters, pdvs = [] }: BoardInput): BoardLine[] {
  const places = new Map(pdvs.map((pdv) => [pdv.id, [pdv.address, pdv.city].filter(Boolean).join(" · ")]));
  const rowsByPromoter = new Map<string, BoardRow[]>();
  for (const row of rows) rowsByPromoter.set(row.promoter_id, [...(rowsByPromoter.get(row.promoter_id) ?? []), row]);
  const names = new Map<string, string>([
    ...rows.map((row) => [row.promoter_id, row.promoter_name] as const),
    ...promoters.map((promoter) => [promoter.id, promoter.username] as const),
  ]);
  return [...names]
    .sort(([, a], [, b]) => a.localeCompare(b, "pt-BR"))
    .map(([promoterId, promoterName]) => {
      const own = rowsByPromoter.get(promoterId) ?? [];
      return { promoterId, promoterName, cells: dates.map((date) => buildCell(date, own.filter((row) => row.route_date === date), visits, today, places)) };
    });
}

/** Todas as paradas de uma Rota, na ordem atual. O servidor retira da Rota o que não vier na lista nova. */
export function routeStopOrder(rows: readonly BoardRow[], routeId: string): string[] {
  return rows.filter((row) => row.id === routeId).sort((a, b) => a.order_index - b.order_index).map((row) => row.pdv_id);
}

/** Arrastar uma parada: ela passa para o lugar do alvo. Devolve null quando nada muda. */
export function moveStop(pdvIds: readonly string[], draggedId: string, targetId: string): string[] | null {
  const to = pdvIds.indexOf(targetId);
  if (draggedId === targetId || to < 0 || !pdvIds.includes(draggedId)) return null;
  const rest = pdvIds.filter((id) => id !== draggedId);
  return [...rest.slice(0, to), draggedId, ...rest.slice(to)];
}

export type AddablePdv = BoardPdv & { name: string; clifor: string; active: number; region_id: string | null };

/** Busca sem ligar para acento nem maiúscula. */
const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");

/** PDVs que o Promotor pode receber no dia: ativos, da Região dele e ainda fora da Rota; a busca vale para nome ou Clifor. */
export function pdvsToAdd<T extends AddablePdv>(pdvs: readonly T[], rows: readonly BoardRow[], target: { promoterId: string; regionId: string | null; date: string }, query: string): T[] {
  if (!target.regionId) return [];
  const taken = new Set(rows.filter((row) => row.promoter_id === target.promoterId && row.route_date === target.date).map((row) => row.pdv_id));
  const wanted = fold(query.trim());
  return pdvs.filter((pdv) => pdv.active && pdv.region_id === target.regionId && !taken.has(pdv.id) && fold(`${pdv.name} ${pdv.clifor}`).includes(wanted));
}

export type StopAddition =
  | { method: "PUT"; url: string; body: { pdvIds: string[] } }
  | { method: "POST"; url: string; body: { promoterId: string; routeDate: string; pdvIds: string[] } };

/** O PDV entra no fim da Rota do Promotor no dia, ou cria a Rota. Devolve null quando ele já está lá. */
export function planStopAddition(rows: readonly BoardRow[], { promoterId, date, pdvId }: { promoterId: string; date: string; pdvId: string }): StopAddition | null {
  const route = rows.find((row) => row.promoter_id === promoterId && row.route_date === date);
  if (!route) return { method: "POST", url: "/api/routes", body: { promoterId, routeDate: date, pdvIds: [pdvId] } };
  const current = routeStopOrder(rows, route.id);
  return current.includes(pdvId) ? null : { method: "PUT", url: `/api/routes/${route.id}/stops`, body: { pdvIds: [...current, pdvId] } };
}

/** O que a tela de Rotas lembra entre um F5 e outro (src/persisted-filters.ts). */
export type RouteFilters = { promoterId: string; activeDays: Record<string, boolean> };

export function parseStoredRouteFilters(raw: unknown): RouteFilters | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { promoterId, activeDays } = raw as Record<string, unknown>;
  if (typeof promoterId !== "string") return null;
  if (typeof activeDays !== "object" || activeDays === null) return null;
  const days = activeDays as Record<string, unknown>;
  if (![0, 1, 2, 3, 4, 5, 6].every((day) => typeof days[day] === "boolean")) return null;
  return { promoterId, activeDays: days as Record<string, boolean> };
}

/** Só de hoje em diante: o servidor recusa Rota em dia fechado. */
export function openDays<T extends { key: string }>(days: readonly T[], today: string): T[] {
  return days.filter((day) => day.key >= today);
}
