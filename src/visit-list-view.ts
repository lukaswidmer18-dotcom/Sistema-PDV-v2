/**
 * Página da tela Visitas com filtro por coluna ou ordem pelo título (ticket 30). Os dois valem para Visitas e paradas sem
 * Visita juntas, então a lista é lida inteira (até o teto), filtrada e só então cortada na página.
 */
import { HISTORY_SCAN_MAX, viewPage, type ColumnViewState, type ViewPage } from "./column-view";
import { isMissedStop, type MissedStopRow } from "./missed-stops-model";
import { VISIT_COLUMNS, type VisitColumnRow } from "./visit-columns";
import { loadVisitList, type VisitListQuery } from "./visit-list-service";
import { loadVisitPhotoCountsInBatches } from "./visit-photo-counts";

const isVisit = (row: VisitColumnRow) => !isMissedStop(row as unknown as MissedStopRow);

export async function loadVisitColumnPage(
  db: D1Database, query: Omit<VisitListQuery, "window">, view: ColumnViewState, page: number, pageSize: number,
): Promise<ViewPage<VisitColumnRow>> {
  const all = await loadVisitList(db, { ...query, window: { offset: 0, size: HISTORY_SCAN_MAX } });
  const rows = all.rows as readonly VisitColumnRow[];
  const withPhotos = async (list: readonly VisitColumnRow[]) => {
    const counts = await loadVisitPhotoCountsInBatches(db, query.companyId, list.filter(isVisit).map((row) => String(row.id)));
    return list.map((row) => (isVisit(row) ? { ...row, photos: counts.get(String(row.id)) } : row));
  };
  // A conta de fotos da lista inteira só é feita quando a coluna Fotos manda; senão, só a da página.
  if (view.filters.photos || view.sort?.key === "photos") return viewPage(await withPhotos(rows), VISIT_COLUMNS, view, page, pageSize, all.hasMore);
  const found = viewPage(rows, VISIT_COLUMNS, view, page, pageSize, all.hasMore);
  return { ...found, rows: await withPhotos(found.rows) };
}
