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

/**
 * Visão Período do Planejador (ticket 32, ficha 03): carrega sozinha os últimos 30 dias e deixa o Admin filtrar por Região ou Promotor.
 * `refreshKey` muda quando a tela salva um transporte ou o padrão da Empresa, e o resumo é refeito com o último filtro enviado.
 */
export function RoutePlannerSummaryPanel({ refreshKey = 0, promoterId }: {
  refreshKey?: number;
  /** Escolha de "Sobre quem?" ("" = todos): o painel não pergunta o Promotor. Quem muda a escolha monta o painel de novo (`key`). */
  promoterId?: string;
}) {
  const [query, setQuery] = useState<SummaryQuery>(() => ({ ...defaultSummaryPeriod(), regionId: "", promoterId: promoterId ?? "" }));
  const [regions, setRegions] = useState<Region[]>([]);
  const [promoters, setPromoters] = useState<PromoterOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<RouteSummaryResult | null>(null);
  const [submitted, setSubmitted] = useState<SummaryQuery>(query);

  // Com `signal`, o pedido não é compartilhado com um igual ainda em voo, que pode ter saído antes do que acabou de ser salvo.
  const load = useCallback(async (next: SummaryQuery, signal: AbortSignal) => {
    setLoading(true); setError("");
    try {
      const result = await requestJson<RouteSummaryResult>(summaryUrl(next), { signal });
      if (!signal.aborted) setSummary(result);
    } catch (cause) {
      if (signal.aborted) return;
      setSummary(null); setError(cause instanceof Error ? cause.message : "Não foi possível montar o resumo");
    } finally { if (!signal.aborted) setLoading(false); }
  }, []);

  useEffect(() => {
    let active = true;
    requestJson<{ regions: Region[] }>("/api/regions").then((response) => { if (active) setRegions(response.regions); }).catch(() => undefined);
    requestJson<{ promoters: PromoterOption[] }>("/api/promoters").then((response) => { if (active) setPromoters(response.promoters); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  // Ao abrir, com o período padrão; depois pelo botão ou quando um cadastro da tela muda.
  useEffect(() => {
    const controller = new AbortController();
    void load(submitted, controller.signal);
    return () => controller.abort();
  }, [load, submitted, refreshKey]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!query.from || !query.to) { setError("Escolha as duas datas."); return; }
    setSubmitted({ ...query });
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
      {promoterId === undefined ? <label>Promotor
        <select value={query.promoterId} disabled={loading} onChange={(event) => setQuery({ ...query, promoterId: event.target.value })}>
          <option value="">Todos</option>
          {promoters.map((promoter) => <option key={promoter.id} value={promoter.id}>{promoter.username}</option>)}
        </select>
      </label> : null}
      <button className="primary-button" type="submit" disabled={loading}>{loading ? "Calculando..." : "Ver resumo"}</button>
    </form>
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    {summary ? <RouteSummaryView summary={summary} /> : loading ? <p className="route-planner-help" role="status">Carregando...</p> : null}
  </section>;
}
