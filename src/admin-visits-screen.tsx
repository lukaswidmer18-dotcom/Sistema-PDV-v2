import { useCallback, useEffect, useState } from "react";
import { type Visit } from "./app-types";
import { formatDate, requestJson, sequenceMarkLabel, visitStatusLabel } from "./app-helpers";
import { EmptyState, ErrorNotice, PanelHeading } from "./app-shared";
import { AdminLunchPanel } from "./admin-lunch-panel";
import { VisitDetailSwap } from "./visit-detail-panel";
import { ExportButtons } from "./export-buttons";
import { VisitPhotoCountCell } from "./visit-photo-count-cell";
import type { VisitPhotoCount } from "./visit-photo-counts";
import { isMissedStop, missedStopReason, routeDayLabel, type MissedStopRow } from "./missed-stops-model";
import { VisitFilterBar, type PromoterOption } from "./visit-filter-bar";
import { EMPTY_VISIT_FILTERS, changeVisitFilters, hasActiveVisitFilters, parseStoredVisitFilters, visitFiltersProblem, visitsQuery, type VisitFilterState } from "./visit-filters-model";
import { usePersistedState } from "./use-persisted-state";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { useColumnState } from "./use-column-view";
import { VISIT_COLUMNS } from "./visit-columns";

/** Visita como o painel a recebe: com a conta de fotos. */
type ListedVisit = Visit & { photos?: VisitPhotoCount };

/** Filtros e página guardados por usuário (12 h): sobrevivem à troca de menu, ao F5 e a reabrir o navegador. */
export function VisitsScreen({ userId, canPickPromoter }: { userId: string; canPickPromoter: boolean }) {
  const [filters, setFilters] = usePersistedState<VisitFilterState>(userId, "visitas-admin", EMPTY_VISIT_FILTERS, parseStoredVisitFilters);
  const [promoters, setPromoters] = useState<PromoterOption[]>([]);
  const [rows, setRows] = useState<Array<ListedVisit | MissedStopRow>>([]);
  const [hasMore, setHasMore] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const columns = useColumnState(300);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Visit | null>(null);
  // Sobe quando o detalhe muda uma Visita (encerrar), para a lista buscar de novo.
  const [revision, setRevision] = useState(0);
  const page = filters.page;
  const change = useCallback((next: Partial<VisitFilterState>) => setFilters((current) => changeVisitFilters(current, next)), [setFilters]);
  const clear = () => {
    setFilters(EMPTY_VISIT_FILTERS);
    columns.clear();
  };
  // Filtro ou ordem de coluna novos voltam para a primeira página.
  const firstPage = () => {
    if (page !== 1) change({ page: 1 });
  };
  const filterColumn = (key: string, value: string) => {
    columns.setFilter(key, value);
    firstPage();
  };
  const sortColumn = (key: string) => {
    columns.toggleSort(key);
    firstPage();
  };
  const problem = visitFiltersProblem(filters);
  const query = [visitsQuery(filters), columns.query].filter(Boolean).join("&");
  useEffect(() => {
    if (!canPickPromoter) return;
    let current = true;
    requestJson<{ promoters: Array<{ id: string; username: string }> }>("/api/promoters")
      .then((data) => {
        if (current) setPromoters(data.promoters.map((promoter) => ({ id: promoter.id, name: promoter.username })));
      })
      .catch(() => {
        if (current) setPromoters([]);
      });
    return () => {
      current = false;
    };
  }, [canPickPromoter]);
  useEffect(() => {
    if (problem) {
      setRows([]);
      setHasMore(false);
      setLoading(false);
      return;
    }
    let current = true;
    setLoading(true);
    requestJson<{ visits: Array<ListedVisit | MissedStopRow>; hasMore: boolean; truncated?: boolean }>(query)
      .then((data) => {
        if (current) {
          if (data.visits.length === 0 && page > 1) {
            // A página guardada deixou de existir (poucas visitas hoje): volta uma.
            setFilters((state) => ({ ...state, page: Math.max(1, state.page - 1) }));
            return;
          }
          setRows(data.visits);
          setHasMore(data.hasMore);
          setTruncated(Boolean(data.truncated));
          setError("");
        }
      })
      .catch((e) => {
        if (current) {
          setRows([]);
          setHasMore(false);
          setError(e instanceof Error ? e.message : "Erro ao carregar visitas");
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [query, problem, page, setFilters, revision]);
  return (
    <section className="panel data-panel">
      <VisitDetailSwap visit={selected} onClose={() => setSelected(null)} onChanged={() => setRevision((current) => current + 1)}>
        <PanelHeading eyebrow="Operação de campo" title="Visitas" action={<ExportButtons report="visits" query={query.slice(query.indexOf("?") + 1)} disabled={Boolean(problem) || loading || !rows.length} />} />
        <VisitFilterBar filters={filters} promoters={promoters} onChange={change} onClear={clear} />
        <ErrorNotice error={error} />
        <div className="table-wrap">
          {loading && !rows.length && !columns.touched ? (
            <div className="visits-table-skeleton" aria-label="Carregando visitas">
              <span className="skeleton-line" />
              <span className="skeleton-line" />
              <span className="skeleton-line" />
              <span className="skeleton-line" />
            </div>
          ) : (
            <table>
              <ColumnHead columns={VISIT_COLUMNS} state={columns.state} onFilter={filterColumn} onSort={sortColumn} />
              <tbody>
                {!rows.length && !loading && columns.touched ? <ColumnEmptyRow span={VISIT_COLUMNS.length} active={columns.active} onClear={columns.clear} message="Nenhuma visita." /> : null}
                {rows.map((row) => isMissedStop(row) ? (
                  <tr key={row.id}>
                    <td>{row.promoter_name}</td>
                    <td>
                      {row.pdv_name}
                      <small>{row.clifor}</small>
                    </td>
                    <td>{routeDayLabel(row.local_date)}</td>
                    <td>—</td>
                    <td><span className="status-chip status-not_attended">{visitStatusLabel(row.status)}</span></td>
                    <td>—</td>
                    <td>—</td>
                    <td>{missedStopReason(row)}</td>
                    <td>—</td>
                  </tr>
                ) : (
                  <tr key={row.id}>
                    <td>{row.promoter_name}</td>
                    <td>
                      {row.pdv_name}
                      <small>{row.clifor}</small>
                      {row.sequence_mark ? <span className="status-chip visit-sequence-chip">{sequenceMarkLabel(row.sequence_mark)}</span> : null}
                    </td>
                    <td>{formatDate(row.started_at)}</td>
                    <td>{formatDate(row.completed_at)}</td>
                    <td>
                      <span className={`status-chip status-${row.status.toLowerCase()}`}>{visitStatusLabel(row.status)}</span>
                      {row.annulled_at ? <span className="status-chip visit-sequence-chip">Anulada</span> : null}
                    </td>
                    <td>{row.boxes_generated ?? "—"}</td>
                    <td><VisitPhotoCountCell photos={row.photos} finished={row.status !== "IN_PROGRESS" && !row.annulled_at} /></td>
                    <td>{row.annulment_reason || row.incomplete_reason || "—"}</td>
                    <td>
                      <button className="ghost-button" type="button" onClick={() => setSelected({ ...row })}>
                        Detalhes
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!loading && !rows.length && !problem && !columns.active ? (
            hasActiveVisitFilters(filters) ? (
              <EmptyState title="Nenhuma visita com esses filtros" description="Mude ou limpe os filtros para ver outras visitas." />
            ) : (
              <EmptyState title="Nenhuma visita" description="As visitas dos promotores aparecerão aqui." />
            )
          ) : null}
        </div>
        <TableFooter label="Páginas de visitas" active={columns.active} onClear={columns.clear} page={page} hasMore={hasMore} loading={loading} onPage={(target) => change({ page: target })} truncated={truncated} />
        <AdminLunchPanel />
      </VisitDetailSwap>
    </section>
  );
}
