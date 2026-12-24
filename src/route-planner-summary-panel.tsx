import { useCallback, useEffect, useState, type FormEvent } from "react";
import { requestJson } from "./api-client";
import type { Region } from "./app-types";
import { RouteSummaryView, type RouteSummaryResult } from "./route-planner-summary-view";

type PromoterOption = { id: string; username: string };
type SummaryQuery = { from: string; to: string; regionId: string; promoterId: string };

const DEFAULT_DAYS = 30;

/** Os 30 dias até hoje, inclusive, no dia local de quem usa a tela (dentro do limite de 92 dias da API). */
export function defaultSummaryPeriod(now: Date = new Date()): { from: string; to: string } {
  const to = now.toLocaleDateString("sv-SE");
  const start = new Date(now.getTime() - (DEFAULT_DAYS - 1) * 86_400_000);
  return { from: start.toLocaleDateString("sv-SE"), to };
}

export function summaryUrl(query: SummaryQuery): string {
  const params = new URLSearchParams({ from: query.from, to: query.to });
  if (query.regionId) params.set("regionId", query.regionId);
  if (query.promoterId) params.set("promoterId", query.promoterId);
  return `/api/route-planner/summary?${params.toString()}`;
}

/** Visão Período do Planejador (ticket 32, ficha 03): carrega sozinha os últimos 30 dias e deixa o Admin filtrar por Região ou Promotor. */
export function RoutePlannerSummaryPanel() {
  const [query, setQuery] = useState<SummaryQuery>(() => ({ ...defaultSummaryPeriod(), regionId: "", promoterId: "" }));
  const [regions, setRegions] = useState<Region[]>([]);
  const [promoters, setPromoters] = useState<PromoterOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<RouteSummaryResult | null>(null);

  const load = useCallback(async (next: SummaryQuery) => {
    if (!next.from || !next.to) { setError("Escolha as duas datas."); return; }
    setLoading(true); setError("");
    try { setSummary(await requestJson<RouteSummaryResult>(summaryUrl(next))); }
    catch (cause) { setSummary(null); setError(cause instanceof Error ? cause.message : "Não foi possível montar o resumo"); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    let active = true;
    requestJson<{ regions: Region[] }>("/api/regions").then((response) => { if (active) setRegions(response.regions); }).catch(() => undefined);
    requestJson<{ promoters: PromoterOption[] }>("/api/promoters").then((response) => { if (active) setPromoters(response.promoters); }).catch(() => undefined);
    void load(query);
    return () => { active = false; };
    // Carrega uma vez ao abrir, com o período padrão; depois só pelo botão.
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    void load(query);
  }

  return <section className="route-planner-panel" aria-labelledby="route-planner-summary-title">
    <div><p className="eyebrow">Visão Período</p><h2 id="route-planner-summary-title">Resumo do período</h2></div>
    <p className="route-planner-help">Distância e combustível das Rotas fechadas, distribuídos pela Classe do PDV. Todo km e custo é estimativa. Sem ranking de Promotores: o filtro por Promotor mostra só o recorte escolhido. Período de até 92 dias.</p>
    <form className="route-planner-form" onSubmit={submit}>
      <label>De
        <input type="date" value={query.from} disabled={loading} onChange={(event) => setQuery({ ...query, from: event.target.value })} />
      </label>
      <label>Até
        <input type="date" value={query.to} disabled={loading} onChange={(event) => setQuery({ ...query, to: event.target.value })} />
      </label>
      <label>Região
        <select value={query.regionId} disabled={loading} onChange={(event) => setQuery({ ...query, regionId: event.target.value })}>
          <option value="">Todas</option>
          {regions.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}
        </select>
      </label>
      <label>Promotor
        <select value={query.promoterId} disabled={loading} onChange={(event) => setQuery({ ...query, promoterId: event.target.value })}>
          <option value="">Todos</option>
          {promoters.map((promoter) => <option key={promoter.id} value={promoter.id}>{promoter.username}</option>)}
        </select>
      </label>
      <button className="primary-button" type="submit" disabled={loading}>{loading ? "Calculando..." : "Ver resumo"}</button>
    </form>
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    {summary ? <RouteSummaryView summary={summary} /> : loading ? <p className="route-planner-help" role="status">Carregando...</p> : null}
  </section>;
}
