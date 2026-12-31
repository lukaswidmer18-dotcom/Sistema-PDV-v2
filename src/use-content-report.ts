/**
 * Estado comum das abas da área Conteúdo (spec conteudo-do-painel): filtros no endereço, rascunho do formulário,
 * carregamento do relatório e ordenação. Cada aba entrega só o que muda: como ler e escrever o endereço e qual rota chamar.
 */
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { requestJson } from "./app-helpers";
import { useColumnState } from "./use-column-view";
import { periodForShortcut, periodProblem, type ContentFilters, type PeriodShortcut, type ReportSpec } from "./content-report-domain";

type Parsed<F> = { ok: true; value: F } | { ok: false; error: string };

export interface ContentReportConfig<F extends ContentFilters<string>> {
  /** Valor de `?aba=` desta aba; null na aba de abertura. */
  tab: string | null;
  endpoint: string;
  spec: ReportSpec<F["view"]>;
  parse: (query: Record<string, string | undefined>, today: string) => Parsed<F>;
  toParams: (filters: F, today: string) => URLSearchParams;
}

export const localToday = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

export const shownDate = (value: string): string => value.split("-").reverse().join("/");

function filtersFromAddress<F extends ContentFilters<string>>(config: ContentReportConfig<F>, today: string): { filters: F; error: string } {
  const parsed = config.parse(Object.fromEntries(new URLSearchParams(window.location.search)), today);
  if (parsed.ok) return { filters: parsed.value, error: "" };
  const fallback = config.parse({}, today);
  return { filters: (fallback as { ok: true; value: F }).value, error: parsed.error };
}

export function useContentReport<F extends ContentFilters<string>, R>(config: ContentReportConfig<F>) {
  const [today] = useState(localToday);
  const [initial] = useState(() => filtersFromAddress(config, today));
  const [filters, setFilters] = useState<F>(initial.filters);
  const [draft, setDraft] = useState({ from: initial.filters.from, to: initial.filters.to, q: initial.filters.pdvQuery });
  const [error, setError] = useState(initial.error);
  const [report, setReport] = useState<R | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  // Filtro por coluna (ticket 30): não vai para o endereço, e filtro novo volta para a primeira página.
  const columns = useColumnState(300);
  const [seenColumns, setSeenColumns] = useState(columns.query);
  if (seenColumns !== columns.query) {
    setSeenColumns(columns.query);
    setFilters((previous) => (previous.page === 1 ? previous : { ...previous, page: 1 }));
  }
  const { tab, endpoint, spec, toParams } = config;

  // O recorte vive no endereço: copiar o link e abrir de novo reabre a tela com os mesmos filtros.
  const search = useMemo(() => toParams(filters, today), [filters, today, toParams]);
  useEffect(() => {
    const params = new URLSearchParams({ tela: "conteudo" });
    if (tab) params.set("aba", tab);
    search.forEach((value, key) => params.set(key, value));
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?${params}`);
  }, [search, tab]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    requestJson<R>(`${endpoint}?${new URLSearchParams({ from: filters.from, to: filters.to, ...Object.fromEntries(search) })}${columns.query ? `&${columns.query}` : ""}`)
      .then((data) => { if (current) { setReport(data); setError(""); } })
      .catch((cause) => { if (current) { if (!columns.query) setReport(null); setError(cause instanceof Error ? cause.message : "Não foi possível carregar o relatório"); } })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [endpoint, filters, search, revision, columns.query]);

  /** Refaz a consulta com os mesmos filtros: uma Visita mudou pelo detalhe aberto. */
  function reload() {
    setRevision((previous) => previous + 1);
  }

  function change(patch: Partial<F>) {
    // Outra visão tem outras colunas.
    if (patch.view !== undefined && patch.view !== filters.view) columns.clear();
    setFilters((previous) => ({ ...previous, page: 1, ...patch }));
  }

  function applyShortcut(shortcut: PeriodShortcut) {
    const period = periodForShortcut(shortcut, today);
    setDraft((previous) => ({ ...previous, ...period }));
    change(period as Partial<F>);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = periodProblem(draft.from, draft.to);
    if (problem) { setError(problem); return; }
    setError("");
    change({ from: draft.from, to: draft.to, pdvQuery: draft.q.trim() } as Partial<F>);
  }

  function sortBy(key: string) {
    setFilters((previous) => ({ ...previous, page: 1, sort: key, dir: previous.sort === key && previous.dir === "asc" ? "desc" : "asc" }));
  }

  function switchView(view: F["view"]) {
    const sorts = spec.views[view];
    change({ view, sort: sorts.default, dir: sorts.dir } as Partial<F>);
  }

  function goToPage(page: number) {
    setFilters((previous) => ({ ...previous, page }));
  }

  /** Os filtros da consulta em tela, para a exportação levar exatamente o mesmo recorte. */
  const query = [new URLSearchParams({ from: filters.from, to: filters.to, ...Object.fromEntries(search) }).toString(), columns.query].filter(Boolean).join("&");

  return { today, query, columns, filters, draft, setDraft, error, setError, report, loading, reload, change, applyShortcut, submit, sortBy, switchView, goToPage };
}
