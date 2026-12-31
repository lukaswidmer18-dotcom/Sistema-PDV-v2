import { useEffect, useMemo, useState } from "react";
import { applyColumns, columnQuery, hasColumnView, toggleSort, type Column, type ColumnSort, type ColumnViewState } from "./column-view";
import { LOCAL_PAGE_SIZE, localPage } from "./local-page";

export interface ColumnControl {
  readonly state: ColumnViewState;
  /** Pedaço de URL para o servidor; nas telas paginadas por ele, só muda depois de uma pausa na digitação. */
  readonly query: string;
  readonly active: boolean;
  /** Já houve filtro ou ordem nesta tela: a tabela fica montada, para o campo não perder o foco ao ser apagado. */
  readonly touched: boolean;
  readonly setFilter: (key: string, value: string) => void;
  readonly toggleSort: (key: string) => void;
  readonly clear: () => void;
  /** Tira só a ordem escolhida (a tela passa a ordenar por conta própria). */
  readonly clearSort: () => void;
}

const NO_FILTERS: Readonly<Record<string, string>> = {};

export function useColumnState(debounceMs = 0): ColumnControl {
  const [filters, setFilters] = useState<Readonly<Record<string, string>>>(NO_FILTERS);
  const [sort, setSort] = useState<ColumnSort | null>(null);
  const state = useMemo<ColumnViewState>(() => ({ filters, sort, offsetMinutes: -new Date().getTimezoneOffset() }), [filters, sort]);
  const immediate = columnQuery(state);
  const [delayed, setDelayed] = useState("");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!debounceMs) return;
    // Limpar vale na hora; só a digitação espera a pausa.
    if (!immediate) {
      setDelayed("");
      return;
    }
    const timer = setTimeout(() => setDelayed(immediate), debounceMs);
    return () => clearTimeout(timer);
  }, [immediate, debounceMs]);

  return {
    state,
    query: !debounceMs ? immediate : immediate ? delayed : "",
    active: hasColumnView(state),
    touched,
    setFilter: (key, value) => {
      setTouched(true);
      setFilters((current) => ({ ...current, [key]: value }));
    },
    toggleSort: (key) => {
      setTouched(true);
      setSort((current) => toggleSort(current, key));
    },
    clearSort: () => setSort(null),
    clear: () => {
      setFilters(NO_FILTERS);
      setSort(null);
    },
  };
}

/** Tabela cujas linhas a tela já tem inteiras: filtra, ordena e pagina aqui. */
export function useColumnView<Row>(rows: readonly Row[], columns: readonly Column<Row>[], pageSize: number = LOCAL_PAGE_SIZE) {
  const control = useColumnState();
  const [requested, setRequested] = useState(1);
  const found = applyColumns(rows, columns, control.state);
  const shown = localPage(found, requested, pageSize);

  useEffect(() => setRequested(1), [control.query]);

  return { ...control, columns, rows: shown.rows, found, page: shown.page, hasMore: shown.hasMore, goToPage: setRequested };
}
