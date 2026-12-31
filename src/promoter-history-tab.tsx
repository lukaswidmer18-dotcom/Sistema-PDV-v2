import { formatDate, visitStatusLabel } from "./app-helpers";
import { Suspense, lazy, useState } from "react";
import { EmptyState, VisitScorePanel } from "./app-shared";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { useColumnView } from "./use-column-view";
import type { Column } from "./column-view";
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

type HistoryVisit = PromoterView["history"][number];

const STATUS_OPTIONS = ["IN_PROGRESS", "COMPLETED", "INCOMPLETE", "NOT_ATTENDED", "ANNULLED"]
  .map((value) => ({ value, label: value === "ANNULLED" ? "Anulada" : visitStatusLabel(value) }));

const reasonText = (visit: HistoryVisit) => (visit.annulled_at ? `Anulada: ${visit.annulment_reason ?? "sem motivo registrado"}` : visit.incomplete_reason || "—");

/** Filtra e ordena no aparelho: vale sem conexão. Nota e Respostas são botões, não têm o que filtrar. */
function historyColumns(view: PromoterView): Column<HistoryVisit>[] {
  return [
    { key: "pdv", label: "PDV", kind: "text", value: (visit) => visit.pdv_name },
    { key: "date", label: "Data", kind: "instant", value: (visit) => visit.started_at },
    { key: "status", label: "Status", kind: "choice", allLabel: "Todos", value: (visit) => (visit.annulled_at ? "ANNULLED" : visit.status), options: STATUS_OPTIONS },
    { key: "send", label: "Envio", kind: "text", value: (visit) => sendColumn(view, visit.id) },
    { key: "boxes", label: "Caixas", kind: "number", value: (visit) => visit.boxes_generated },
    { key: "score", label: "Nota" },
    { key: "answers", label: "Respostas" },
    { key: "reason", label: "Motivo", kind: "text", value: reasonText },
  ];
}

export function HistoryTab({ view }: { view: PromoterView }) {
  const { history, scoreVisitId, setScoreVisitId, online, loading, outbox } = view;
  const [answersVisitId, setAnswersVisitId] = useState<string | null>(null);
  const columns = historyColumns(view);
  const table = useColumnView(history, columns);
  const { rows } = table;
  return history.length ? (
    <section className="panel data-panel">
      <div className="table-wrap">
        <table>
          <ColumnHead columns={columns} state={table.state} onFilter={table.setFilter} onSort={table.toggleSort} />
          <tbody>
            {!rows.length && table.active ? <ColumnEmptyRow span={columns.length} active onClear={table.clear} message="" /> : null}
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
                <td>{reasonText(visit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <TableFooter label="Páginas do histórico" active={table.active} onClear={table.clear} page={table.page} hasMore={table.hasMore} loading={false} onPage={table.goToPage} />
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
