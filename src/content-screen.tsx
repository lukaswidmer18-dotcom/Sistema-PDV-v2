import { useEffect, useMemo, useState, type FormEvent } from "react";
import { FileText } from "lucide-react";
import { requestJson, visitStatusLabel } from "./app-helpers";
import { EmptyState, ErrorNotice, PanelHeading } from "./app-shared";
import { VisitDetailPanel, type VisitDetailTarget } from "./visit-detail-panel";
import {
  BOXES_SORTS, PERIOD_SHORTCUTS, contentSearchParams, dataUntilText, parseContentFilters, periodForShortcut, periodProblem, shortcutOfPeriod,
  type ContentFilters, type ContentView, type PeriodShortcut,
} from "./content-report-domain";
import "./content-screen.css";

type Column = { key: string; label: string };
type Row = Record<string, string | number | null>;
type Report = {
  generatedAt: string; page: number; hasMore: boolean; view: ContentView;
  totals: { boxes: number; visits: number; promoters: number; pdvs: number };
  columns: Column[]; rows: Row[];
};
type Options = { regions: Array<{ id: string; name: string }>; promoters: Array<{ id: string; name: string; regionId: string | null }> };

const VIEW_LABELS: Record<ContentView, string> = { promoters: "Por Promotor", pdvs: "Por PDV", visits: "Visitas" };
const SORTABLE_COLUMNS: Record<ContentView, readonly string[]> = { promoters: BOXES_SORTS.promoters.keys, pdvs: BOXES_SORTS.pdvs.keys, visits: BOXES_SORTS.visits.keys };

const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

const shownDate = (value: string) => value.split("-").reverse().join("/");

function filtersFromAddress(today: string): { filters: ContentFilters; error: string } {
  const query = Object.fromEntries(new URLSearchParams(window.location.search));
  const parsed = parseContentFilters(query, today);
  if (parsed.ok) return { filters: parsed.value, error: "" };
  const fallback = parseContentFilters({}, today);
  return { filters: (fallback as { ok: true; value: ContentFilters }).value, error: parsed.error };
}

/** Área Conteúdo: abas de relatório com filtros comuns. Hoje só a aba "Caixas abertas". */
export function ContentScreen() {
  const [today] = useState(localToday);
  const [initial] = useState(() => filtersFromAddress(today));
  const [filters, setFilters] = useState<ContentFilters>(initial.filters);
  const [draft, setDraft] = useState({ from: initial.filters.from, to: initial.filters.to, q: initial.filters.pdvQuery });
  const [error, setError] = useState(initial.error);
  const [options, setOptions] = useState<Options>({ regions: [], promoters: [] });
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [opened, setOpened] = useState<VisitDetailTarget | null>(null);

  useEffect(() => {
    requestJson<Options>("/api/content/filters").then(setOptions).catch((cause) => setError(cause instanceof Error ? cause.message : "Não foi possível carregar os filtros"));
  }, []);

  // O recorte vive no endereço: copiar o link e abrir de novo reabre a tela com os mesmos filtros.
  const search = useMemo(() => contentSearchParams(filters, today), [filters, today]);
  useEffect(() => {
    const params = new URLSearchParams({ tela: "conteudo" });
    search.forEach((value, key) => params.set(key, value));
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?${params}`);
  }, [search]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    requestJson<Report>(`/api/content/boxes?${new URLSearchParams({ from: filters.from, to: filters.to, ...Object.fromEntries(search) })}`)
      .then((data) => { if (current) { setReport(data); setError(""); } })
      .catch((cause) => { if (current) { setReport(null); setError(cause instanceof Error ? cause.message : "Não foi possível carregar o relatório"); } })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [filters, search]);

  function change(patch: Partial<ContentFilters>) {
    setFilters((previous) => ({ ...previous, page: 1, ...patch }));
  }

  function applyShortcut(shortcut: PeriodShortcut) {
    const period = periodForShortcut(shortcut, today);
    setDraft((previous) => ({ ...previous, ...period }));
    change(period);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = periodProblem(draft.from, draft.to);
    if (problem) { setError(problem); return; }
    setError("");
    change({ from: draft.from, to: draft.to, pdvQuery: draft.q.trim() });
  }

  function sortBy(key: string) {
    setFilters((previous) => ({ ...previous, page: 1, sort: key, dir: previous.sort === key && previous.dir === "asc" ? "desc" : "asc" }));
  }

  function switchView(view: ContentView) {
    const sorts = BOXES_SORTS[view];
    change({ view, sort: sorts.default, dir: sorts.dir });
  }

  const activeShortcut = shortcutOfPeriod(filters.from, filters.to, today);
  const promoterName = options.promoters.find((item) => item.id === filters.promoterId)?.name ?? "Promotor escolhido";
  const empty = report !== null && report.rows.length === 0;

  return (
    <section className="panel data-panel content-screen">
      <PanelHeading eyebrow="Conteúdo" title="Relatórios do que o Promotor registra" icon={FileText} />
      <div className="content-tabs" role="tablist" aria-label="Relatórios de Conteúdo">
        <button type="button" role="tab" aria-selected="true" className="content-tab is-active">Caixas abertas</button>
      </div>
      <form className="content-filters" onSubmit={submit} aria-label="Filtros do relatório">
        <div className="content-shortcuts" role="group" aria-label="Atalhos de período">
          {PERIOD_SHORTCUTS.map((item) => (
            <button key={item.key} type="button" className={`ghost-button${activeShortcut === item.key ? " is-active" : ""}`} aria-pressed={activeShortcut === item.key} onClick={() => applyShortcut(item.key)}>{item.label}</button>
          ))}
        </div>
        <label>De<input type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} required /></label>
        <label>Até<input type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} required /></label>
        <label>Região
          <select value={filters.regionId ?? ""} onChange={(event) => change({ regionId: event.target.value || null })}>
            {options.regions.length !== 1 ? <option value="">Todas</option> : null}
            {options.regions.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}
          </select>
        </label>
        <label>Promotor
          <select value={filters.promoterId ?? ""} onChange={(event) => change({ promoterId: event.target.value || null })}>
            <option value="">Todos</option>
            {options.promoters.map((promoter) => <option key={promoter.id} value={promoter.id}>{promoter.name}</option>)}
          </select>
        </label>
        <label>PDV (nome ou Clifor)<input type="search" value={draft.q} maxLength={80} onChange={(event) => setDraft({ ...draft, q: event.target.value })} /></label>
        <label>Visitas
          <select value={filters.situation} onChange={(event) => change({ situation: event.target.value as ContentFilters["situation"] })}>
            <option value="all">Completas e incompletas</option>
            <option value="completed">Só completas</option>
          </select>
        </label>
        <button className="primary-button" type="submit">Aplicar</button>
      </form>
      {filters.promoterId || filters.pdvId ? (
        <p className="content-chips" aria-label="Recorte escolhido">
          {filters.promoterId ? <button type="button" className="ghost-button" onClick={() => change({ promoterId: null })}>{promoterName} ×</button> : null}
          {filters.pdvId ? <button type="button" className="ghost-button" onClick={() => change({ pdvId: null })}>PDV escolhido ×</button> : null}
        </p>
      ) : null}
      <ErrorNotice error={error} />
      <div className="content-views" role="group" aria-label="Visão do relatório">
        {(Object.keys(VIEW_LABELS) as ContentView[]).map((view) => (
          <button key={view} type="button" className={`ghost-button${filters.view === view ? " is-active" : ""}`} aria-pressed={filters.view === view} onClick={() => switchView(view)}>{VIEW_LABELS[view]}</button>
        ))}
      </div>
      {report ? (
        <p className="content-totals">
          <strong>{report.totals.boxes.toLocaleString("pt-BR")}</strong> caixas abertas em {report.totals.visits.toLocaleString("pt-BR")} Visitas
          {" · "}{report.totals.promoters} Promotores · {report.totals.pdvs} PDVs · {shownDate(filters.from)} a {shownDate(filters.to)}
          <small className="content-until">{dataUntilText(report.generatedAt)}</small>
        </p>
      ) : null}
      <div className="table-wrap">
        {loading && !report ? <div className="visits-table-skeleton" aria-label="Carregando relatório"><span className="skeleton-line" /><span className="skeleton-line" /></div> : null}
        {report && !empty ? (
          <table className="content-table">
            <thead>
              <tr>
                {report.columns.map((column) => SORTABLE_COLUMNS[report.view].includes(column.key) ? (
                  <th key={column.key} aria-sort={filters.sort === column.key ? (filters.dir === "asc" ? "ascending" : "descending") : "none"}>
                    <button type="button" className="content-sort" onClick={() => sortBy(column.key)}>{column.label}{filters.sort === column.key ? (filters.dir === "asc" ? " ▲" : " ▼") : ""}</button>
                  </th>
                ) : <th key={column.key}>{column.label}</th>)}
                <th><span className="visually-hidden">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row) => (
                <tr key={String(row.id)}>
                  {report.columns.map((column) => <td key={column.key}>{cell(report.view, column.key, row, change)}</td>)}
                  <td>
                    {report.view === "visits" ? (
                      <button type="button" className="ghost-button" onClick={() => setOpened({ id: String(row.id), pdv_name: String(row.pdv), promoter_name: String(row.promoter), started_at: row.startedAt === null || row.startedAt === undefined ? null : String(row.startedAt) })}>Ver Visita</button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {empty ? <EmptyState title="Nenhuma caixa aberta no recorte" description="Nenhuma Visita com caixas abertas registradas neste período e com estes filtros." /> : null}
      </div>
      {report ? (
        <nav className="pagination-controls" aria-label="Páginas do relatório">
          <button className="ghost-button" type="button" disabled={filters.page === 1 || loading} onClick={() => setFilters((previous) => ({ ...previous, page: previous.page - 1 }))}>Anterior</button>
          <span>Página {filters.page}</span>
          <button className="ghost-button" type="button" disabled={!report.hasMore || loading} onClick={() => setFilters((previous) => ({ ...previous, page: previous.page + 1 }))}>Próxima</button>
        </nav>
      ) : null}
      {opened ? <VisitDetailPanel visit={opened} onClose={() => setOpened(null)} /> : null}
    </section>
  );
}

/** Célula da tabela. Nome de Promotor ou de PDV abre a lista de Visitas daquele recorte. */
function cell(view: ContentView, key: string, row: Row, change: (patch: Partial<ContentFilters>) => void) {
  const value = row[key];
  if (key === "name" && view === "promoters") {
    return <button type="button" className="link-button" onClick={() => change({ promoterId: String(row.id), view: "visits", sort: BOXES_SORTS.visits.default, dir: BOXES_SORTS.visits.dir })}>{String(value)}</button>;
  }
  if (key === "name" && view === "pdvs") {
    return <button type="button" className="link-button" onClick={() => change({ pdvId: String(row.id), view: "visits", sort: BOXES_SORTS.visits.default, dir: BOXES_SORTS.visits.dir })}>{String(value)}</button>;
  }
  if (key === "day") return shownDate(String(value));
  if (key === "situation") return visitStatusLabel(String(value));
  if (key === "boxes" || key === "visits") return Number(value).toLocaleString("pt-BR");
  return value ?? "—";
}
