/**
 * Monta o arquivo da exportação no navegador (spec pendencias-e-paineis, ticket 08): colunas de cada relatório, .xlsx com
 * a aba "Filtros" e CSV. Toda célula passa pela proteção contra fórmula, inclusive a dos filtros.
 */
import { formatDate, visitStatusLabel } from "./app-helpers";
import { PRICE_BAND_LABELS, type PriceBand } from "./content-price-domain";
import { dataUntilText } from "./content-report-domain";
import { VALIDITY_EXPIRY_LABELS, type ValiditySituation } from "./content-validity-domain";
import { REPORT_LABELS, type ExportFormat, type ExportPayload, type ExportReport, type ExportRow, type ExportValue } from "./export-domain";
import { neutralizeFormula, toCsv } from "./import-domain";
import { buildXlsx } from "./import-xlsx";

type Cell = string | number;
type Column = { header: string; width: number; text?: boolean; value: (row: ExportRow) => Cell };

const plain = (value: ExportValue | undefined) => (value === null || value === undefined || value === "" ? "" : String(value));
const day = (value: ExportValue | undefined) => plain(value).split("-").reverse().join("/");
const moment = (value: ExportValue | undefined) => (value ? formatDate(String(value)) : "");

const VISIT_COLUMNS: readonly Column[] = [
  { header: "Promotor", width: 24, value: (row) => plain(row.promoter) },
  { header: "PDV", width: 32, value: (row) => plain(row.pdv) },
  { header: "Clifor", width: 14, text: true, value: (row) => plain(row.clifor) },
  { header: "Dia", width: 12, value: (row) => day(row.day) },
  { header: "Início", width: 18, value: (row) => moment(row.startedAt) },
  { header: "Fim", width: 18, value: (row) => moment(row.completedAt) },
  { header: "Situação", width: 18, value: (row) => [visitStatusLabel(plain(row.status)), row.annulled ? "Anulada" : ""].filter(Boolean).join(" · ") },
  { header: "Ordem na Rota", width: 18, value: (row) => (row.sequence === "off_route" ? "Fora da Rota" : row.sequence === "out_of_order" ? "Fora de ordem" : "") },
  { header: "Caixas", width: 10, value: (row) => (typeof row.boxes === "number" ? row.boxes : "") },
  { header: "Fotos", width: 10, value: (row) => (row.photosRequired === null || row.photosRequired === undefined ? "" : `${plain(row.photosMet)} de ${plain(row.photosRequired)}`) },
  { header: "Motivo", width: 40, value: (row) => plain(row.reason) },
];

/** Como a tela escreve cada coluna dos relatórios de Conteúdo; o que não está aqui sai como veio (número como número). */
const SHOWN: Record<string, (value: ExportValue) => string> = {
  day, expiration: day,
  createdAt: moment, resolvedAt: moment, decidedAt: moment,
  situation: (value) => visitStatusLabel(plain(value)),
  expiry: (value) => VALIDITY_EXPIRY_LABELS[value as ValiditySituation] ?? "",
  band: (value) => PRICE_BAND_LABELS[value as PriceBand] ?? "",
};
const UNITS: Record<string, string> = { observed: "R$", suggested: "R$", competitorPrice: "R$", difference: "%", competitorDifference: "%", coverage: "%", overduePercent: "%" };
const WIDE = new Set(["name", "pdv", "product", "products", "promoter", "observation", "competitor", "region", "reason", "lastVisit", "email", "address", "detail", "item", "note", "decisionNote", "routeNote", "incompleteReason"]);

function columnsOf(payload: ExportPayload): readonly Column[] {
  if (!payload.columns) return VISIT_COLUMNS;
  return payload.columns.map(({ key, label }) => ({
    header: UNITS[key] ? `${label} (${UNITS[key]})` : label,
    width: WIDE.has(key) ? 32 : 16,
    text: key === "clifor",
    value: (row) => (typeof row[key] === "number" ? (row[key] as number) : SHOWN[key] ? SHOWN[key](row[key] ?? null) : plain(row[key])),
  }));
}

function table(payload: ExportPayload): Cell[][] {
  const columns = columnsOf(payload);
  return [columns.map((column) => column.header), ...payload.rows.map((row) => columns.map((column) => column.value(row)))];
}

function filterRows(payload: ExportPayload): string[][] {
  return [
    ...payload.filters.map(([name, value]) => [name, value]),
    ["Linhas", String(payload.rows.length)],
    ["Gerado em", new Date(payload.generatedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })],
    ["Dados até", dataUntilText(payload.generatedAt).replace("dados até ", "")],
  ];
}

const safe = (rows: Cell[][]) => rows.map((cells) => cells.map((cell) => (typeof cell === "number" ? cell : neutralizeFormula(cell))));
/** No CSV do Excel em português o decimal é vírgula. */
const DECIMAL = new Intl.NumberFormat("pt-BR", { useGrouping: false, maximumFractionDigits: 4 });
const written = (cell: Cell) => (typeof cell === "number" ? DECIMAL.format(cell) : cell);

export function buildExportXlsx(payload: ExportPayload): Uint8Array {
  const columns = columnsOf(payload);
  return buildXlsx([
    { name: REPORT_LABELS[payload.report], rows: safe(table(payload)), widths: columns.map((column) => column.width), textColumns: columns.flatMap((column, index) => (column.text ? [index] : [])) },
    { name: "Filtros", rows: safe([["Filtro", "Valor"], ...filterRows(payload)]), widths: [22, 48] },
  ]);
}

/** CSV não tem abas: os filtros vão depois dos dados, separados por uma linha vazia. */
export function buildExportCsv(payload: ExportPayload): string {
  return toCsv([...table(payload).map((cells) => cells.map(written)), [""], ["Filtros"], ...filterRows(payload)]);
}

export function exportFileName(report: ExportReport, format: ExportFormat, generatedAt: string): string {
  const name = REPORT_LABELS[report].toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-");
  return `${name}-${generatedAt.slice(0, 10)}.${format}`;
}
