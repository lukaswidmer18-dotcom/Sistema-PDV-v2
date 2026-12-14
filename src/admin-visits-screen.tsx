import { lazy, Suspense, useEffect, useState } from "react";
import { type Visit } from "./app-types";
import { type FieldPackage } from "./field-package";
import { formatCurrency, formatDate, requestJson, visitStatusLabel } from "./app-helpers";
import { EmptyState, ErrorNotice, PanelHeading, VisitScorePanel } from "./app-shared";
import { formSections } from "./form-fields-model";
import { AdminLunchPanel } from "./admin-lunch-panel";

const VisitPhotosPanel = lazy(() => import("./visit-photos-panel").then((module) => ({ default: module.VisitPhotosPanel })));

export function VisitsScreen() {
  const [rows, setRows] = useState<Visit[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Visit | null>(null);
  const [records, setRecords] = useState<FieldPackage["formRecords"]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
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
  useEffect(() => {
    if (!selected) {
      setRecords([]);
      setDetailError("");
      return;
    }
    let current = true;
    setDetailLoading(true);
    setDetailError("");
    requestJson<{ records: FieldPackage["formRecords"] }>(`/api/visits/${selected.id}/form-records`)
      .then((data) => {
        if (current) setRecords(data.records);
      })
      .catch((cause) => {
        if (current) setDetailError(cause instanceof Error ? cause.message : "Não foi possível carregar os registros");
      })
      .finally(() => {
        if (current) setDetailLoading(false);
      });
    return () => {
      current = false;
    };
  }, [selected?.id]);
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
      {selected ? (
        <section className="visit-detail" aria-label={`Registros da visita em ${selected.pdv_name}`}>
          <div className="visit-detail-head">
            <div>
              <p className="eyebrow">Registros da visita</p>
              <h3>{selected.pdv_name}</h3>
              <p>
                {selected.promoter_name} · {formatDate(selected.started_at)}
              </p>
            </div>
            <button className="ghost-button" type="button" onClick={() => setSelected(null)}>
              Fechar
            </button>
          </div>
          {detailLoading ? (
            <div className="visits-table-skeleton" aria-label="Carregando registros">
              <span className="skeleton-line" />
              <span className="skeleton-line" />
            </div>
          ) : null}
          {detailError ? (
            <p className="form-error" role="alert">
              {detailError}
            </p>
          ) : null}
          {!detailLoading && !detailError ? (
            records.length ? (
              <div className="visit-detail-list">
                {records.map((record) => (
                  <article key={record.id}>
                    <div>
                      <span className="visit-detail-kind">
                        {formSections.find((section) => section.kind === record.kind)?.title ?? record.kind}
                      </span>
                      <strong>{record.product_name ?? "Produto"}</strong>
                      <small>{formatDate(record.created_at)}</small>
                    </div>
                    <p>
                      {record.kind === "validity"
                        ? `Validade ${record.expiration_date?.split("-").reverse().join("/") ?? "—"} · ${record.quantity} unidade(s)`
                        : record.kind === "stockout"
                          ? record.observation || "Ruptura registrada"
                          : `Preço observado ${formatCurrency(record.observed_price)}${record.competitor_name ? ` · ${record.competitor_name}: ${formatCurrency(record.competitor_price)}` : ""}`}
                    </p>
                    {record.extras.length ? (
                      <dl>
                        {record.extras.map((answer) => (
                          <div key={answer.key}>
                            <dt>{answer.label}</dt>
                            <dd>{typeof answer.value === "boolean" ? (answer.value ? "Sim" : "Não") : String(answer.value)}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : (
              <p className="form-note">Nenhum formulário registrado nesta Visita.</p>
            )
          ) : null}
          <Suspense
            fallback={
              <div className="visits-table-skeleton" aria-label="Carregando nota">
                <span className="skeleton-line" />
              </div>
            }
          >
            <VisitScorePanel visitId={selected.id} />
          </Suspense>
          <Suspense
            fallback={
              <div className="visits-table-skeleton" aria-label="Carregando fotos">
                <span className="skeleton-line" />
              </div>
            }
          >
            <VisitPhotosPanel visitId={selected.id} />
          </Suspense>
        </section>
      ) : null}
    </section>
  );
}
