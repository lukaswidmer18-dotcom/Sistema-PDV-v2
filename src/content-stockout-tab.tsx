import { useState } from "react";
import { ErrorNotice } from "./app-shared";
import { VisitDetailSwap, type VisitDetailTarget } from "./visit-detail-panel";
import { dataUntilText } from "./content-report-domain";
import { ContentChips, ContentFilterForm, ContentPagination, ContentReportTable, type ContentOptions } from "./content-report-parts";
import { ExportButtons } from "./export-buttons";
import {
  STOCKOUT_SORTS, STOCKOUT_SPEC, parseStockoutFilters, stockoutSearchParams,
  type StockoutFilters, type StockoutGroups, type StockoutView,
} from "./content-stockout-domain";
import { shownDate, useContentReport } from "./use-content-report";

type Row = Record<string, string | number | null>;
type Report = {
  generatedAt: string; page: number; hasMore: boolean; truncated?: boolean; view: StockoutView;
  totals: { records: number; visits: number; pdvs: number; products: number };
  proportion: StockoutGroups & { completed: number; shares: StockoutGroups };
  columns: Array<{ key: string; label: string }>; rows: Row[];
};

const VIEW_LABELS: Record<StockoutView, string> = { products: "Por Produto", pdvs: "Por PDV", regions: "Por Região", records: "Registros" };
const GROUP_LABELS: ReadonlyArray<{ key: keyof StockoutGroups; label: string }> = [
  { key: "withStockout", label: "Com Ruptura" },
  { key: "allAvailable", label: "Todos disponíveis" },
  { key: "noRecord", label: "Sem registro" },
];
const COUNT_KEYS = ["visits", "pdvs", "products"];
const CONFIG = { tab: "ruptura", endpoint: "/api/content/stockouts", spec: STOCKOUT_SPEC, parse: parseStockoutFilters, toParams: stockoutSearchParams };

/** Parcelas das Visitas completas do recorte: com Ruptura, "Todos disponíveis" e sem registro. */
function StockoutProportionSummary({ proportion }: { proportion: Report["proportion"] }) {
  if (!proportion.completed) return <p className="content-totals">Sem Visita completa neste recorte, então não há proporção.</p>;
  return (
    <>
      <p className="content-totals">
        Das <strong>{proportion.completed.toLocaleString("pt-BR")}</strong> Visitas completas do recorte
        <small className="content-until">A proporção considera todos os Produtos: o filtro de Produto não a altera.</small>
      </p>
      <ul className="stockout-shares">
        {GROUP_LABELS.map((group) => (
          <li key={group.key}>
            <strong>{proportion.shares[group.key]}%</strong>
            <span>{group.label}</span>
            <small>{proportion[group.key].toLocaleString("pt-BR")} Visitas</small>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Aba "Ruptura": os Produtos que o Promotor listou como em falta. Não há quantidade. */
export function ContentStockoutTab({ options }: { options: ContentOptions }) {
  const state = useContentReport<StockoutFilters, Report>(CONFIG);
  const { filters, report, loading, change } = state;
  const [opened, setOpened] = useState<VisitDetailTarget | null>(null);

  const drillDown = (patch: Partial<StockoutFilters>) => change({ ...patch, view: "records", sort: STOCKOUT_SORTS.records.default, dir: STOCKOUT_SORTS.records.dir });

  function drillPatch(view: StockoutView, id: string): Partial<StockoutFilters> {
    if (view === "products") return { productId: id };
    if (view === "pdvs") return { pdvId: id };
    return { regionId: id };
  }

  function cell(key: string, row: Row) {
    const value = row[key];
    // A linha "Sem Região" não tem identificador, então não há recorte para abrir.
    if (key === "name" && report && row.id) return <button type="button" className="link-button" onClick={() => drillDown(drillPatch(report.view, String(row.id)))}>{String(value)}</button>;
    if (key === "day") return shownDate(String(value));
    if (COUNT_KEYS.includes(key) && typeof value === "number") return value.toLocaleString("pt-BR");
    return value || "—";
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
      </ContentFilterForm>
      <ContentChips filters={filters} options={options} onChange={change} />
      <ErrorNotice error={state.error} />
      {report ? <StockoutProportionSummary proportion={report.proportion} /> : null}
      <div className="content-views" role="group" aria-label="Visão do relatório">
        {(Object.keys(VIEW_LABELS) as StockoutView[]).map((view) => (
          <button key={view} type="button" className={`ghost-button${filters.view === view ? " is-active" : ""}`} aria-pressed={filters.view === view} onClick={() => state.switchView(view)}>{VIEW_LABELS[view]}</button>
        ))}
      </div>
      {report ? (
        <p className="content-totals">
          <strong>{report.totals.visits.toLocaleString("pt-BR")}</strong> Visitas com Ruptura · {report.totals.records.toLocaleString("pt-BR")} Rupturas listadas
          {" · "}{report.totals.pdvs} PDVs e {report.totals.products} Produtos · Visitas de {shownDate(filters.from)} a {shownDate(filters.to)}
          <small className="content-until">{dataUntilText(report.generatedAt)}</small>
        </p>
      ) : null}
      <ExportButtons report="stockouts" query={state.query} disabled={loading || !report?.rows.length} />
      <div className="table-wrap">
        {report || loading ? (
          <ContentReportTable
            view={report?.view ?? filters.view} control={state.columns}
            columns={report?.columns ?? []} rows={report?.rows ?? []} sortable={STOCKOUT_SORTS[report?.view ?? filters.view].keys}
            sort={filters.sort} dir={filters.dir} onSort={state.sortBy} renderCell={cell} loading={loading} loadingLabel="Carregando Ruptura"
            empty={{ title: "Nenhuma Ruptura no período", description: "Nenhuma Visita com Ruptura registrada neste período e com estes filtros." }}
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
