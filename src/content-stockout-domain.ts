/**
 * Relatório de Ruptura da área Conteúdo (spec conteudo-do-painel, ticket 03).
 * Módulo puro, usado pelo servidor e pela tela: filtros, colunas ordenáveis, as parcelas da proporção e a observação.
 *
 * Não há quantidade: "em Ruptura" é o Produto listado pelo Promotor.
 */
import { parseReportFilters, reportSearchParams, type ContentFilters, type FiltersResult, type ReportSpec } from "./content-report-domain";

export type StockoutView = "products" | "pdvs" | "regions" | "records";

/** Colunas ordenáveis de cada visão. A primeira é o padrão: por nome, ou pela Visita mais recente na lista. */
export const STOCKOUT_SORTS: Record<StockoutView, { default: string; dir: "asc" | "desc"; keys: readonly string[] }> = {
  products: { default: "name", dir: "asc", keys: ["name", "visits", "pdvs"] },
  pdvs: { default: "name", dir: "asc", keys: ["name", "clifor", "visits", "products"] },
  regions: { default: "name", dir: "asc", keys: ["name", "visits", "pdvs", "products"] },
  records: { default: "day", dir: "desc", keys: ["day", "pdv", "region", "promoter"] },
};

export const STOCKOUT_SPEC: ReportSpec<StockoutView> = { defaultView: "products", views: STOCKOUT_SORTS };

export type StockoutFilters = ContentFilters<StockoutView>;

export function parseStockoutFilters(query: Readonly<Record<string, string | undefined>>, today: string): FiltersResult<StockoutView> {
  return parseReportFilters(query, today, STOCKOUT_SPEC);
}

export function stockoutSearchParams(filters: StockoutFilters, today: string): URLSearchParams {
  return reportSearchParams(filters, today, STOCKOUT_SPEC);
}

/** Os três grupos de Visitas completas. Uma Visita está em um só deles. */
export type StockoutGroups = { withStockout: number; allAvailable: number; noRecord: number };

/**
 * Percentuais inteiros que somam 100 (maiores restos). Grupo sem Visita fica em 0; sem nenhuma Visita, os três ficam em 0.
 */
export function stockoutShares(groups: StockoutGroups): StockoutGroups {
  const counts = [groups.withStockout, groups.allAvailable, groups.noRecord];
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (!total) return { withStockout: 0, allAvailable: 0, noRecord: 0 };
  const floors = counts.map((count) => Math.floor((count * 100) / total));
  const leftover = 100 - floors.reduce((sum, value) => sum + value, 0);
  // Resto em inteiros, para não depender de arredondamento de ponto flutuante; empate segue a ordem dos grupos.
  const byRemainder = counts.map((count, index) => ({ index, remainder: (count * 100) % total }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  const extra = new Set(byRemainder.slice(0, leftover).map((item) => item.index));
  const [withStockout, allAvailable, noRecord] = floors.map((value, index) => value + (extra.has(index) ? 1 : 0));
  return { withStockout: withStockout!, allAvailable: allAvailable!, noRecord: noRecord! };
}

/**
 * Observação de uma Visita, com cada texto escrito uma vez. Vai sem nome de Produto quando o mesmo texto vale para todos os
 * Produtos listados; senão cada texto diz a quais Produtos pertence.
 */
export function observationSummary(entries: ReadonlyArray<{ product: string; observation: string }>): string {
  const byText = new Map<string, string[]>();
  for (const entry of entries) {
    const text = entry.observation.trim();
    if (text) byText.set(text, [...(byText.get(text) ?? []), entry.product]);
  }
  const grouped = [...byText];
  if (grouped.length === 1 && grouped[0]![1].length === entries.length) return grouped[0]![0];
  return grouped.map(([text, products]) => `${products.join(", ")}: ${text}`).join(" · ");
}
