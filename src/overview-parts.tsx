import { CheckCircle2, Route, Star, AlarmClock } from "lucide-react";
import { variationLabel, type Overview, type OverviewOtherRegions, type OverviewRegion } from "./overview-domain";
import "./performance-screen.css";
import "./overview.css";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { useColumnView } from "./use-column-view";
import type { Column } from "./column-view";

export const scoreLabel = (score: number | null) => (score === null ? "Sem nota" : score.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));
export const percentLabel = (value: number | null) => (value === null ? "Sem dado" : `${value.toLocaleString("pt-BR")}%`);
export const dayLabel = (day: string) => day.split("-").reverse().slice(0, 2).join("/");

export const overdueLabel = (overview: Overview) => `${overview.overdue.count} (${percentLabel(overview.overdue.percent)})`;

/** Topo do Desempenho do mês, com a variação contra o período anterior. */
export function OverviewMetrics({ overview, onOpenOverdue }: { overview: Overview; onOpenOverdue: () => void }) {
  const { totals, previousTotals, period, previous } = overview;
  const metrics = [
    { label: "Nota média", value: scoreLabel(totals.score), detail: variationLabel(totals.score, previousTotals.score, " pontos"), icon: Star },
    { label: "Cobertura da rota", value: percentLabel(totals.coverage), detail: variationLabel(totals.coverage, previousTotals.coverage, " p.p."), icon: Route },
    { label: "Visitas completas", value: totals.completed, detail: variationLabel(totals.completed, previousTotals.completed, ""), icon: CheckCircle2 },
  ];
  return (
    <>
      <p className="performance-note">
        Mês até hoje ({dayLabel(period.from)} a {dayLabel(period.to)}), comparado com {dayLabel(previous.from)} a {dayLabel(previous.to)}.
      </p>
      {overview.weightsChanged ? (
        <p className="overview-warning" role="note">Os pesos da Nota mudaram entre os períodos comparados: a variação da Nota média mistura as duas regras.</p>
      ) : null}
      <div className="performance-metrics overview-metrics">
        {metrics.map((metric) => {
          const Icon = metric.icon;
          return <article className="performance-metric" key={metric.label}><Icon size={22} /><span>{metric.label}</span><strong>{metric.value}</strong><small>{metric.detail}</small></article>;
        })}
        <button type="button" className="performance-metric overview-metric-button" onClick={onOpenOverdue}>
          <AlarmClock size={22} /><span>PDVs em atraso</span><strong>{overview.overdue.count}</strong>
          <small>{percentLabel(overview.overdue.percent)} dos {overview.overdue.active} PDVs ativos, hoje</small>
        </button>
      </div>
    </>
  );
}

type RegionLine = Omit<OverviewRegion, "id">;

const REGION_COLUMNS: readonly Column<RegionLine>[] = [
  { key: "name", label: "Região", kind: "text", value: (row) => row.name },
  { key: "score", label: "Nota média", kind: "number", value: (row) => (row.score === null ? null : Math.round(row.score * 10) / 10) },
  { key: "coverage", label: "Cobertura", kind: "number", value: (row) => row.coverage },
  { key: "completed", label: "Visitas completas", kind: "number", value: (row) => row.completed },
  { key: "overdue", label: "PDVs em atraso", kind: "number", value: (row) => row.overdue },
];

export function RegionTable({ regions, otherRegions, note }: { regions: readonly OverviewRegion[]; otherRegions: OverviewOtherRegions | null; note?: string }) {
  const rows = [...regions, ...(otherRegions ? [{ ...otherRegions, id: "others", name: `Outras Regiões (${otherRegions.regionCount})` }] : [])];
  const view = useColumnView(rows, REGION_COLUMNS);
  return (
    <section className="performance-panel">
      <div className="performance-panel-head"><div><p className="eyebrow">Regiões</p><h2>Por Região</h2></div></div>
      {rows.length ? (
        <div className="performance-table-wrap">
          <table>
            <ColumnHead columns={REGION_COLUMNS} state={view.state} onFilter={view.setFilter} onSort={view.toggleSort} />
            <tbody>
              {!view.rows.length && view.active ? <ColumnEmptyRow span={REGION_COLUMNS.length} active onClear={view.clear} message="" /> : null}
              {view.rows.map((row) => (
                <tr key={row.id}>
                  <td><strong>{row.name}</strong></td>
                  <td>{scoreLabel(row.score)}</td>
                  <td>{percentLabel(row.coverage)}{row.planned ? <small> {row.covered}/{row.planned}</small> : null}</td>
                  <td>{row.completed}</td>
                  <td>{row.overdue}<small> de {row.activePdvs}</small></td>
                </tr>
              ))}
            </tbody>
          </table>
          <TableFooter label="Páginas de Regiões" active={view.active} onClear={view.clear} page={view.page} hasMore={view.hasMore} loading={false} onPage={view.goToPage} />
        </div>
      ) : (
        <p className="performance-empty">Nenhuma Região para mostrar sozinha neste período. Os números entram no total da Empresa.</p>
      )}
      <p className="performance-note">
        Cobertura da Região = paradas com Visita completa ÷ paradas encerradas, somando todos os Promotores. Por isso ela pode ser diferente da média das
        coberturas de cada um.
        {note}
      </p>
    </section>
  );
}
