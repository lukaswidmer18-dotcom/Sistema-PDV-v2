import type { FieldRoute, FieldVisit } from "./field-package";
import { localDateInTimeZone } from "./visit-domain";

type VisitDay = Pick<FieldVisit, "started_at" | "local_date">;

/** Hoje no fuso da Região. Usa o relógio do aparelho para um pacote salvo ontem não passar por "hoje". */
export function promoterToday(timeZone: string | undefined, packageLocalDate: string, now: Date = new Date()): string {
  return (timeZone ? localDateInTimeZone(now, timeZone) : null) ?? packageLocalDate;
}

/** Dia local da Visita: o gravado pelo servidor ou, em Visitas antigas sem esse campo, o calculado a partir do início. */
export function visitLocalDate(visit: VisitDay, timeZone: string | undefined): string | null {
  if (visit.local_date) return visit.local_date;
  return timeZone ? localDateInTimeZone(visit.started_at, timeZone) : null;
}

/** PDVs com Visita no estado pedido HOJE (dia local da Região), ignorando Visitas anuladas. */
export function pdvIdsWithStatusToday(visits: readonly FieldVisit[], status: string, today: string, timeZone: string | undefined): Set<string> {
  const ids = new Set<string>();
  for (const visit of visits) {
    if (visit.status !== status || visit.annulled_at) continue;
    if (visitLocalDate(visit, timeZone) === today) ids.add(visit.pdv_id);
  }
  return ids;
}

/**
 * PDVs com Visita concluída HOJE. O pacote traz 7 dias de Visitas, então um PDV visitado ontem
 * não pode aparecer como concluído hoje nem perder o botão de iniciar.
 */
export const completedPdvIds = (visits: readonly FieldVisit[], today: string, timeZone: string | undefined): Set<string> => pdvIdsWithStatusToday(visits, "COMPLETED", today, timeZone);

export const routesForDay = (routes: readonly FieldRoute[], day: string): FieldRoute[] => routes.filter((route) => route.route_date === day);

const shiftDay = (isoDate: string, days: number): string => new Date(Date.parse(`${isoDate}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Paradas de Rotas dos 2 dias anteriores a hoje (a janela que o pacote traz, ticket 08 item 1) em que o PDV ainda não tem Visita completa
 * (nem no dia da Rota nem depois, sem contar anulada). A mais antiga primeiro, porque vence antes.
 */
export function lateRouteStops(routes: readonly FieldRoute[], visits: readonly FieldVisit[], today: string, timeZone: string | undefined): FieldRoute[] {
  // Antes de o pacote chegar não há "hoje", e calcular a partir de data vazia derrubava o app inteiro.
  if (!today) return [];
  const oldest = shiftDay(today, -2);
  const completed = visits.filter((visit) => visit.status === "COMPLETED" && !visit.annulled_at);
  return routes
    .filter((route) => route.route_date >= oldest && route.route_date < today)
    .filter((route) => !completed.some((visit) => visit.pdv_id === route.pdv_id && (visitLocalDate(visit, timeZone) ?? "") >= route.route_date))
    .sort((a, b) => a.route_date.localeCompare(b.route_date) || a.order_index - b.order_index);
}

export const formatDayMonth = (isoDate: string): string => {
  const [, month, day] = isoDate.split("-");
  return month && day ? `${day}/${month}` : isoDate;
};

/** Cartão da Rota diz que o pacote é de outro dia quando o aparelho já virou o dia desde o último download. */
export function stalePackageNotice(packageLocalDate: string | null, today: string): string {
  if (!packageLocalDate || packageLocalDate === today) return "";
  return `Rota de ${formatDayMonth(packageLocalDate)}, desatualizada: conecte para atualizar.`;
}

/**
 * Aviso, em texto neutro e sem sinal de suspeita, de que o Admin apagou uma Rota de hoje em diante do Promotor.
 * Só a data: o motivo fica com o Admin. Vazio quando não há Rota apagada.
 */
export function deletedRouteNotice(deleted: ReadonlyArray<{ routeDate: string }> | undefined, today: string): string {
  const days = [...new Set((deleted ?? []).map((item) => item.routeDate))].sort();
  if (!days.length) return "";
  const label = (day: string) => (day === today ? "de hoje" : `de ${formatDayMonth(day)}`);
  const names = days.map(label).join(" e ");
  return `${days.length === 1 ? "A Rota" : "As Rotas"} ${names} ${days.length === 1 ? "foi retirada" : "foram retiradas"} pela coordenação e ${days.length === 1 ? "não tem" : "não têm"} mais paradas. Para uma nova Rota, fale com a sua coordenação.`;
}

export type StartBlockInput = { online: boolean; activeVisitPdvName: string | null; journeyKnown: boolean; hasJourney: boolean };

/** Motivo, em texto, de o botão "Iniciar Visita" estar desabilitado; vazio quando pode iniciar. */
export function startBlockReason(input: StartBlockInput): string {
  if (input.activeVisitPdvName) return `Encerre a Visita em andamento em ${input.activeVisitPdvName} para iniciar outra.`;
  if (!input.online) return "Sem conexão: iniciar uma Visita exige internet.";
  if (input.journeyKnown && !input.hasJourney) return "Inicie a Jornada antes de abrir uma Visita.";
  return "";
}

export type RouteLoadState = "loading" | "error" | "empty" | "ready";
export function routeLoadState(input: { loading: boolean; loadError: string; routeCount: number }): RouteLoadState {
  if (input.routeCount > 0) return "ready";
  if (input.loading) return "loading";
  if (input.loadError) return "error";
  return "empty";
}

/** Mensagem curta com a rede de pendências, ex.: "3 a enviar". */
export const pendingChipLabel = (count: number): string => `${count} a enviar`;
