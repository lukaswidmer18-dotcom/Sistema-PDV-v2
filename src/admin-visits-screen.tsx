import { useEffect, useState } from "react";
import { type Visit } from "./app-types";
import { formatDate, requestJson, visitStatusLabel } from "./app-helpers";
import { EmptyState, ErrorNotice, PanelHeading } from "./app-shared";
import { AdminLunchPanel } from "./admin-lunch-panel";
import { VisitDetailPanel } from "./visit-detail-panel";

export function VisitsScreen() {
  const [rows, setRows] = useState<Visit[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Visit | null>(null);
  useEffect(() => {
    let current = true;
    setLoading(true);
    requestJson<{ visits: Visit[]; hasMore: boolean }>(`/api/visits?audit=1&page=${page}&pageSize=50`)
      .then((data) => {
        if (current) {
          setRows(data.visits);
          setHasMore(data.hasMore);
          setError("");
        }
      })
      .catch((e) => {
        if (current) setError(e instanceof Error ? e.message : "Erro ao carregar visitas");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [page]);
  return (
    <section className="panel data-panel">
      <PanelHeading eyebrow="Operação de campo" title="Visitas" />
      <ErrorNotice error={error} />
      <div className="table-wrap">
        {loading && !rows.length ? (
          <div className="visits-table-skeleton" aria-label="Carregando visitas">
            <span className="skeleton-line" />
            <span className="skeleton-line" />
            <span className="skeleton-line" />
            <span className="skeleton-line" />
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Promotor</th>
                <th>PDV</th>
                <th>Início</th>
                <th>Fim</th>
                <th>Status</th>
                <th>Caixas</th>
                <th>Motivo</th>
                <th>Posição final</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.promoter_name}</td>
                  <td>
                    {row.pdv_name}
                    <small>{row.clifor}</small>
                  </td>
                  <td>{formatDate(row.started_at)}</td>
                  <td>{formatDate(row.completed_at)}</td>
                  <td>
                    <span className={`status-chip status-${row.status.toLowerCase()}`}>{visitStatusLabel(row.status)}</span>
                  </td>
                  <td>{row.boxes_generated ?? "—"}</td>
                  <td>{row.incomplete_reason || "—"}</td>
                  <td>
                    {row.end_latitude != null && row.end_longitude != null
                      ? row.end_latitude.toFixed(5) +
                        ", " +
                        row.end_longitude.toFixed(5) +
                        (row.end_accuracy == null ? "" : " (±" + Math.round(row.end_accuracy) + " m)")
                      : "—"}
                  </td>
                  <td>
                    <button className="ghost-button" type="button" onClick={() => setSelected(row)}>
                      Detalhes
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!loading && !rows.length ? <EmptyState title="Nenhuma visita" description="As visitas dos promotores aparecerão aqui." /> : null}
      </div>
      <nav className="pagination-controls" aria-label="Páginas de visitas">
        <button
          className="ghost-button"
          type="button"
          onClick={() => setPage((current) => Math.max(1, current - 1))}
          disabled={page === 1 || loading}
        >
          Anterior
        </button>
        <span>Página {page}</span>
        <button className="ghost-button" type="button" onClick={() => setPage((current) => current + 1)} disabled={!hasMore || loading}>
          Próxima
        </button>
      </nav>
      <AdminLunchPanel />
      {selected ? <VisitDetailPanel visit={selected} onClose={() => setSelected(null)} /> : null}
    </section>
  );
}
