/**
 * Relatório de Preço da área Conteúdo (spec conteudo-do-painel, ticket 04).
 * Módulo puro, usado pelo servidor e pela tela: filtros, colunas ordenáveis, a situação do preço e a diferença percentual.
 *
 * A faixa é a mesma do Pilar de Preço da Nota de Execução Perfeita: não há segunda definição.
 */
import { parseReportFilters, reportSearchParams, type ContentFilters, type ReportSpec } from "./content-report-domain";
import { PRICE_TOLERANCE_PERCENT } from "./execution-score";

export type PriceView = "products" | "pdvs" | "records";
/** "none" é o Produto sem preço sugerido: fica fora da contagem dentro/fora da faixa. */
export type PriceBand = "within" | "above" | "below" | "none";
export type PriceChoice = "all" | PriceBand;

export const PRICE_CHOICES: readonly PriceChoice[] = ["all", "within", "above", "below", "none"];

export const PRICE_BAND_LABELS: Record<PriceBand, string> = {
  within: `Dentro de ±${PRICE_TOLERANCE_PERCENT}%`,
  above: "Acima da faixa",
  below: "Abaixo da faixa",
  none: "Sem preço sugerido",
};

const COUNT_SORTS = ["within", "outside", "above", "below", "none"] as const;

/** Colunas ordenáveis de cada visão. A primeira é o padrão: por nome, ou pela Visita mais recente na lista. */
export const PRICE_SORTS: Record<PriceView, { default: string; dir: "asc" | "desc"; keys: readonly string[] }> = {
  products: { default: "name", dir: "asc", keys: ["name", ...COUNT_SORTS] },
  pdvs: { default: "name", dir: "asc", keys: ["name", "clifor", ...COUNT_SORTS] },
  records: { default: "day", dir: "desc", keys: ["day", "product", "pdv", "observed", "suggested", "difference", "band", "promoter"] },
};

export const PRICE_SPEC: ReportSpec<PriceView> = { defaultView: "products", views: PRICE_SORTS };

export type PriceFilters = ContentFilters<PriceView> & { price: PriceChoice };
export type PriceFiltersResult = { ok: true; value: PriceFilters } | { ok: false; error: string };

export function parsePriceFilters(query: Readonly<Record<string, string | undefined>>, today: string): PriceFiltersResult {
  const common = parseReportFilters(query, today, PRICE_SPEC);
  if (!common.ok) return common;
  const price = query.price ?? "all";
  if (!PRICE_CHOICES.includes(price as PriceChoice)) return { ok: false, error: "Situação do preço inválida." };
  return { ok: true, value: { ...common.value, price: price as PriceChoice } };
}

/** Endereço dos filtros de Preço: só o que difere do padrão. */
export function priceSearchParams(filters: PriceFilters, today: string): URLSearchParams {
  const params = reportSearchParams(filters, today, PRICE_SPEC);
  if (filters.price !== "all") params.set("price", filters.price);
  return params;
}

/**
 * Quanto `value` está acima (+) ou abaixo (−) de `base`, em %, com uma casa e contas em centavos. Sem base, null.
 * O que passa da faixa por menos que o arredondamento sobe uma casa, para não aparecer como "5,0%" fora da faixa.
 */
export function priceDifferencePercent(value: number | null, base: number | null): number | null {
  if (value === null || base === null) return null;
  const baseCents = Math.round(base * 100);
  if (!(baseCents > 0)) return null;
  const difference = Math.round(value * 100) - baseCents;
  const tenths = (Math.abs(difference) * 1000) / baseCents;
  const limit = PRICE_TOLERANCE_PERCENT * 10;
  const shown = tenths > limit ? Math.max(Math.round(tenths), limit + 1) : Math.round(tenths);
  return (Math.sign(difference) * shown) / 10;
}
