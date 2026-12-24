import { formatKm } from "./route-planner-analysis-view";

/** Resposta de `POST /api/route-planner/routes/:routeId/suggest-order` (src/route-planner-routes.ts). */
export type OrderSuggestionResult = {
  route: { id: string; routeDate: string; promoterId: string; promoterName: string | null };
  revision: { number: number; basis: "entregue" | "vigente" };
  source: string;
  calculatedAt: string;
  suggested: boolean;
  reason: string | null;
  current: { order: Array<{ pdvId: string; name: string }>; km: number | null };
  proposed: { order: Array<{ pdvId: string; name: string }>; km: number | null };
  savedKm: number;
  partial: boolean;
  missing: Array<{ pdvId: string; name: string }>;
  canApply: boolean;
  applyBlockedReason: string | null;
};

export type OrderApplyState = "idle" | "confirming" | "applying" | "applied";

/** Corpo do `PUT /api/routes/:id/stops` (a edição de Rota que já existe): a ordem sugerida, marcada como vinda do Planejador. */
export function applyRequestBody(suggestion: OrderSuggestionResult): { pdvIds: string[]; origin: "planner" } {
  return { pdvIds: suggestion.proposed.order.map((stop) => stop.pdvId), origin: "planner" };
}

type StopList = OrderSuggestionResult["current"]["order"];

function OrderColumn({ title, km, source, order, compareTo }: { title: string; km: number | null; source: string; order: StopList; compareTo: StopList }) {
  return <div className="route-planner-order-column">
    <h4>{title}</h4>
    {km === null ? null : <p className="route-planner-help"><strong>{formatKm(km)}</strong>{` (${source})`}</p>}
    <ol>{order.map((stop, index) => <li key={stop.pdvId} className={compareTo[index]?.pdvId === stop.pdvId ? undefined : "is-moved"}>{stop.name}</li>)}</ol>
  </div>;
}

export interface OrderSuggestionViewProps {
  suggestion: OrderSuggestionResult;
  state: OrderApplyState;
  onAsk: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Ordem atual e sugerida lado a lado (ticket 32, ficha 04). Só sugere: "Aplicar na Rota" passa pela edição de Rota existente, com confirmação. */
export function OrderSuggestionView({ suggestion, state, onAsk, onConfirm, onCancel }: OrderSuggestionViewProps) {
  const busy = state === "applying";
  return <section className="route-planner-order" aria-label="Ordem mais curta">
    <h3>Ordem mais curta (sugestão)</h3>
    <p className="route-planner-help">Nada muda sozinho. O Planejador só sugere; a Rota só muda se você aplicar.</p>
    {suggestion.suggested
      ? <div className="route-planner-order-grid">
        <OrderColumn title="Ordem atual" km={suggestion.current.km} source={suggestion.source} order={suggestion.current.order} compareTo={suggestion.proposed.order} />
        <OrderColumn title="Ordem sugerida" km={suggestion.proposed.km} source={suggestion.source} order={suggestion.proposed.order} compareTo={suggestion.current.order} />
      </div>
      : <p className="route-planner-notice" role="status">{suggestion.reason ?? "Não há sugestão para esta Rota."}</p>}
    {suggestion.suggested ? <p className="route-planner-saving" role="status">{`Economia de ${formatKm(suggestion.savedKm)} (${suggestion.source})`}</p> : null}
    {suggestion.missing.length > 0
      ? <p className="route-planner-notice" role="status">{`Sem coordenada, fora da conta (cada uma mantém a posição na ordem): ${suggestion.missing.map((stop) => stop.name).join(", ")}.`}</p>
      : null}
    {suggestion.suggested && !suggestion.canApply && suggestion.applyBlockedReason
      ? <p className="route-planner-notice" role="status">{suggestion.applyBlockedReason}</p>
      : null}
    {suggestion.suggested && suggestion.canApply && state === "applied"
      ? <p className="route-planner-saving" role="status">Ordem aplicada na Rota. Ela ganhou uma Revisão nova.</p>
      : null}
    {suggestion.suggested && suggestion.canApply && state !== "applied"
      ? <div className="route-planner-order-actions">
        {state === "confirming" || busy
          ? <>
            <p className="route-planner-help">A Rota ganha uma Revisão nova, com você como autor e a origem “Planejador de Rotas”. O histórico da Rota guarda a ordem anterior.</p>
            <button className="primary-button" type="button" disabled={busy} onClick={onConfirm}>{busy ? "Aplicando..." : "Confirmar e aplicar"}</button>
            <button className="ghost-button" type="button" disabled={busy} onClick={onCancel}>Cancelar</button>
          </>
          : <button className="primary-button" type="button" onClick={onAsk}>Aplicar na Rota</button>}
      </div>
      : null}
  </section>;
}
