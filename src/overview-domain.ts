/**
 * Resumo por perfil (spec pendencias-e-paineis, ticket 05): formato da resposta, período comparado e variação.
 * Usado pelo servidor e pela tela.
 */
import { addCalendarDays, type Period } from "./performance-domain";

export type OverviewTotals = {
  readonly planned: number;
  readonly covered: number;
  readonly coverage: number | null;
  readonly completed: number;
  readonly score: number | null;
  readonly scoredVisits: number;
};

export type OverdueFigures = { readonly count: number; readonly active: number; readonly percent: number | null };

export type OverviewRegionFigures = OverviewTotals & { readonly overdue: number; readonly activePdvs: number };
export type OverviewRegion = OverviewRegionFigures & { readonly id: string; readonly name: string };
export type OverviewOtherRegions = OverviewRegionFigures & { readonly regionCount: number };

export type Overview = {
  readonly period: Period;
  readonly previous: Period;
  readonly totals: OverviewTotals;
  readonly previousTotals: OverviewTotals;
  /** Situação de hoje: não há histórico para comparar. */
  readonly overdue: OverdueFigures;
  /** As Notas dos dois períodos foram calculadas com mais de uma versão dos pesos. */
  readonly weightsChanged: boolean;
  readonly regions: readonly OverviewRegion[];
  readonly otherRegions: OverviewOtherRegions | null;
};

export type DegustationCounts = { readonly pending: number; readonly approved: number; readonly rejected: number; readonly overdue: number };

export type DirectorateOverview = Overview & {
  readonly review: number;
  readonly annulled: number;
  readonly degustation: { readonly total: DegustationCounts; readonly regions: ReadonlyArray<DegustationCounts & { readonly name: string }> };
};

/** O mês até hoje e o mesmo número de dias logo antes dele. */
export function monthPeriods(today: string): { period: Period; previous: Period } {
  const period = { from: `${today.slice(0, 7)}-01`, to: today };
  const to = addCalendarDays(period.from, -1);
  return { period, previous: { from: addCalendarDays(to, 1 - Number(today.slice(8, 10))), to } };
}

/** Diferença contra o período anterior, com uma casa; sem dado em um dos lados não há variação. */
export function variation(current: number | null, previous: number | null): number | null {
  return current === null || previous === null ? null : Math.round((current - previous) * 10) / 10;
}

export function variationLabel(current: number | null, previous: number | null, unit: string): string {
  const change = variation(current, previous);
  if (change === null) return "Sem comparação com o período anterior";
  if (change === 0) return "Igual ao período anterior";
  return `${change > 0 ? "+" : ""}${change.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}${unit} vs. período anterior`;
}
