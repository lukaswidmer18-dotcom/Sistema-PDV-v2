import { useState } from "react";
import { ErrorNotice } from "./app-shared";
import { VisitDetailSwap, type VisitDetailTarget } from "./visit-detail-panel";
import { dataUntilText } from "./content-report-domain";
import { VALIDITY_WARNING_DAYS } from "./execution-score";
import { ContentChips, ContentFilterForm, ContentPagination, ContentReportTable, type ContentOptions } from "./content-report-parts";
import { ExportButtons } from "./export-buttons";
import {
  VALIDITY_EXPIRY_LABELS, VALIDITY_SORTS, VALIDITY_SPEC, parseValidityFilters, validitySearchParams,
  type ValidityExpiry, type ValidityFilters, type ValidityView, type ValiditySituation,
} from "./content-validity-domain";
import { shownDate, useContentReport } from "./use-content-report";

type Row = Record<string, string | number | null>;
type Report = {
  generatedAt: string; page: number; hasMore: boolean; truncated?: boolean; view: ValidityView;
  totals: { records: number; expired: number; soon: number; later: number; pdvs: number; products: number };
  columns: Array<{ key: string; label: string }>; rows: Row[];
};

const VIEW_LABELS: Record<ValidityView, string> = { products: "Por Produto", pdvs: "Por PDV", records: "Registros" };
const COUNT_KEYS = ["expired", "soon", "later", "pdvs", "products", "quantity"];
const CONFIG = { tab: "validade", endpoint: "/api/content/validity", spec: VALIDITY_SPEC, parse: parseValidityFilters, toParams: validitySearchParams };

/** Aba "Validade": o que o Promotor registrou como vencimento, contra o dia de hoje no fuso da Região do PDV. */
export function ContentValidityTab({ options }: { options: ContentOptions }) {
  const state = useContentReport<ValidityFilters, Report>(CONFIG);
  const { filters, report, loading, change } = state;
  const [opened, setOpened] = useState<VisitDetailTarget | null>(null);

  const drillDown = (patch: Partial<ValidityFilters>) => change({ ...patch, view: "records", sort: VALIDITY_SORTS.records.default, dir: VALIDITY_SORTS.records.dir });

  function cell(key: string, row: Row) {
    const value = row[key];
    if (key === "name" && report?.view === "products") return <button type="button" className="link-button" onClick={() => drillDown({ productId: String(row.id) })}>{String(value)}</button>;
    if (key === "name" && report?.view === "pdvs") return <button type="button" className="link-button" onClick={() => drillDown({ pdvId: String(row.id) })}>{String(value)}</button>;
    if (key === "expiration" || key === "day") return shownDate(String(value));
    if (key === "expiry") return <span className={`validity-badge is-${String(value)}`}>{VALIDITY_EXPIRY_LABELS[value as ValiditySituation] ?? "—"}</span>;
    if (COUNT_KEYS.includes(key)) return Number(value).toLocaleString("pt-BR");
    return value ?? "—";
  }

  return (
    <VisitDetailSwap visit={opened} onClose={() => setOpened(null)} onChanged={state.reload}>
      <ContentFilterForm filters={filters} draft={state.draft} onDraft={state.setDraft} options={options} today={state.today} onChange={change} onShortcut={state.applyShortcut} onSubmit={state.submit}>
        <label>Produto
          <select value={filters.productId ?? ""} onChange={(event) => change({ productId: event.target.value || null })}>
            <option value="">Todos</option>
            {options.products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
          </select>
        </label>
        <label>Vencimento
          <select value={filters.expiry} onChange={(event) => change({ expiry: event.target.value as ValidityExpiry })}>
            <option value="all">Todos</option>
            {(Object.keys(VALIDITY_EXPIRY_LABELS) as ValiditySituation[]).map((key) => <option key={key} value={key}>{VALIDITY_EXPIRY_LABELS[key]}</option>)}
          </select>
        </label>
      </ContentFilterForm>
      <ContentChips filters={filters} options={options} onChange={change} />
      <ErrorNotice error={state.error} />
      <div className="content-views" role="group" aria-label="Visão do relatório">
        {(Object.keys(VIEW_LABELS) as ValidityView[]).map((view) => (
          <button key={view} type="button" className={`ghost-button${filters.view === view ? " is-active" : ""}`} aria-pressed={filters.view === view} onClick={() => state.switchView(view)}>{VIEW_LABELS[view]}</button>
        ))}
      </div>
      {report ? (
        <p className="content-totals">
          <strong>{report.totals.expired.toLocaleString("pt-BR")}</strong> un. vencidas · <strong>{report.totals.soon.toLocaleString("pt-BR")}</strong> vencem em até {VALIDITY_WARNING_DAYS} dias · {report.totals.later.toLocaleString("pt-BR")} vencem depois
          {" · "}{report.totals.pdvs} PDVs e {report.totals.products} Produtos afetados · {report.totals.records.toLocaleString("pt-BR")} registros · Visitas de {shownDate(filters.from)} a {shownDate(filters.to)}
          <small className="content-until">{dataUntilText(report.generatedAt)}</small>
        </p>
      ) : null}
      <ExportButtons report="validity" query={state.query} disabled={loading || !report?.rows.length} />
      <div className="table-wrap">
        {report || loading ? (
          <ContentReportTable
            view={report?.view ?? filters.view} control={state.columns}
            columns={report?.columns ?? []} rows={report?.rows ?? []} sortable={VALIDITY_SORTS[report?.view ?? filters.view].keys}
            sort={filters.sort} dir={filters.dir} onSort={state.sortBy} renderCell={cell} loading={loading} loadingLabel="Carregando Validade"
            empty={{ title: "Nenhuma Validade no período", description: "Nenhuma Visita com Validade registrada neste período e com estes filtros." }}
            renderAction={report?.view === "records" ? (row) => (
              <button type="button" className="ghost-button" onClick={() => setOpened({ id: String(row.visitId), pdv_name: String(row.pdv), promoter_name: String(row.promoter), started_at: row.startedAt === null || row.startedAt === undefined ? null : String(row.startedAt) })}>Ver Visita</button>
            ) : undefined}
          />
        ) : null}
      </div>
      {report ? <ContentPagination page={filters.page} hasMore={report.hasMore} loading={loading} onPage={state.goToPage} control={state.columns} truncated={report.truncated} /> : null}
    </VisitDetailSwap>
  );
}
