import { useEffect, useState, type FormEvent } from "react";
import { requestJson } from "./api-client";
import { RouteAnalysisView, type RouteAnalysisResult } from "./route-planner-analysis-view";

type PromoterOption = { id: string; username: string };
type RouteRow = { id: string; promoter_id: string };

/** `GET /api/routes?date=` devolve uma linha por parada; a Rota do Promotor é a primeira linha dele. */
export function findRouteIdOf(rows: readonly RouteRow[], promoterId: string): string | null {
  return rows.find((row) => row.promoter_id === promoterId)?.id ?? null;
}

const todayLocal = () => new Date().toLocaleDateString("sv-SE");

/** Visão "Rota" do Planejador (ticket 32, ficha 02): o Admin escolhe Promotor e data e vê km e combustível estimados. */
export function RoutePlannerAnalysisPanel() {
  const [promoters, setPromoters] = useState<PromoterOption[]>([]);
  const [promoterId, setPromoterId] = useState("");
  const [date, setDate] = useState(todayLocal);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [analysis, setAnalysis] = useState<RouteAnalysisResult | null>(null);

  useEffect(() => {
    let active = true;
    requestJson<{ promoters: PromoterOption[] }>("/api/promoters")
      .then((response) => { if (active) setPromoters(response.promoters); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Não foi possível listar os Promotores"); });
    return () => { active = false; };
  }, []);

  async function analyze(event: FormEvent) {
    event.preventDefault();
    if (!promoterId) { setError("Escolha o Promotor."); return; }
    if (!date) { setError("Escolha a data."); return; }
    setLoading(true); setError(""); setAnalysis(null);
    try {
      const { routes } = await requestJson<{ routes: RouteRow[] }>(`/api/routes?date=${encodeURIComponent(date)}`);
      const routeId = findRouteIdOf(routes, promoterId);
      if (!routeId) { setError("Este Promotor não tem Rota nesta data."); return; }
      setAnalysis(await requestJson<RouteAnalysisResult>(`/api/route-planner/routes/${encodeURIComponent(routeId)}/analysis`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível analisar a Rota");
    } finally { setLoading(false); }
  }

  return <section className="route-planner-panel" aria-labelledby="route-planner-analysis-title">
    <div><p className="eyebrow">Visão Rota</p><h2 id="route-planner-analysis-title">Analisar uma Rota</h2></div>
    <p className="route-planner-help">Escolha o Promotor e o dia. O Planejador soma a distância perna a perna na ordem da Rota. Todo km e custo é estimativa (linha reta com margem de estrada), não a medição do GPS.</p>
    <form className="route-planner-form" onSubmit={(event) => { void analyze(event); }}>
      <label>Promotor
        <select value={promoterId} disabled={loading} onChange={(event) => setPromoterId(event.target.value)}>
          <option value="">Escolha...</option>
          {promoters.map((promoter) => <option key={promoter.id} value={promoter.id}>{promoter.username}</option>)}
        </select>
      </label>
      <label>Data
        <input type="date" value={date} disabled={loading} onChange={(event) => setDate(event.target.value)} />
      </label>
      <button className="primary-button" type="submit" disabled={loading}>{loading ? "Analisando..." : "Analisar Rota"}</button>
    </form>
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    {analysis ? <RouteAnalysisView analysis={analysis} /> : null}
  </section>;
}
