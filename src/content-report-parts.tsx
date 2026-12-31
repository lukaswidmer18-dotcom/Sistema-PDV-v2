import { clicksToReach, type ColumnSort } from "./column-view";
import type { FormEvent, ReactNode } from "react";
import { EmptyState } from "./app-shared";
import { ColumnEmptyRow, ColumnHead, TableFooter, type HeadColumn } from "./column-head";
import { contentColumns } from "./content-columns";
import type { ColumnControl } from "./use-column-view";
import { PERIOD_SHORTCUTS, shortcutOfPeriod, type ContentFilters, type PeriodShortcut } from "./content-report-domain";

export type ContentOptions = {
  regions: Array<{ id: string; name: string }>;
  promoters: Array<{ id: string; name: string; regionId: string | null }>;
  products: Array<{ id: string; name: string; sku: string }>;
  /** Perguntas do Checklist que pedem foto. */
  questions: string[];
};

export const EMPTY_OPTIONS: ContentOptions = { regions: [], promoters: [], products: [], questions: [] };

type FilterFormProps<F extends ContentFilters<string>> = {
  filters: F;
  draft: { from: string; to: string; q: string };
  onDraft: (draft: { from: string; to: string; q: string }) => void;
  options: ContentOptions;
  today: string;
  onChange: (patch: Partial<F>) => void;
  onShortcut: (shortcut: PeriodShortcut) => void;
  onSubmit: (event: FormEvent) => void;
  /** Filtros próprios do relatório (Produto, situação de vencimento...), antes do botão "Aplicar". */
  children?: ReactNode;
};

/** Filtros comuns da área Conteúdo: período, Região, Promotor, PDV e situação da Visita. */
export function ContentFilterForm<F extends ContentFilters<string>>({ filters, draft, onDraft, options, today, onChange, onShortcut, onSubmit, children }: FilterFormProps<F>) {
  const activeShortcut = shortcutOfPeriod(filters.from, filters.to, today);
  // Região desativada escolhida por uma linha do relatório não vem na lista; sem a opção própria, a caixa mostraria "Todas".
  const unlistedRegion = filters.regionId && !options.regions.some((region) => region.id === filters.regionId) ? filters.regionId : null;
  return (
    <form className="content-filters" onSubmit={onSubmit} aria-label="Filtros do relatório">
      <div className="content-shortcuts" role="group" aria-label="Atalhos de período">
        {PERIOD_SHORTCUTS.map((item) => (
          <button key={item.key} type="button" className={`ghost-button${activeShortcut === item.key ? " is-active" : ""}`} aria-pressed={activeShortcut === item.key} onClick={() => onShortcut(item.key)}>{item.label}</button>
        ))}
      </div>
      <label>De<input type="date" value={draft.from} onChange={(event) => onDraft({ ...draft, from: event.target.value })} required /></label>
      <label>Até<input type="date" value={draft.to} onChange={(event) => onDraft({ ...draft, to: event.target.value })} required /></label>
      <label>Região
        <select value={filters.regionId ?? ""} onChange={(event) => onChange({ regionId: event.target.value || null } as Partial<F>)}>
          {options.regions.length !== 1 || unlistedRegion ? <option value="">Todas</option> : null}
          {unlistedRegion ? <option value={unlistedRegion}>Região escolhida</option> : null}
          {options.regions.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}
        </select>
      </label>
      <label>Promotor
        <select value={filters.promoterId ?? ""} onChange={(event) => onChange({ promoterId: event.target.value || null } as Partial<F>)}>
          <option value="">Todos</option>
          {options.promoters.map((promoter) => <option key={promoter.id} value={promoter.id}>{promoter.name}</option>)}
        </select>
      </label>
      <label>PDV (nome ou Clifor)<input type="search" value={draft.q} maxLength={80} onChange={(event) => onDraft({ ...draft, q: event.target.value })} /></label>
      <label>Visitas
        <select value={filters.situation} onChange={(event) => onChange({ situation: event.target.value } as Partial<F>)}>
          <option value="all">Completas e incompletas</option>
          <option value="completed">Só completas</option>
        </select>
      </label>
      {children}
      <button className="primary-button" type="submit">Aplicar</button>
    </form>
  );
}

/** Recortes escolhidos ao clicar numa linha agregada; cada um sai com um clique. */
export function ContentChips<F extends ContentFilters<string>>({ filters, options, onChange }: { filters: F; options: ContentOptions; onChange: (patch: Partial<F>) => void }) {
  if (!filters.promoterId && !filters.pdvId && !filters.productId) return null;
  const promoter = options.promoters.find((item) => item.id === filters.promoterId)?.name ?? "Promotor escolhido";
  const product = options.products.find((item) => item.id === filters.productId)?.name ?? "Produto escolhido";
  return (
    <p className="content-chips" aria-label="Recorte escolhido">
      {filters.promoterId ? <button type="button" className="ghost-button" onClick={() => onChange({ promoterId: null } as Partial<F>)}>{promoter} ×</button> : null}
      {filters.pdvId ? <button type="button" className="ghost-button" onClick={() => onChange({ pdvId: null } as Partial<F>)}>PDV escolhido ×</button> : null}
      {filters.productId ? <button type="button" className="ghost-button" onClick={() => onChange({ productId: null } as Partial<F>)}>{product} ×</button> : null}
    </p>
  );
}

type ReportColumn = { key: string; label: string };

type TableProps<Row extends Record<string, unknown>> = {
  /** Visão do relatório: decide o tipo de filtro de colunas que mudam de sentido entre visões. */
  view: string;
  columns: readonly ReportColumn[];
  rows: readonly Row[];
  control: ColumnControl;
  /** Colunas que o relatório ordena no banco; as demais são ordenadas pelo filtro por coluna. */
  sortable: readonly string[];
  sort: string;
  dir: "asc" | "desc";
  onSort: (key: string) => void;
  renderCell: (key: string, row: Row) => ReactNode;
  renderAction?: (row: Row) => ReactNode;
  loading: boolean;
  empty: { title: string; description: string };
  loadingLabel?: string;
};

/**
 * Tabela dos relatórios, com o campo de filtro sob cada título. O recorte sem linha mostra a mensagem de vazio, não um erro.
 * Depois que a pessoa usa um filtro, a tabela fica montada mesmo vazia ou carregando, para o campo não sumir.
 */
export function ContentReportTable<Row extends Record<string, unknown>>({ view, columns, rows, control, sortable, sort, dir, onSort, renderCell, renderAction, loading, empty, loadingLabel = "Carregando relatório" }: TableProps<Row>) {
  if (!columns.length || (loading && rows.length === 0 && !control.touched)) return <div className="visits-table-skeleton" aria-label={loadingLabel}><span className="skeleton-line" /><span className="skeleton-line" /></div>;
  if (rows.length === 0 && !control.touched) return <EmptyState title={empty.title} description={empty.description} />;
  const head: HeadColumn[] = [...contentColumns(view, columns), ...(renderAction ? [{ key: "actions", label: "Ações", hideLabel: true }] : [])];

  function sortBy(key: string) {
    if (!sortable.includes(key)) {
      control.toggleSort(key);
      return;
    }
    control.clearSort();
    onSort(key);
  }

  // Seletor do celular: nas colunas do banco, o clique alterna só entre crescente e decrescente.
  function sortTo(target: ColumnSort | null) {
    if (!target) {
      control.clearSort();
      return;
    }
    const inDatabase = sortable.includes(target.key);
    const clicks = !inDatabase ? clicksToReach(control.state.sort, target)
      : sort === target.key ? (dir === target.dir ? 0 : 1) : target.dir === "asc" ? 1 : 2;
    if (inDatabase) control.clearSort();
    for (let click = clicks; click > 0; click -= 1) sortBy(target.key);
  }

  return (
    <table className="content-table">
      <ColumnHead columns={head} state={{ ...control.state, sort: control.state.sort ?? { key: sort, dir } }} onFilter={control.setFilter} onSort={sortBy} onSortTo={sortTo} />
      <tbody>
        {rows.map((row) => (
          <tr key={String(row.id)}>
            {columns.map((column) => <td key={column.key}>{renderCell(column.key, row)}</td>)}
            {renderAction ? <td>{renderAction(row)}</td> : null}
          </tr>
        ))}
        {!rows.length && !loading ? <ColumnEmptyRow span={head.length} active={control.active} onClear={control.clear} message={empty.title} /> : null}
      </tbody>
    </table>
  );
}

type PaginationProps = {
  page: number; hasMore: boolean; loading: boolean; onPage: (page: number) => void;
  /** Filtro por coluna da tabela acima: mostra "Limpar filtros" e o aviso de teto. */
  control?: ColumnControl;
  truncated?: boolean;
};

export function ContentPagination({ page, hasMore, loading, onPage, control, truncated }: PaginationProps) {
  return (
    <>
      {control ? <TableFooter label="Filtro do relatório" active={control.active} onClear={control.clear} page={1} hasMore={false} loading={loading} onPage={onPage} truncated={truncated} /> : null}
      <nav className="pagination-controls" aria-label="Páginas do relatório">
        <button className="ghost-button" type="button" disabled={page === 1 || loading} onClick={() => onPage(page - 1)}>Anterior</button>
        <span>Página {page}</span>
        <button className="ghost-button" type="button" disabled={!hasMore || loading} onClick={() => onPage(page + 1)}>Próxima</button>
      </nav>
    </>
  );
}
