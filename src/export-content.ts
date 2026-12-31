/**
 * Linhas da exportação dos relatórios de Conteúdo (spec pendencias-e-paineis, ticket 08): os mesmos filtros, visão, ordem e
 * escopo da tela, sem paginação. Sai só o que a tabela mostra; identificador interno não vai para o arquivo.
 */
import { applyColumns, columnViewLabel, readColumnView } from "./column-view";
import { contentColumns, type ContentRow } from "./content-columns";
import { parsePriceFilters, PRICE_BAND_LABELS, type PriceBand } from "./content-price-domain";
import { loadPriceReport } from "./content-price-service";
import { parseContentFilters, type ContentFilters } from "./content-report-domain";
import { loadBoxesReport, missingFilterTarget, type ContentScope } from "./content-report-service";
import { parseStockoutFilters } from "./content-stockout-domain";
import { loadStockoutReport } from "./content-stockout-service";
import { parseValidityFilters, VALIDITY_EXPIRY_LABELS, type ValiditySituation } from "./content-validity-domain";
import { loadValidityReport } from "./content-validity-service";
import { EXPORT_MAX_ROWS, type ExportReport, type ExportRow } from "./export-domain";
import type { ExportResult, ExportScope } from "./export-visits";
import { companyLocalDate } from "./performance-service";

type ContentReportKey = Extract<ExportReport, "boxes" | "validity" | "stockouts" | "prices">;
type Parsed = { ok: true; value: ContentFilters<string> & { expiry?: string; price?: string } } | { ok: false; error: string };
type Report = { columns: ReadonlyArray<{ key: string; label: string }>; rows: ReadonlyArray<object>; hasMore: boolean };
type Definition = {
  parse: (query: Record<string, string>, today: string) => Parsed;
  load: (db: D1Database, scope: ContentScope, filters: never) => Promise<Report>;
};

const DEFINITIONS: Record<ContentReportKey, Definition> = {
  boxes: { parse: parseContentFilters, load: (db, scope, filters) => loadBoxesReport(db, scope, filters, new Date(), EXPORT_MAX_ROWS) },
  validity: { parse: parseValidityFilters, load: (db, scope, filters) => loadValidityReport(db, scope, filters, new Date(), EXPORT_MAX_ROWS) },
  stockouts: { parse: parseStockoutFilters, load: (db, scope, filters) => loadStockoutReport(db, scope, filters, new Date(), EXPORT_MAX_ROWS) },
  prices: { parse: parsePriceFilters, load: (db, scope, filters) => loadPriceReport(db, scope, filters, new Date(), EXPORT_MAX_ROWS) },
};

const VIEW_LABELS: Record<string, string> = { promoters: "Por Promotor", pdvs: "Por PDV", visits: "Visitas", products: "Por Produto", regions: "Por Região", records: "Registros" };

const shown = (day: string) => day.split("-").reverse().join("/");

/** Nomes do que foi escolhido nos filtros; o alvo já foi conferido contra o escopo do perfil. */
async function filterLabels(db: D1Database, scope: ContentScope, filters: ContentFilters<string> & { expiry?: string; price?: string }): Promise<Array<[string, string]>> {
  const name = async (sql: string, ...values: Array<string | null>) => (values[0] ? (await db.prepare(sql).bind(...values).first<{ name: string }>())?.name ?? "Não encontrado" : "");
  // Promotor e PDV de outra Região não têm o nome revelado ao Supervisor, mesmo que ele informe o identificador.
  const [region, promoter, pdv, product] = await Promise.all([
    name("SELECT name FROM regions WHERE id=?1 AND company_id=?2", scope.regionId ?? filters.regionId, scope.companyId),
    name("SELECT username AS name FROM users WHERE id=?1 AND company_id=?2 AND (?3 IS NULL OR region_id=?3)", filters.promoterId, scope.companyId, scope.regionId),
    name("SELECT name FROM pdvs WHERE id=?1 AND company_id=?2 AND (?3 IS NULL OR region_id=?3)", filters.pdvId, scope.companyId, scope.regionId),
    name("SELECT name FROM products WHERE id=?1 AND company_id=?2", filters.productId, scope.companyId),
  ]);
  return [
    ["Período", `${shown(filters.from)} a ${shown(filters.to)}`],
    ["Visão", VIEW_LABELS[filters.view] ?? filters.view],
    ["Região", region || "Todas"],
    ["Promotor", promoter || "Todos"],
    ["PDV", pdv || filters.pdvQuery || "Todos"],
    ["Produto", product || "Todos"],
    ["Visitas", filters.situation === "completed" ? "Só completas" : "Completas e incompletas"],
    ...(filters.expiry && filters.expiry !== "all" ? [["Vencimento", VALIDITY_EXPIRY_LABELS[filters.expiry as ValiditySituation]] as [string, string]] : []),
    ...(filters.price && filters.price !== "all" ? [["Preço", PRICE_BAND_LABELS[filters.price as PriceBand]] as [string, string]] : []),
    ["Escopo", scope.regionId ? `Região ${region}` : "Empresa inteira"],
  ];
}

export const contentExporter = (report: ContentReportKey) => async (db: D1Database, scope: ExportScope, query: URLSearchParams): Promise<ExportResult> => {
  const definition = DEFINITIONS[report];
  const contentScope: ContentScope = { companyId: scope.companyId, regionId: scope.regionId };
  const parsed = definition.parse(Object.fromEntries(query), await companyLocalDate(db, scope.companyId));
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };
  const filters = { ...parsed.value, page: 1 };
  const missing = await missingFilterTarget(db, contentScope, filters);
  if (missing) return { ok: false, status: 404, error: missing };
  const result = await definition.load(db, contentScope, filters as never);
  if (result.hasMore) return { ok: false, status: 413, error: `A exportação passa de ${EXPORT_MAX_ROWS.toLocaleString("pt-BR")} linhas. Reduza o período ou os filtros.` };
  const columnDefinitions = contentColumns(filters.view, result.columns);
  const view = readColumnView((name) => query.get(name) ?? undefined, columnDefinitions);
  const shownColumns = columnViewLabel(view, columnDefinitions);
  const listed = applyColumns(result.rows as ContentRow[], columnDefinitions, view);
  const rows = listed.map((row): ExportRow => Object.fromEntries(result.columns.map(({ key }) => [key, (row as ExportRow)[key] ?? null])));
  const labels = await filterLabels(db, contentScope, filters);
  return { ok: true, columns: result.columns, rows, filters: shownColumns ? [...labels, ["Colunas", shownColumns]] : labels };
};
