import { formatDate, visitStatusLabel } from "./app-helpers";
import { Suspense, lazy, useState } from "react";
import { EmptyState, VisitScorePanel } from "./app-shared";
import { ListPager } from "./list-pager";
import { localPage } from "./local-page";
import { visitSendStatus } from "./queue-status";
import { hasVisitFactPending } from "./offline-visit";
import type { PromoterView } from "./use-promoter-app";

const VisitPhotosPanel = lazy(() => import("./visit-photos-panel").then((module) => ({ default: module.VisitPhotosPanel })));

/** "Enviada" só com a fila lida por inteiro e sem item ilegível; antes disso a tela não afirma nada. */
function sendColumn(view: PromoterView, visitId: string): string {
  const { outbox } = view;
  if (!outbox.ready) return "—";
  const status = visitSendStatus([...outbox.items, ...outbox.removals], outbox.photos, visitId);
  return status.sent && outbox.problem ? "—" : status.label;
}

export function HistoryTab({ view }: { view: PromoterView }) {
  const { history, scoreVisitId, setScoreVisitId, online, loading, outbox } = view;
  const [answersVisitId, setAnswersVisitId] = useState<string | null>(null);
  const [requestedPage, setRequestedPage] = useState(1);
  const { rows, page, hasMore } = localPage(history, requestedPage);
  return history.length ? (
    <section className="panel data-panel">
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>PDV</th>
              <th>Data</th>
              <th>Status</th>
              <th>Envio</th>
              <th>Caixas</th>
              <th>Nota</th>
              <th>Respostas</th>
              <th>Motivo</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((visit) => (
              <tr key={visit.id}>
                <td>{visit.pdv_name}</td>
                <td>{formatDate(visit.started_at)}</td>
                <td>{visit.annulled_at ? `${visitStatusLabel(visit.status)} · Anulada` : visitStatusLabel(visit.status)}</td>
                <td>{sendColumn(view, visit.id)}</td>
                <td>{visit.boxes_generated ?? "—"}</td>
                <td>
                  {visit.status === "COMPLETED" && !visit.annulled_at && !hasVisitFactPending(outbox.items, visit.id) ? (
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
                <td>
                  {visit.status === "COMPLETED" && !visit.annulled_at && !hasVisitFactPending(outbox.items, visit.id) ? (
                    <button
                      className="link-button inline"
                      type="button"
                      aria-expanded={answersVisitId === visit.id}
                      onClick={() => setAnswersVisitId(answersVisitId === visit.id ? null : visit.id)}
                    >
                      {answersVisitId === visit.id ? "Ocultar respostas" : online ? "Ver respostas" : "Respostas ao voltar a conexão"}
                    </button>
                  ) : (
                    "—"
                  )}
                </td>
                <td>{visit.annulled_at ? `Anulada: ${visit.annulment_reason ?? "sem motivo registrado"}` : visit.incomplete_reason || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ListPager page={page} hasMore={hasMore} loading={false} onPage={setRequestedPage} label="Páginas do histórico" />
      {answersVisitId && online && rows.some((visit) => visit.id === answersVisitId) ? (
        <Suspense fallback={<div className="visits-table-skeleton" aria-label="Carregando respostas"><span className="skeleton-line" /></div>}>
          <VisitPhotosPanel visitId={answersVisitId} />
        </Suspense>
      ) : null}
      {scoreVisitId && rows.some((visit) => visit.id === scoreVisitId) ? (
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
