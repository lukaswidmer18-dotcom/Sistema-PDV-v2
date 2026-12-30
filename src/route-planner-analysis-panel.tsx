import { useEffect, useState, type FormEvent } from "react";
import { requestJson } from "./api-client";
import { RouteAnalysisView, type RouteAnalysisResult } from "./route-planner-analysis-view";
import { OrderSuggestionView, applyRequestBody, type OrderApplyState, type OrderSuggestionResult } from "./route-planner-order-view";

type PromoterOption = { id: string; username: string };
type RouteRow = { id: string; promoter_id: string };

/** `GET /api/routes?date=` devolve uma linha por parada; a Rota do Promotor é a primeira linha dele. */
export function findRouteIdOf(rows: readonly RouteRow[], promoterId: string): string | null {
  return rows.find((row) => row.promoter_id === promoterId)?.id ?? null;
}

const todayLocal = () => new Date().toLocaleDateString("sv-SE");

interface RoutePlannerAnalysisPanelProps {
  refreshKey?: number;
  /** Promotor já escolhido em "Sobre quem?": só falta a data. Quem muda a escolha monta o painel de novo (`key`). */
  promoterId?: string;
  /** Rota já escolhida (pela varredura): mostra a análise sem formulário. */
  routeId?: string;
  onApplied?: () => void;
}

/** Visão "Rota" do Planejador (ticket 32, fichas 02 e 04): o Admin escolhe Promotor e data, vê km e combustível estimados e pode pedir uma ordem mais curta. */
export function RoutePlannerAnalysisPanel({ refreshKey = 0, promoterId: chosenPromoter, routeId: chosenRoute, onApplied }: RoutePlannerAnalysisPanelProps) {
  const [promoters, setPromoters] = useState<PromoterOption[]>([]);
  const [promoterId, setPromoterId] = useState(chosenPromoter ?? "");
  /** Sem Promotor nem Rota escolhidos fora, o próprio painel pergunta o Promotor. */
  const asksPromoter = !chosenPromoter && !chosenRoute;
  const [date, setDate] = useState(todayLocal);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [analysis, setAnalysis] = useState<RouteAnalysisResult | null>(null);
  const [suggestion, setSuggestion] = useState<OrderSuggestionResult | null>(null);
  const [applyState, setApplyState] = useState<OrderApplyState>("idle");
  const [suggesting, setSuggesting] = useState(false);
  /** Rota pedida e contador de releitura: a análise é sempre lida pelo efeito abaixo, que cancela a leitura anterior. */
  const [routeId, setRouteId] = useState<string | null>(chosenRoute ?? null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!asksPromoter) return;
    let active = true;
    requestJson<{ promoters: PromoterOption[] }>("/api/promoters")
      .then((response) => { if (active) setPromoters(response.promoters); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Não foi possível listar os Promotores"); });
    return () => { active = false; };
  }, [asksPromoter]);

  async function analyze(event: FormEvent) {
    event.preventDefault();
    if (!promoterId) { setError("Escolha o Promotor."); return; }
    if (!date) { setError("Escolha a data."); return; }
    setLoading(true); setError(""); setAnalysis(null); setSuggestion(null); setApplyState("idle"); setRouteId(null);
    try {
      const { routes } = await requestJson<{ routes: RouteRow[] }>(`/api/routes?date=${encodeURIComponent(date)}`);
      const found = findRouteIdOf(routes, promoterId);
      if (!found) { setError("Este Promotor não tem Rota nesta data."); setLoading(false); return; }
      setRouteId(found);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível analisar a Rota");
      setLoading(false);
    }
  }

  // Lê a análise ao pedir uma Rota, depois de aplicar uma ordem e quando um transporte ou o padrão da Empresa muda na tela.
  useEffect(() => {
    if (!routeId) return;
    const controller = new AbortController();
    setLoading(true);
    requestJson<RouteAnalysisResult>(`/api/route-planner/routes/${encodeURIComponent(routeId)}/analysis`, { signal: controller.signal })
      .then((next) => {
        if (controller.signal.aborted) return;
        setAnalysis(next); setError(""); setLoading(false);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "Não foi possível analisar a Rota"); setLoading(false);
      });
    return () => controller.abort();
  }, [routeId, refreshKey, reload]);

  async function requestSuggestion() {
    if (!analysis) return;
    setSuggesting(true); setError(""); setSuggestion(null); setApplyState("idle");
    try {
      setSuggestion(await requestJson<OrderSuggestionResult>(`/api/route-planner/routes/${encodeURIComponent(analysis.route.id)}/suggest-order`, { method: "POST" }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível sugerir uma ordem");
    } finally { setSuggesting(false); }
  }

  /** Usa a edição de Rota que já existe: ela valida o dia, a Região e os PDVs, e grava a Revisão com o Admin como autor. */
  async function applySuggestion() {
    if (!suggestion || !analysis) return;
    setApplyState("applying"); setError("");
    try {
      await requestJson<{ ok: boolean; changed: boolean }>(`/api/routes/${encodeURIComponent(suggestion.route.id)}/stops`, { method: "PUT", body: JSON.stringify(applyRequestBody(suggestion)) });
      setApplyState("applied");
      setReload((count) => count + 1);
      onApplied?.();
    } catch (cause) {
      setApplyState("confirming");
      setError(cause instanceof Error ? cause.message : "Não foi possível aplicar a ordem");
    }
  }

  return <section className="route-planner-panel" aria-labelledby="route-planner-analysis-title">
    <div><p className="eyebrow">Visão Rota</p><h2 id="route-planner-analysis-title">Analisar uma Rota</h2></div>
    <p className="route-planner-help">{chosenRoute ? "" : asksPromoter ? "Escolha o Promotor e o dia. " : "Escolha o dia. "}O Planejador soma a distância perna a perna na ordem da Rota. Todo km e custo é estimativa (linha reta com margem de estrada), não a medição do GPS.</p>
    {chosenRoute ? null : <form className="route-planner-form" onSubmit={(event) => { void analyze(event); }}>
      {asksPromoter ? <label>Promotor
        <select value={promoterId} disabled={loading} onChange={(event) => setPromoterId(event.target.value)}>
          <option value="">Escolha...</option>
          {promoters.map((promoter) => <option key={promoter.id} value={promoter.id}>{promoter.username}</option>)}
        </select>
      </label> : null}
      <label>Data
        <input type="date" value={date} disabled={loading} onChange={(event) => setDate(event.target.value)} />
      </label>
      <button className="primary-button" type="submit" disabled={loading}>{loading ? "Analisando..." : "Analisar Rota"}</button>
    </form>}
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    {analysis ? <RouteAnalysisView analysis={analysis} /> : null}
    {analysis && analysis.totalKm !== null
      ? <button className="ghost-button" type="button" disabled={suggesting || applyState === "applying"} onClick={() => { void requestSuggestion(); }}>{suggesting ? "Calculando..." : "Ver ordem mais curta"}</button>
      : null}
    {suggestion
      ? <OrderSuggestionView suggestion={suggestion} state={applyState} onAsk={() => setApplyState("confirming")} onConfirm={() => { void applySuggestion(); }} onCancel={() => setApplyState("idle")} />
      : null}
  </section>;
}
