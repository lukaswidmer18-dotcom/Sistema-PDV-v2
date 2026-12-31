/**
 * Filtro por coluna (campo sob o título) e ordenação pelo título das tabelas (ticket 30).
 * A mesma regra roda no navegador (listas que a tela tem inteiras) e no servidor (listas paginadas e exportações),
 * para o filtro nunca valer só para a página aberta.
 */

export type ColumnKind = "text" | "choice" | "number" | "date" | "instant";

export type CellValue = string | number | null | undefined;

export interface ColumnOption {
  readonly value: string;
  readonly label: string;
}

export interface Column<Row> {
  readonly key: string;
  readonly label: string;
  /** Sem tipo a coluna não filtra nem ordena (ações, fotos). */
  readonly kind?: ColumnKind;
  /** `date` devolve AAAA-MM-DD; `instant` devolve o horário ISO; `choice` devolve o `value` de uma das opções. */
  readonly value?: (row: Row) => CellValue;
  /** O que ordena quando não é o que filtra (a escolha filtra por id e ordena pelo nome). */
  readonly sortValue?: (row: Row) => CellValue;
  readonly options?: readonly ColumnOption[];
  /** Texto da opção que não filtra numa coluna `choice` ("Todas" se não vier). */
  readonly allLabel?: string;
  /** Título só para leitor de tela (coluna de botões). */
  readonly hideLabel?: boolean;
  /** Explicação que aparece ao parar o cursor no nome da coluna. */
  readonly title?: string;
}

export type SortDirection = "asc" | "desc";

export interface ColumnSort {
  readonly key: string;
  readonly dir: SortDirection;
}

export interface ColumnViewState {
  readonly filters: Readonly<Record<string, string>>;
  readonly sort: ColumnSort | null;
  /** Minutos somados ao UTC no fuso de quem olha (São Paulo: -180); só as colunas `instant` usam. */
  readonly offsetMinutes: number;
}

export const EMPTY_VIEW: ColumnViewState = { filters: {}, sort: null, offsetMinutes: 0 };
export const COLUMN_FILTER_MAX = 80;
const OFFSET_LIMIT = 14 * 60;

const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

export function foldText(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
}

/** Horário do banco (`AAAA-MM-DD HH:MM:SS`) é UTC; sem o `Z` o navegador o leria como hora local. */
function instantTime(value: CellValue): number {
  if (typeof value !== "string") return Number.NaN;
  return Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(value) ? `${value.replace(" ", "T")}Z` : value);
}

function localDay(value: CellValue, offsetMinutes: number): string {
  const time = instantTime(value);
  return Number.isNaN(time) ? "" : new Date(time + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

function matchesNumber(value: CellValue, filter: string): boolean {
  if (/^(>=|<=|>|<|=)?\s*-?$/.test(filter)) return true;
  // Como se escreve no Brasil: `1.234,56` tem ponto de milhar. Sem esse formato, o ponto vale como vírgula.
  const plain = filter.replace(/[0-9]{1,3}(?:\.[0-9]{3})+(?![0-9])/, (grouped) => grouped.replaceAll(".", ""));
  const parsed = /^(>=|<=|>|<|=)?\s*(-?[0-9]+(?:[.,][0-9]*)?)$/.exec(plain);
  if (!parsed || value === null || value === undefined || value === "") return false;
  const [, operator, digits] = parsed;
  const actual = Number(value);
  const wanted = Number(digits!.replace(",", "."));
  if (operator === ">") return actual > wanted;
  if (operator === ">=") return actual >= wanted;
  if (operator === "<") return actual < wanted;
  if (operator === "<=") return actual <= wanted;
  return actual === wanted;
}

export function matchesFilter(kind: ColumnKind, value: CellValue, filter: string, offsetMinutes: number): boolean {
  const wanted = filter.trim();
  if (!wanted) return true;
  if (kind === "number") return matchesNumber(value, wanted);
  if (kind === "choice") return String(value ?? "") === wanted;
  if (kind === "date") return String(value ?? "").slice(0, 10) === wanted;
  if (kind === "instant") return localDay(value, offsetMinutes) === wanted;
  return foldText(String(value ?? "")).includes(foldText(wanted));
}

const isEmpty = (value: CellValue): boolean => value === null || value === undefined || value === "";

function compareValues<Row>(column: Column<Row>, left: CellValue, right: CellValue): number {
  if (column.kind === "number") return Number(left) - Number(right);
  if (column.kind === "instant") return instantTime(left) - instantTime(right);
  const shown = (value: CellValue) => column.options?.find((option) => option.value === String(value))?.label ?? String(value);
  return collator.compare(shown(left), shown(right));
}

/** Filtra e ordena sem mexer na lista recebida. Vazio fica sempre por último. */
export function applyColumns<Row>(rows: readonly Row[], columns: readonly Column<Row>[], state: ColumnViewState): readonly Row[] {
  const active = columns.filter((column) => column.kind && column.value && state.filters[column.key]?.trim());
  const sorted = columns.find((column) => column.kind && column.value && column.key === state.sort?.key);
  if (!active.length && !sorted) return rows;
  const found = active.length
    ? rows.filter((row) => active.every((column) => matchesFilter(column.kind!, column.value!(row), state.filters[column.key]!, state.offsetMinutes)))
    : rows;
  if (!sorted) return found;
  const direction = state.sort!.dir === "desc" ? -1 : 1;
  const read = sorted.sortValue ?? sorted.value!;
  return [...found].sort((a, b) => {
    const left = read(a);
    const right = read(b);
    if (isEmpty(left) || isEmpty(right)) return Number(isEmpty(left)) - Number(isEmpty(right));
    return direction * compareValues(sorted, left, right);
  });
}

/** Cada clique no título: crescente, decrescente e de volta à ordem da tela. */
export function toggleSort(current: ColumnSort | null, key: string): ColumnSort | null {
  if (current?.key !== key) return { key, dir: "asc" };
  return current.dir === "asc" ? { key, dir: "desc" } : null;
}

/** Quantos cliques no título `target.key` levam da ordem atual à pedida (`null` é a ordem da tela). */
export function clicksToReach(current: ColumnSort | null, target: ColumnSort | null): number {
  if (!target) return !current ? 0 : current.dir === "asc" ? 2 : 1;
  if (current?.key !== target.key) return target.dir === "asc" ? 1 : 2;
  if (current.dir === target.dir) return 0;
  return target.dir === "desc" ? 1 : 2;
}

export function hasColumnView(state: ColumnViewState): boolean {
  return state.sort !== null || Object.values(state.filters).some((value) => value.trim() !== "");
}

/** Pedaço de URL (`f.<coluna>`, `csort`, `cdir`, `tzo`); vazio quando não há filtro nem ordem. */
export function columnQuery(state: ColumnViewState): string {
  if (!hasColumnView(state)) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(state.filters)) {
    if (value.trim()) params.set(`f.${key}`, value.trim());
  }
  if (state.sort) {
    params.set("csort", state.sort.key);
    params.set("cdir", state.sort.dir);
  }
  params.set("tzo", String(state.offsetMinutes));
  return params.toString();
}

/** Lê o pedido da URL no servidor; só entram as colunas declaradas. */
export function readColumnView<Row>(read: (name: string) => string | undefined, columns: readonly Column<Row>[]): ColumnViewState {
  const allowed = columns.filter((column) => column.kind);
  const filters = Object.fromEntries(
    allowed.map((column) => [column.key, (read(`f.${column.key}`) ?? "").trim().slice(0, COLUMN_FILTER_MAX)] as const).filter(([, value]) => value),
  );
  const key = read("csort");
  const dir = read("cdir");
  const sort = key && (dir === "asc" || dir === "desc") && allowed.some((column) => column.key === key) ? { key, dir } : null;
  const offset = Number(read("tzo") ?? 0);
  return { filters, sort, offsetMinutes: Number.isInteger(offset) && Math.abs(offset) <= OFFSET_LIMIT ? offset : 0 };
}

/** Teto de linhas que um filtro por coluna lê: cadastros (nunca deve ser alcançado) e listas que só crescem. */
export const CADASTRO_SCAN_MAX = 20_000;
export const HISTORY_SCAN_MAX = 5_000;

export interface ViewPage<Row> {
  readonly rows: readonly Row[];
  readonly page: number;
  readonly pageSize: number;
  readonly hasMore: boolean;
  /** A lista passou do teto de leitura: o filtro não olhou todas as linhas. */
  readonly truncated: boolean;
}

/** Filtra e ordena a lista lida e só então corta a página pedida. */
export function viewPage<Row>(rows: readonly Row[], columns: readonly Column<Row>[], state: ColumnViewState, page: number, pageSize: number, truncated = false): ViewPage<Row> {
  const found = applyColumns(rows, columns, state);
  const start = (page - 1) * pageSize;
  return { rows: found.slice(start, start + pageSize), page, pageSize, hasMore: found.length > start + pageSize, truncated };
}

/** O recorte por coluna em palavras, para o arquivo exportado e o registro de exportação. */
export function columnViewLabel<Row>(state: ColumnViewState, columns: readonly Column<Row>[]): string {
  const parts = columns
    .filter((column) => column.kind && state.filters[column.key]?.trim())
    .map((column) => {
      const value = state.filters[column.key]!.trim();
      return `${column.label}: ${column.options?.find((option) => option.value === value)?.label ?? value}`;
    });
  const sorted = columns.find((column) => column.key === state.sort?.key);
  if (sorted) parts.push(`ordem: ${sorted.label} ${state.sort!.dir === "asc" ? "crescente" : "decrescente"}`);
  return parts.join(" · ");
}
