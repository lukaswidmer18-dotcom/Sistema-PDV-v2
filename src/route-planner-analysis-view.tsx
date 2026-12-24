import { Fragment } from "react";
import { OUT_OF_WAY_MIN_KM, OUT_OF_WAY_SHARE } from "./route-planner-order";

/** Resposta de `GET /api/route-planner/routes/:routeId/analysis` (src/route-planner-routes.ts). */
export type RouteAnalysisResult = {
  route: { id: string; routeDate: string; promoterId: string; promoterName: string | null };
  revision: { number: number; basis: "entregue" | "vigente" };
  source: string;
  calculatedAt: string;
  totalKm: number | null;
  legs: Array<{ fromPdvId: string; toPdvId: string; fromName: string; toName: string; km: number }>;
  partial: boolean;
  missing: Array<{ pdvId: string; name: string }>;
  reason: string | null;
  /** Paradas fora do caminho (ficha 04): desvio em km e fatia (0 a 1) do km da Rota. */
  outOfWay: Array<{ pdvId: string; name: string; detourKm: number; shareOfRoute: number }>;
  /** Transporte do Promotor da Rota (ficha 08) e de onde vieram os valores: do Promotor ou o padrão da Empresa. */
  transport: { mode: string | null; label: string | null; basis: "promotor" | "empresa" | null };
  fuel: { millilitres: number; costCents: number } | null;
  /** Transporte público: uma passagem por perna entre PDVs. */
  fare: { fareCents: number; legs: number; costCents: number } | null;
  costNotice: string | null;
};

export const formatKm = (km: number): string => `${km.toFixed(1).replace(".", ",")} km`;
export const formatLitres = (millilitres: number): string => `${(millilitres / 1000).toFixed(1).replace(".", ",")} L`;

export function formatCents(cents: number): string {
  const reais = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `R$ ${reais},${String(cents % 100).padStart(2, "0")}`;
}

function formatDay(isoDay: string): string {
  const [year, month, day] = isoDay.split("-");
  return year && month && day ? `${day}/${month}/${year}` : isoDay;
}

function formatInstant(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function transportLine(transport: RouteAnalysisResult["transport"]): string | null {
  if (transport.basis === "empresa") return "Transporte: não cadastrado, usando o padrão da Empresa";
  if (transport.mode === "nao_se_aplica") return "Transporte: não se aplica a este Promotor";
  return transport.label ? `Transporte: ${transport.label} (valores do Promotor)` : null;
}

/** Resultado da análise de uma Rota (ticket 32, ficha 02). Todo km e custo vem com a origem ("estimativa") ao lado. Sem ranking, hora nem salário (ADR 0007). */
export function RouteAnalysisView({ analysis }: { analysis: RouteAnalysisResult }) {
  const label = analysis.source;
  const basis = analysis.revision.basis === "entregue" ? "entregue ao Promotor" : "vigente";
  return <section className="route-planner-result" aria-label="Análise da Rota">
    <p className="route-planner-help">{`${analysis.route.promoterName ?? "Promotor"} em ${formatDay(analysis.route.routeDate)}. Revisão ${analysis.revision.number} (${basis}). Calculado em ${formatInstant(analysis.calculatedAt)}.`}</p>
    {analysis.totalKm === null && analysis.reason
      ? <p className="route-planner-notice" role="status">{analysis.reason}</p>
      : analysis.totalKm === null && !analysis.fare
        ? <p className="route-planner-notice" role="status">Não foi possível calcular a distância desta Rota.</p>
        : null}
    {analysis.totalKm !== null || analysis.fare
      ? <div className="route-planner-totals">
        {analysis.totalKm !== null ? <div><span className="route-planner-total-label">Distância</span><strong>{formatKm(analysis.totalKm)}</strong><small>{label}</small></div> : null}
        {analysis.fuel
          ? <Fragment>
            <div><span className="route-planner-total-label">Combustível</span><strong>{formatLitres(analysis.fuel.millilitres)}</strong><small>{label}</small></div>
            <div><span className="route-planner-total-label">Custo de combustível</span><strong>{formatCents(analysis.fuel.costCents)}</strong><small>{label}</small></div>
          </Fragment>
          : null}
        {analysis.fare
          ? <Fragment>
            <div><span className="route-planner-total-label">Passagens</span><strong>{analysis.fare.legs}</strong><small>{label}</small></div>
            <div><span className="route-planner-total-label">Custo de passagem</span><strong>{formatCents(analysis.fare.costCents)}</strong><small>{label}</small></div>
          </Fragment>
          : null}
      </div>
      : null}
    {transportLine(analysis.transport) ? <p className="route-planner-help">{transportLine(analysis.transport)}</p> : null}
    {analysis.fare ? <p className="route-planner-help">{`Uma passagem por perna entre PDVs (${formatCents(analysis.fare.fareCents)} cada). A ida de casa ao primeiro PDV não entra na conta.`}</p> : null}
    {analysis.costNotice ? <p className="route-planner-notice" role="status">{analysis.costNotice}</p> : null}
    {analysis.partial && analysis.totalKm !== null ? <p className="route-planner-notice" role="status">Cálculo parcial: as paradas sem coordenada ficaram de fora e o km real tende a ser maior.</p> : null}
    {analysis.legs.length > 0
      ? <ol className="route-planner-legs">{analysis.legs.map((leg) => <li key={`${leg.fromPdvId}-${leg.toPdvId}`}>
        <span>{`${leg.fromName} até ${leg.toName}`}</span><strong>{`${formatKm(leg.km)} (${label})`}</strong></li>)}</ol>
      : null}
    {analysis.outOfWay.length > 0
      ? <div className="route-planner-out-of-way"><h3>Fora do caminho</h3>
        <p className="route-planner-help">{`Paradas que alongam a Rota: o desvio é a distância a mais por passar nelas, a partir de ${OUT_OF_WAY_MIN_KM} km e ${Math.round(OUT_OF_WAY_SHARE * 100)}% da Rota. Vale olhar a Região ou a ordem.`}</p>
        <ul>{analysis.outOfWay.map((stop) => <li key={stop.pdvId}><span>{stop.name}</span><strong>{`desvio de ${formatKm(stop.detourKm)} (${Math.round(stop.shareOfRoute * 100)}% da Rota, ${label})`}</strong></li>)}</ul></div>
      : null}
    {analysis.missing.length > 0
      ? <div className="route-planner-missing"><h3>PDVs sem coordenada</h3>
        <p className="route-planner-help">Estes PDVs não entram na conta. Cadastre a coordenada deles para a análise ficar completa.</p>
        <ul>{analysis.missing.map((stop) => <li key={stop.pdvId}>{stop.name}</li>)}</ul></div>
      : null}
  </section>;
}
