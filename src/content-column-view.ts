/**
 * Filtro por coluna e ordem pelo título nos relatórios de Conteúdo (ticket 30). Valem para o recorte inteiro, então o
 * relatório é lido até o teto, filtrado e só então cortado na página. Sem filtro a consulta é a de sempre.
 */
import { HISTORY_SCAN_MAX, readColumnView, viewPage, type ColumnViewState } from "./column-view";
import { contentColumns, type ContentRow } from "./content-columns";
import { CONTENT_PAGE_SIZE } from "./content-report-domain";

type Report = {
  view: string; page: number; pageSize: number; hasMore: boolean;
  columns: ReadonlyArray<{ key: string; label: string }>; rows: ContentRow[];
};

export async function contentColumnReport<R extends Report>(
  query: Record<string, string | undefined>, page: number, load: (page: number, pageSize: number) => Promise<R>,
): Promise<R & { truncated?: boolean }> {
  if (!Object.keys(query).some((key) => key.startsWith("f.") || key === "csort")) return load(page, CONTENT_PAGE_SIZE);
  const all = await load(1, HISTORY_SCAN_MAX);
  const columns = contentColumns(all.view, all.columns);
  const state: ColumnViewState = readColumnView((name) => query[name], columns);
  const found = viewPage(all.rows, columns, state, page, CONTENT_PAGE_SIZE, all.hasMore);
  return { ...all, page: found.page, pageSize: found.pageSize, hasMore: found.hasMore, truncated: found.truncated, rows: [...found.rows] };
}
