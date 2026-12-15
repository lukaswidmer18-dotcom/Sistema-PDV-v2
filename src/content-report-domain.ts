/**
 * Filtros comuns da área Conteúdo do painel (spec conteudo-do-painel, ticket 01).
 * Módulo puro, usado pelo servidor (valida o que chega) e pela tela (monta e lê o endereço).
 */
import { isRealCalendarDate } from "./visit-domain";

export const CONTENT_PAGE_SIZE = 50;
export const CONTENT_MAX_MONTHS = 12;
export const CONTENT_MAX_PAGE = 10_000;
export const CONTENT_QUERY_MAX = 80;

export type ContentView = "promoters" | "pdvs" | "visits";
/** "all" conta Visitas completas e incompletas; "completed" só as completas. */
export type ContentSituation = "all" | "completed";
export type SortDirection = "asc" | "desc";

export type ContentFilters<V extends string = ContentView> = {
  from: string;
  to: string;
  regionId: string | null;
  promoterId: string | null;
  pdvId: string | null;
  /** Produto (só nos relatórios que o usam). */
  productId: string | null;
  /** Busca por nome ou Clifor do PDV. */
  pdvQuery: string;
  situation: ContentSituation;
  view: V;
  sort: string;
  dir: SortDirection;
  page: number;
};

/** Colunas ordenáveis de cada visão do relatório de Caixas abertas. A primeira é o padrão. */
export const BOXES_SORTS: Record<ContentView, { default: string; dir: SortDirection; keys: readonly string[] }> = {
  // Sem ordenação "melhores e piores" por padrão (ADR 0007): o padrão é o nome.
  promoters: { default: "name", dir: "asc", keys: ["name", "boxes", "visits"] },
  pdvs: { default: "name", dir: "asc", keys: ["name", "clifor", "boxes", "visits"] },
  visits: { default: "day", dir: "desc", keys: ["day", "promoter", "pdv", "situation", "boxes"] },
};

export type ViewSorts = { default: string; dir: SortDirection; keys: readonly string[] };
/** O que cada relatório define: a visão de abertura e as colunas ordenáveis de cada visão. */
export type ReportSpec<V extends string> = { defaultView: V; views: Readonly<Record<V, ViewSorts>> };
export const BOXES_SPEC: ReportSpec<ContentView> = { defaultView: "promoters", views: BOXES_SORTS };

export type FiltersResult<V extends string = ContentView> = { ok: true; value: ContentFilters<V> } | { ok: false; error: string };
type RawQuery = Readonly<Record<string, string | undefined>>;

function utcDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day!));
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Soma dias a uma data AAAA-MM-DD. */
export function shiftDay(value: string, days: number): string {
  const date = utcDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDate(date);
}

/** Soma meses a uma data; dia que não existe no mês de destino cai no último dia dele (31/01 + 1 mês = 28/02). */
export function addMonths(value: string, months: number): string {
  const date = utcDate(value);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return isoDate(date);
}

export type PeriodShortcut = "today" | "yesterday" | "last7" | "month" | "previousMonth";

export const PERIOD_SHORTCUTS: ReadonlyArray<{ key: PeriodShortcut; label: string }> = [
  { key: "today", label: "Hoje" },
  { key: "yesterday", label: "Ontem" },
  { key: "last7", label: "7 dias" },
  { key: "month", label: "Mês corrente" },
  { key: "previousMonth", label: "Mês anterior" },
];

/** Período de cada atalho, a partir do dia de hoje (AAAA-MM-DD). O padrão da área é "month". */
export function periodForShortcut(shortcut: PeriodShortcut, today: string): { from: string; to: string } {
  const monthStart = `${today.slice(0, 7)}-01`;
  switch (shortcut) {
    case "today": return { from: today, to: today };
    case "yesterday": { const day = shiftDay(today, -1); return { from: day, to: day }; }
    case "last7": return { from: shiftDay(today, -6), to: today };
    case "month": return { from: monthStart, to: today };
    case "previousMonth": return { from: addMonths(monthStart, -1), to: shiftDay(monthStart, -1) };
  }
}

/** Atalho que o período representa, ou null quando é um intervalo livre. */
export function shortcutOfPeriod(from: string, to: string, today: string): PeriodShortcut | null {
  return PERIOD_SHORTCUTS.find((item) => {
    const period = periodForShortcut(item.key, today);
    return period.from === from && period.to === to;
  })?.key ?? null;
}

/** Mensagem em português quando o período não vale; null quando vale. Até 12 meses, datas reais, início não depois do fim. */
export function periodProblem(from: string, to: string): string | null {
  if (!isRealCalendarDate(from) || !isRealCalendarDate(to)) return "Informe datas reais no formato dia/mês/ano.";
  if (from > to) return "A data inicial não pode ser depois da data final.";
  if (to >= addMonths(from, CONTENT_MAX_MONTHS)) return "O período pode ter no máximo 12 meses, porque fotos e posições expiram aos 12 meses.";
  return null;
}

function parsePage(raw: string | undefined): number | null {
  if (raw === undefined || raw === "") return 1;
  const page = Number(raw);
  return Number.isInteger(page) && page >= 1 && page <= CONTENT_MAX_PAGE ? page : null;
}

/** Valida os filtros que chegam no endereço. `today` é o dia local da Empresa (padrão do período: mês corrente). */
export function parseReportFilters<V extends string>(query: RawQuery, today: string, spec: ReportSpec<V>): FiltersResult<V> {
  const fallback = periodForShortcut("month", today);
  const from = query.from?.trim() || fallback.from;
  const to = query.to?.trim() || fallback.to;
  const problem = periodProblem(from, to);
  if (problem) return { ok: false, error: problem };
  const situation = query.situation ?? "all";
  if (situation !== "all" && situation !== "completed") return { ok: false, error: "Situação da Visita inválida." };
  const requestedView = query.view ?? spec.defaultView;
  if (!Object.hasOwn(spec.views, requestedView)) return { ok: false, error: "Visão do relatório inválida." };
  const view = requestedView as V;
  const sorts = spec.views[view];
  const sort = query.sort || sorts.default;
  if (!sorts.keys.includes(sort)) return { ok: false, error: "Coluna de ordenação inválida." };
  const dir = query.dir ?? (sort === sorts.default ? sorts.dir : "asc");
  if (dir !== "asc" && dir !== "desc") return { ok: false, error: "Direção de ordenação inválida." };
  const page = parsePage(query.page);
  if (page === null) return { ok: false, error: "Página inválida." };
  const pdvQuery = (query.q ?? "").trim();
  if (pdvQuery.length > CONTENT_QUERY_MAX) return { ok: false, error: `A busca de PDV aceita até ${CONTENT_QUERY_MAX} caracteres.` };
  return {
    ok: true,
    value: {
      from, to, regionId: query.regionId || null, promoterId: query.promoterId || null, pdvId: query.pdvId || null,
      productId: query.productId || null, pdvQuery, situation, view, sort, dir, page,
    },
  };
}

/** Filtros de Caixas abertas (visão de abertura: por Promotor). */
export function parseContentFilters(query: RawQuery, today: string, defaultView: ContentView = "promoters"): FiltersResult {
  return parseReportFilters(query, today, { ...BOXES_SPEC, defaultView });
}

/** Endereço dos filtros: só o que difere do padrão da visão, para o link ficar curto. */
export function reportSearchParams<V extends string>(filters: ContentFilters<V>, today: string, spec: ReportSpec<V>): URLSearchParams {
  const params = new URLSearchParams();
  const month = periodForShortcut("month", today);
  if (filters.from !== month.from || filters.to !== month.to) { params.set("from", filters.from); params.set("to", filters.to); }
  if (filters.regionId) params.set("regionId", filters.regionId);
  if (filters.promoterId) params.set("promoterId", filters.promoterId);
  if (filters.pdvId) params.set("pdvId", filters.pdvId);
  if (filters.productId) params.set("productId", filters.productId);
  if (filters.pdvQuery) params.set("q", filters.pdvQuery);
  if (filters.situation !== "all") params.set("situation", filters.situation);
  if (filters.view !== spec.defaultView) params.set("view", filters.view);
  const sorts = spec.views[filters.view];
  if (filters.sort !== sorts.default || filters.dir !== sorts.dir) { params.set("sort", filters.sort); params.set("dir", filters.dir); }
  if (filters.page > 1) params.set("page", String(filters.page));
  return params;
}

export function contentSearchParams(filters: ContentFilters, today: string): URLSearchParams {
  return reportSearchParams(filters, today, BOXES_SPEC);
}

/** Texto do aviso "dados até hh:mm" a partir do instante da consulta. */
export function dataUntilText(generatedAt: string, timeZone?: string): string {
  const date = new Date(generatedAt);
  if (Number.isNaN(date.getTime())) return "";
  const time = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false, ...(timeZone ? { timeZone } : {}) }).format(date);
  return `dados até ${time}`;
}
