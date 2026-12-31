import { useState } from "react";
import { visitStatusLabel } from "./app-helpers";
import { ErrorNotice } from "./app-shared";
import { VisitDetailSwap, type VisitDetailTarget } from "./visit-detail-panel";
import {
  BOXES_SORTS, BOXES_SPEC, contentSearchParams, dataUntilText, parseContentFilters, type ContentFilters, type ContentView,
} from "./content-report-domain";
import { ContentChips, ContentFilterForm, ContentPagination, ContentReportTable, type ContentOptions } from "./content-report-parts";
import { ExportButtons } from "./export-buttons";
import { shownDate, useContentReport } from "./use-content-report";

type Row = Record<string, string | number | null>;
type Report = {
  generatedAt: string; page: number; hasMore: boolean; truncated?: boolean; view: ContentView;
  totals: { boxes: number; visits: number; promoters: number; pdvs: number };
  columns: Array<{ key: string; label: string }>; rows: Row[];
};

const VIEW_LABELS: Record<ContentView, string> = { promoters: "Por Promotor", pdvs: "Por PDV", visits: "Visitas" };
const CONFIG = { tab: null, endpoint: "/api/content/boxes", spec: BOXES_SPEC, parse: parseContentFilters, toParams: contentSearchParams };

/** Aba "Caixas abertas": só contagem, sem média por hora nem ranking (ADR 0007). */
export function ContentBoxesTab({ options }: { options: ContentOptions }) {
  const state = useContentReport<ContentFilters, Report>(CONFIG);
  const { filters, report, loading, change } = state;
  const [opened, setOpened] = useState<VisitDetailTarget | null>(null);

  const drillDown = (patch: Partial<ContentFilters>) => change({ ...patch, view: "visits", sort: BOXES_SORTS.visits.default, dir: BOXES_SORTS.visits.dir });

  function cell(key: string, row: Row) {
    const value = row[key];
    if (key === "name" && report?.view === "promoters") return <button type="button" className="link-button" onClick={() => drillDown({ promoterId: String(row.id) })}>{String(value)}</button>;
    if (key === "name" && report?.view === "pdvs") return <button type="button" className="link-button" onClick={() => drillDown({ pdvId: String(row.id) })}>{String(value)}</button>;
    if (key === "day") return shownDate(String(value));
    if (key === "situation") return visitStatusLabel(String(value));
    if (key === "boxes" || key === "visits") return Number(value).toLocaleString("pt-BR");
    return value ?? "—";
  }

  return (
    <VisitDetailSwap visit={opened} onClose={() => setOpened(null)} onChanged={state.reload}>
      <ContentFilterForm filters={filters} draft={state.draft} onDraft={state.setDraft} options={options} today={state.today} onChange={change} onShortcut={state.applyShortcut} onSubmit={state.submit} />
      <ContentChips filters={filters} options={options} onChange={change} />
      <ErrorNotice error={state.error} />
      <div className="content-views" role="group" aria-label="Visão do relatório">
        {(Object.keys(VIEW_LABELS) as ContentView[]).map((view) => (
          <button key={view} type="button" className={`ghost-button${filters.view === view ? " is-active" : ""}`} aria-pressed={filters.view === view} onClick={() => state.switchView(view)}>{VIEW_LABELS[view]}</button>
        ))}
      </div>
      {report ? (
        <p className="content-totals">
          <strong>{report.totals.boxes.toLocaleString("pt-BR")}</strong> caixas abertas em {report.totals.visits.toLocaleString("pt-BR")} Visitas
          {" · "}{report.totals.promoters} Promotores · {report.totals.pdvs} PDVs · {shownDate(filters.from)} a {shownDate(filters.to)}
          <small className="content-until">{dataUntilText(report.generatedAt)}</small>
        </p>
      ) : null}
      <ExportButtons report="boxes" query={state.query} disabled={loading || !report?.rows.length} />
      <div className="table-wrap">
        {report || loading ? (
          <ContentReportTable
            view={report?.view ?? filters.view} control={state.columns}
            columns={report?.columns ?? []} rows={report?.rows ?? []} sortable={BOXES_SORTS[report?.view ?? filters.view].keys}
            sort={filters.sort} dir={filters.dir} onSort={state.sortBy} renderCell={cell} loading={loading}
            empty={{ title: "Nenhuma caixa aberta no recorte", description: "Nenhuma Visita com caixas abertas registradas neste período e com estes filtros." }}
            renderAction={report?.view === "visits" ? (row) => (
              <button type="button" className="ghost-button" onClick={() => setOpened({ id: String(row.id), pdv_name: String(row.pdv), promoter_name: String(row.promoter), started_at: row.startedAt === null || row.startedAt === undefined ? null : String(row.startedAt) })}>Ver Visita</button>
            ) : undefined}
          />
        ) : null}
      </div>
      {report ? <ContentPagination page={filters.page} hasMore={report.hasMore} loading={loading} onPage={state.goToPage} control={state.columns} truncated={report.truncated} /> : null}
    </VisitDetailSwap>
  );
}
