import { formatDate, visitStatusLabel } from "./app-helpers";
import { Suspense } from "react";
import { EmptyState, VisitScorePanel } from "./app-shared";
import type { PromoterView } from "./use-promoter-app";

export function HistoryTab({ view }: { view: PromoterView }) {
  const { history, scoreVisitId, setScoreVisitId, online, loading } = view;
  return history.length ? (
    <section className="panel data-panel">
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>PDV</th>
              <th>Data</th>
              <th>Status</th>
              <th>Caixas</th>
              <th>Nota</th>
              <th>Motivo</th>
            </tr>
          </thead>
          <tbody>
            {history.map((visit) => (
              <tr key={visit.id}>
                <td>{visit.pdv_name}</td>
                <td>{formatDate(visit.started_at)}</td>
                <td>{visitStatusLabel(visit.status)}</td>
                <td>{visit.boxes_generated ?? "—"}</td>
                <td>
                  {visit.status === "COMPLETED" ? (
                    <button
                      className="link-button inline"
                      type="button"
                      aria-expanded={scoreVisitId === visit.id}
                      onClick={() => setScoreVisitId(scoreVisitId === visit.id ? null : visit.id)}
                    >
                      {scoreVisitId === visit.id ? "Ocultar nota" : online ? "Ver nota" : "Nota ao voltar a conexão"}
                    </button>
                  ) : (
                    "Sem nota"
                  )}
                </td>
                <td>{visit.incomplete_reason || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {scoreVisitId && history.some((visit) => visit.id === scoreVisitId) ? (
        <Suspense
          fallback={
            <div className="visits-table-skeleton" aria-label="Carregando nota">
              <span className="skeleton-line" />
            </div>
          }
        >
          <VisitScorePanel visitId={scoreVisitId} />
        </Suspense>
      ) : null}
    </section>
  ) : (
    <section className="panel single-panel">
      <EmptyState
        title={loading ? "Carregando..." : "Nenhuma Visita nos últimos 7 dias"}
        description={loading ? "Buscando seu histórico." : "As Visitas que você concluir ou encerrar como incompleta aparecem aqui."}
      />
    </section>
  );
}
