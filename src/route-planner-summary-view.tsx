import { formatCents, formatKm, formatLitres } from "./route-planner-analysis-view";

type Fuel = { millilitres: number; costCents: number } | null;
type Fare = { costCents: number; legs: number; routes: number } | null;
type Bucket = {
  routes: number; km: number | null; fuel: Fuel; fare: Fare; partial: boolean; missingStops: number;
  /** Promotores (não Rotas) sem custo, por motivo (ficha 08). */
  withoutCost: { onFoot: number; notRegistered: number; notApplicable: number };
};
/** `km: null` é desconhecido (falta coordenada), diferente de zero. */
type ClassFigure = { km: number | null; completedVisits: number };

/** Resposta de `GET /api/route-planner/summary` (src/route-planner-summary-service.ts). */
export type RouteSummaryResult = {
  period: { from: string; to: string };
  filters: { regionId: string | null; promoterId: string | null };
  source: string;
  calculatedAt: string;
  closed: Bucket & { completedVisits: number; kmPerCompletedVisit: number | null; byClass: Record<"A" | "B" | "C", ClassFigure> };
  planned: Bucket;
  costNotice: string | null;
  classCAboveFrequency: {
    limitDays: number; totalPdvs: number; totalOccurrences: number;
    items: Array<{ pdvId: string; name: string; count: number; occurrences: Array<{ date: string; previousDate: string; daysBetween: number }> }>;
  };
  completeness: { percent: number; label: string; coordinatesPercent: number; missing: string[] };
  returnBasis: string;
};

const CLASSES = ["A", "B", "C"] as const;
const times = (count: number) => `${count} ${count === 1 ? "vez" : "vezes"}`;

function formatDay(isoDay: string): string {
  const [year, month, day] = isoDay.split("-");
  return year && month && day ? `${day}/${month}/${year}` : isoDay;
}

function Card({ label, value, note }: { label: string; value: string; note?: string }) {
  return <div><span className="route-planner-total-label">{label}</span><strong>{value}</strong>{note ? <small>{note}</small> : null}</div>;
}

function CompletenessBar({ completeness }: { completeness: RouteSummaryResult["completeness"] }) {
  return <div className="route-planner-completeness">
    <strong>{completeness.label}</strong>
    <progress value={completeness.percent} max={100} aria-label={completeness.label} />
    {completeness.missing.length > 0
      ? <ul>{completeness.missing.map((item) => <li key={item}>{item}</li>)}</ul>
      : <p className="route-planner-help">Nada falta: coordenadas e transporte dos Promotores cadastrados.</p>}
  </div>;
}

function ClosedCards({ summary }: { summary: RouteSummaryResult }) {
  const { closed, source } = summary;
  if (closed.routes === 0) return <p className="route-planner-notice" role="status">Sem Rota fechada neste período. Rotas de hoje em diante aparecem como planejadas.</p>;
  return <div className="route-planner-totals">
    <Card label="Rotas fechadas" value={String(closed.routes)} />
    {closed.km === null ? null : <Card label="Distância" value={formatKm(closed.km)} note={source} />}
    {closed.fuel ? <Card label="Combustível" value={formatLitres(closed.fuel.millilitres)} note={source} /> : null}
    {closed.fuel ? <Card label="Custo de combustível" value={formatCents(closed.fuel.costCents)} note={source} /> : null}
    {closed.fare ? <Card label="Passagens" value={String(closed.fare.legs)} note="uma passagem por perna entre PDVs" /> : null}
    {closed.fare ? <Card label="Custo de passagem" value={formatCents(closed.fare.costCents)} note={source} /> : null}
    <Card label="Visitas completas" value={String(closed.completedVisits)} />
    {closed.kmPerCompletedVisit === null ? null : <Card label="Km por Visita completa" value={formatKm(closed.kmPerCompletedVisit)} note={source} />}
  </div>;
}

const classKm = (km: number | null, source: string) => (km === null ? "sem coordenada" : `${formatKm(km)} (${source})`);

function ClassTable({ summary }: { summary: RouteSummaryResult }) {
  return <table className="route-planner-class-table">
    <caption>Distância e Visitas por Classe (o km de cada perna vai para o PDV de chegada)</caption>
    <thead><tr><th scope="col">Classe</th><th scope="col">Distância</th><th scope="col">Visitas completas</th></tr></thead>
    <tbody>{CLASSES.map((pdvClass) => <tr key={pdvClass}>
      <th scope="row">{`Classe ${pdvClass}`}</th>
      <td>{classKm(summary.closed.byClass[pdvClass].km, summary.source)}</td>
      <td>{summary.closed.byClass[pdvClass].completedVisits}</td></tr>)}</tbody>
  </table>;
}

function AboveFrequency({ summary }: { summary: RouteSummaryResult }) {
  const { classCAboveFrequency: result } = summary;
  return <div className="route-planner-missing">
    <h3>PDVs de Classe C visitados antes do prazo</h3>
    <p className="route-planner-help">{`A Frequência da Classe C desta Empresa é de ${result.limitDays} dias. Aqui estão as Visitas completas feitas em menos tempo que isso desde a Visita anterior ao mesmo PDV. Serve para cortar visita que não precisa.`}</p>
    {result.items.length === 0
      ? <p className="route-planner-help">Nenhum PDV de Classe C foi visitado antes do prazo neste período.</p>
      : <ul>{result.items.map((item) => <li key={item.pdvId}>
        <strong>{item.name}</strong>{` (${times(item.count)}): `}{item.occurrences.map((o) => `${formatDay(o.date)}, ${o.daysBetween} dias após ${formatDay(o.previousDate)}`).join("; ")}</li>)}</ul>}
    {result.totalPdvs > result.items.length ? <p className="route-planner-help">{`Mostrando ${result.items.length} de ${result.totalPdvs} PDVs.`}</p> : null}
  </div>;
}

/** Resumo do período (ticket 32, ficha 03). Todo km e custo vem com a origem ("estimativa"). Sem ranking de Promotores, hora nem salário (ADR 0007). */
export function RouteSummaryView({ summary }: { summary: RouteSummaryResult }) {
  const { planned } = summary;
  return <section className="route-planner-result" aria-label="Resumo do período">
    <CompletenessBar completeness={summary.completeness} />
    <ClosedCards summary={summary} />
    {summary.costNotice ? <p className="route-planner-notice" role="status">{summary.costNotice}</p> : null}
    {summary.closed.partial ? <p className="route-planner-notice" role="status">{`Cálculo parcial: ${summary.closed.missingStops} paradas sem coordenada ficaram de fora e o km real tende a ser maior.`}</p> : null}
    <p className="route-planner-help">{summary.returnBasis}</p>
    <ClassTable summary={summary} />
    <AboveFrequency summary={summary} />
    {planned.routes > 0
      ? <p className="route-planner-help">{`Rotas planejadas (hoje em diante, fora das fechadas): ${planned.routes}${planned.km === null ? "" : `, ${formatKm(planned.km)} (${summary.source})`}${planned.fuel ? `, ${formatCents(planned.fuel.costCents)} de combustível (${summary.source})` : ""}${planned.fare ? `, ${formatCents(planned.fare.costCents)} de passagem (${summary.source})` : ""}.`}</p>
      : null}
  </section>;
}
