import { useState } from "react";
import { clicksToReach, type Column, type ColumnSort, type ColumnViewState } from "./column-view";
import { ListPager } from "./list-pager";
import "./column-head.css";

export type HeadColumn = Pick<Column<unknown>, "key" | "label" | "kind" | "options" | "allLabel" | "hideLabel" | "title">;

interface ColumnHeadProps {
  readonly columns: readonly HeadColumn[];
  readonly state: ColumnViewState;
  readonly onFilter: (key: string, value: string) => void;
  readonly onSort: (key: string) => void;
  /** Vai direto a uma ordem (seletor do celular). Sem ele, a ordem é alcançada com os cliques de `onSort`. */
  readonly onSortTo?: (target: ColumnSort | null) => void;
}

/** As duas direções de cada coluna que ordena, para o seletor do celular. */
export function sortOptions(columns: readonly HeadColumn[]): Array<{ value: string; label: string }> {
  return columns.filter((column) => column.kind).flatMap((column) => [
    { value: `${column.key}|asc`, label: `${column.label} ▲` },
    { value: `${column.key}|desc`, label: `${column.label} ▼` },
  ]);
}

const arrow = (state: ColumnViewState, key: string) => (state.sort?.key === key ? (state.sort.dir === "asc" ? " ▲" : " ▼") : "");
const ariaSort = (state: ColumnViewState, key: string) => (state.sort?.key === key ? (state.sort.dir === "asc" ? "ascending" : "descending") : "none");

function FilterField({ column, value, onFilter }: { column: HeadColumn; value: string; onFilter: (key: string, value: string) => void }) {
  const label = `Filtrar ${column.label}`;
  if (column.kind === "choice") {
    return (
      <select aria-label={label} value={value} onChange={(event) => onFilter(column.key, event.target.value)}>
        <option value="">{column.allLabel ?? "Todas"}</option>
        {column.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    );
  }
  const type = column.kind === "date" || column.kind === "instant" ? "date" : column.kind === "number" ? "text" : "search";
  return (
    <input type={type} aria-label={label} value={value} maxLength={80} placeholder={column.kind === "number" ? "ex.: >10" : undefined}
      onChange={(event) => onFilter(column.key, event.target.value)} />
  );
}

/**
 * Cabeçalho das tabelas com filtro estilo planilha: o nome da coluna (clicar ordena) e, sob ele, o campo do filtro.
 * No celular, onde o cabeçalho das tabelas em cartão some, os campos ficam atrás de "Filtrar e ordenar".
 * A linha dos nomes vem primeiro; as outras levam `column-extra-row` para table-labels.ts não as confundir com ela.
 */
export function ColumnHead({ columns, state, onFilter, onSort, onSortTo }: ColumnHeadProps) {
  const [open, setOpen] = useState(false);
  const count = Object.values(state.filters).filter((value) => value.trim()).length;

  function chooseSort(value: string) {
    const [key, dir] = value.split("|");
    const target: ColumnSort | null = key && (dir === "asc" || dir === "desc") ? { key, dir } : null;
    if (onSortTo) return onSortTo(target);
    const clicked = target?.key ?? state.sort?.key;
    if (!clicked) return;
    for (let click = clicksToReach(state.sort, target); click > 0; click -= 1) onSort(clicked);
  }
  return (
    <thead className="column-head" data-open={open || undefined}>
      <tr>
        {columns.map((column) => (
          <th key={column.key} title={column.title} aria-sort={column.kind ? ariaSort(state, column.key) : undefined}>
            {column.kind
              ? <button type="button" className="column-sort" onClick={() => onSort(column.key)}>{column.label}{arrow(state, column.key)}</button>
              : column.hideLabel ? <span className="visually-hidden">{column.label}</span> : column.label}
          </th>
        ))}
      </tr>
      <tr className="column-extra-row column-toggle-row">
        <th colSpan={columns.length}>
          <button type="button" className="ghost-button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>Filtrar e ordenar{count ? ` (${count})` : ""}</button>
          {open ? (
            <label className="column-sort-select">Ordenar por
              <select value={state.sort ? `${state.sort.key}|${state.sort.dir}` : ""} onChange={(event) => chooseSort(event.target.value)}>
                <option value="">Ordem da tela</option>
                {sortOptions(columns).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
          ) : null}
        </th>
      </tr>
      <tr className="column-extra-row column-filter-row">
        {columns.map((column) => (
          <th key={column.key}>
            {column.kind ? (
              <label>
                <span className="column-filter-label">{column.label}</span>
                <FilterField column={column} value={state.filters[column.key] ?? ""} onFilter={onFilter} />
              </label>
            ) : null}
          </th>
        ))}
      </tr>
    </thead>
  );
}

interface EmptyRowProps {
  readonly span: number;
  readonly active: boolean;
  readonly onClear: () => void;
  /** Aviso da própria tela quando não há filtro. */
  readonly message: string;
}

/** A tabela filtrada sem resultado continua na tela, senão o campo do filtro some junto. */
export function ColumnEmptyRow({ span, active, onClear, message }: EmptyRowProps) {
  return (
    <tr className="column-empty">
      <td colSpan={span}>
        {active ? <>Nada com esse filtro. <button type="button" className="link-button" onClick={onClear}>Limpar filtros</button></> : message}
      </td>
    </tr>
  );
}

interface TableFooterProps {
  readonly label: string;
  readonly active: boolean;
  readonly onClear: () => void;
  readonly page: number;
  readonly hasMore: boolean;
  readonly loading: boolean;
  readonly onPage: (page: number) => void;
  /** O servidor só olhou as linhas mais novas (teto da busca por coluna). */
  readonly truncated?: boolean;
}

export function TableFooter({ label, active, onClear, page, hasMore, loading, onPage, truncated }: TableFooterProps) {
  return (
    <>
      {truncated ? <p className="column-truncated" role="status">O filtro olhou só parte das linhas. Estreite o período ou a busca para alcançar as demais.</p> : null}
      {active ? <p className="column-clear"><button type="button" className="link-button" onClick={onClear}>Limpar filtros</button></p> : null}
      <ListPager label={label} page={page} hasMore={hasMore} loading={loading} onPage={onPage} />
    </>
  );
}
