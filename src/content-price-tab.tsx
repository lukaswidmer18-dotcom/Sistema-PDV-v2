import { useState } from "react";
import { formatCurrency } from "./app-helpers";
import { ErrorNotice } from "./app-shared";
import { VisitDetailSwap, type VisitDetailTarget } from "./visit-detail-panel";
import { dataUntilText } from "./content-report-domain";
import { ContentChips, ContentFilterForm, ContentPagination, ContentReportTable, type ContentOptions } from "./content-report-parts";
import { ExportButtons } from "./export-buttons";
import {
  PRICE_BAND_LABELS, PRICE_SORTS, PRICE_SPEC, parsePriceFilters, priceSearchParams,
  type PriceBand, type PriceChoice, type PriceFilters, type PriceView,
} from "./content-price-domain";
import { PRICE_TOLERANCE_PERCENT } from "./execution-score";
import { shownDate, useContentReport } from "./use-content-report";

type Row = Record<string, string | number | null>;
type Report = {
  generatedAt: string; page: number; hasMore: boolean; truncated?: boolean; view: PriceView;
  totals: { records: number; within: number; above: number; below: number; none: number; pdvs: number; products: number };
  columns: Array<{ key: string; label: string }>; rows: Row[];
};

const VIEW_LABELS: Record<PriceView, string> = { products: "Por Produto", pdvs: "Por PDV", records: "Registros" };
const COUNT_KEYS = ["within", "outside", "above", "below", "none"];
const MONEY_KEYS = ["observed", "suggested", "competitorPrice"];
const PERCENT_KEYS = ["difference", "competitorDifference"];
const CONFIG = { tab: "preco", endpoint: "/api/content/prices", spec: PRICE_SPEC, parse: parsePriceFilters, toParams: priceSearchParams };

const shownPercent = (value: number): string =>
  `${value > 0 ? "+" : ""}${value.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

/** Aba "Preço": o preço pesquisado pelo Promotor contra o sugerido da Empresa e o do concorrente. */
export function ContentPriceTab({ options }: { options: ContentOptions }) {
  const state = useContentReport<PriceFilters, Report>(CONFIG);
  const { filters, report, loading, change } = state;
  const [opened, setOpened] = useState<VisitDetailTarget | null>(null);

  const drillDown = (patch: Partial<PriceFilters>) => change({ ...patch, view: "records", sort: PRICE_SORTS.records.default, dir: PRICE_SORTS.records.dir });

  function cell(key: string, row: Row) {
    const value = row[key];
    if (key === "name" && report?.view === "products") return <button type="button" className="link-button" onClick={() => drillDown({ productId: String(row.id) })}>{String(value)}</button>;
    if (key === "name" && report?.view === "pdvs") return <button type="button" className="link-button" onClick={() => drillDown({ pdvId: String(row.id) })}>{String(value)}</button>;
    if (key === "day") return shownDate(String(value));
    if (key === "band") return <span className={`price-badge is-${String(value)}`}>{PRICE_BAND_LABELS[value as PriceBand] ?? "—"}</span>;
    if (MONEY_KEYS.includes(key)) return formatCurrency(typeof value === "number" ? value : null);
    if (PERCENT_KEYS.includes(key)) return typeof value === "number" ? shownPercent(value) : "—";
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
        <label>Preço
          <select value={filters.price} onChange={(event) => change({ price: event.target.value as PriceChoice })}>
            <option value="all">Todos</option>
            {(Object.keys(PRICE_BAND_LABELS) as PriceBand[]).map((band) => <option key={band} value={band}>{PRICE_BAND_LABELS[band]}</option>)}
          </select>
        </label>
      </ContentFilterForm>
      <ContentChips filters={filters} options={options} onChange={change} />
      <ErrorNotice error={state.error} />
      <div className="content-views" role="group" aria-label="Visão do relatório">
        {(Object.keys(VIEW_LABELS) as PriceView[]).map((view) => (
          <button key={view} type="button" className={`ghost-button${filters.view === view ? " is-active" : ""}`} aria-pressed={filters.view === view} onClick={() => state.switchView(view)}>{VIEW_LABELS[view]}</button>
        ))}
      </div>
      {report ? (
        <p className="content-totals">
          <strong>{report.totals.within.toLocaleString("pt-BR")}</strong> dentro de ±{PRICE_TOLERANCE_PERCENT}% · <strong>{report.totals.above.toLocaleString("pt-BR")}</strong> acima · <strong>{report.totals.below.toLocaleString("pt-BR")}</strong> abaixo · {report.totals.none.toLocaleString("pt-BR")} sem preço sugerido
          {" · "}{report.totals.records.toLocaleString("pt-BR")} registros em {report.totals.pdvs} PDVs e {report.totals.products} Produtos · Visitas de {shownDate(filters.from)} a {shownDate(filters.to)}
          <small className="content-until">O preço sugerido é o cadastrado hoje, não o do dia da Visita. Este relatório não altera a Nota gravada.</small>
          <small className="content-until">{dataUntilText(report.generatedAt)}</small>
        </p>
      ) : null}
      <ExportButtons report="prices" query={state.query} disabled={loading || !report?.rows.length} />
      <div className="table-wrap">
        {report || loading ? (
          <ContentReportTable
            view={report?.view ?? filters.view} control={state.columns}
            columns={report?.columns ?? []} rows={report?.rows ?? []} sortable={PRICE_SORTS[report?.view ?? filters.view].keys}
            sort={filters.sort} dir={filters.dir} onSort={state.sortBy} renderCell={cell} loading={loading} loadingLabel="Carregando Preço"
            empty={{ title: "Nenhum preço no período", description: "Nenhuma Visita com pesquisa de preço neste período e com estes filtros." }}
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
