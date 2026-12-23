import { InProgressBanner } from "./promoter-status";
import { lazy, Suspense, useEffect, useState } from "react";
import { EmptyState } from "./app-shared";
import { MapPin } from "lucide-react";
import type { PromoterView } from "./use-promoter-app";
import { formatDayMonth } from "./promoter-logic";
import { justificationKey, useStopJustifications, type ShownJustification } from "./use-stop-justifications";
import { StopJustificationDialog, type StopJustificationTarget } from "./stop-justification-dialog";
import { justificationDeadline, justificationStateLabel } from "./stop-justification-rules";


/** Estado da Justificativa de uma parada, em texto; a reprovada mostra a nota de quem decidiu. */
function JustificationStatus({ item }: { item: ShownJustification }) {
  return (
    <>
      <span className={`status-chip${item.state === "APPROVED" ? " status-completed" : ""}`}>
        {item.queued ? "Justificativa guardada, será enviada" : `Justificativa ${justificationStateLabel[item.state].toLowerCase()}`}
      </span>
      {item.decisionNote ? <p className="route-address">Retorno: {item.decisionNote}</p> : null}
    </>
  );
}

const MonthCard = lazy(() => import("./promoter-month-card").then((module) => ({ default: module.MonthCard })));

export function RouteTab({ view }: { view: PromoterView }) {
  const {
    active,
    setTab,
    staleNotice,
    packageAge,
    startNote,
    journeyKnown,
    journey,
    journeyWarning,
    routeState,
    loadError,
    refreshNow,
    refreshing,
    online,
    history,
    todaysRoutes,
    lateStops,
    doneIds,
    incompleteIds,
    pdvById,
    startBlocked,
    visitProblem,
    start,
    startingPdv,
    stampedPdvId,
    clearStamp,
    outbox,
  } = view;
  // O carimbo vale só para esta abertura da aba: guarda o PDV ao abrir e já libera o aviso para a próxima.
  const [stampedHere] = useState(stampedPdvId);
  const { byKey: justifications, send: sendJustification } = useStopJustifications(online, outbox);
  const [justifying, setJustifying] = useState<StopJustificationTarget | null>(null);
  const todayDate = view.today;
  useEffect(() => {
    if (stampedPdvId) clearStamp();
  }, [stampedPdvId, clearStamp]);
  return (
    <>
      {active ? <InProgressBanner pdvName={active.pdv_name} onContinue={() => setTab("Jornada")} /> : null}
      {staleNotice ? (
        <p className="form-note" role="status">
          {staleNotice}
        </p>
      ) : null}
      {packageAge ? (
        <p className="form-note package-age" role="status">
          {packageAge}
        </p>
      ) : null}
      {visitProblem ? (
        <p className="form-note" role="alert">
          {visitProblem}
        </p>
      ) : null}
      {startNote ? (
        <p className="form-note" role="status">
          {startNote}
          {journeyKnown && !journey ? (
            <>
              {" "}
              <button className="link-button inline" type="button" onClick={() => setTab("Jornada")}>
                Ir para a Jornada
              </button>
            </>
          ) : null}
        </p>
      ) : null}
      {journeyWarning ? (
        <p className="form-note" role="status">
          {journeyWarning}
        </p>
      ) : null}
      {routeState === "loading" ? (
        <div className="screen-skeleton" role="status" aria-label="Carregando sua Rota">
          <span className="skeleton-block large" />
        </div>
      ) : null}
      {routeState === "error" ? (
        <section className="panel route-error" role="alert">
          <p className="eyebrow">Rota</p>
          <h2>Não foi possível carregar sua Rota</h2>
          <p>{loadError}</p>
          <button className="primary-button" type="button" onClick={() => void refreshNow()} disabled={refreshing}>
            {refreshing ? "Tentando..." : "Tentar de novo"}
          </button>
        </section>
      ) : null}
      {routeState === "ready" || routeState === "empty" ? (
        <div className="route-toolbar">
          <button className="ghost-button" type="button" onClick={() => void refreshNow()} disabled={refreshing || !online}>
            {refreshing ? "Atualizando..." : "Atualizar Rota"}
          </button>
        </div>
      ) : null}
      <Suspense fallback={null}>
        <MonthCard online={online} refreshKey={history.length} />
      </Suspense>
      {lateStops.length ? (
        <section className="promoter-list late-stops" aria-label="Paradas atrasadas">
          <h2 className="late-stops-title">Atrasadas</h2>
          <p className="route-address">Paradas de Rotas que já passaram e ainda não têm Visita concluída.</p>
          {lateStops.map((row) => {
            const pdv = pdvById.get(row.pdv_id);
            const place = [pdv?.address, [pdv?.city, pdv?.state].filter(Boolean).join(" - ")].filter(Boolean).join(" · ");
            const lateItem = justifications.get(justificationKey(row.route_date, row.pdv_id));
            return (
              <article className="route-card" key={`${row.route_date}-${row.pdv_id}`}>
                <span className="order-badge">{row.order_index}</span>
                <div className="route-card-body">
                  <p className="eyebrow">
                    Rota de {formatDayMonth(row.route_date)} · PDV {row.clifor}
                  </p>
                  <h3>{row.pdv_name}</h3>
                  {place ? (
                    <p className="route-address">
                      <MapPin size={14} aria-hidden="true" /> {place}
                    </p>
                  ) : null}
                  {lateItem?.state === "APPROVED" ? null : <span className="status-chip status-late">Atrasado</span>}{" "}
                  {lateItem ? (
                    <JustificationStatus item={lateItem} />
                  ) : (
                    <>
                      <button className="ghost-button" type="button" onClick={() => setJustifying({ pdvId: row.pdv_id, pdvName: row.pdv_name, routeDate: row.route_date })}>
                        Justificar
                      </button>
                      <p className="route-address">Justifique até {formatDayMonth(justificationDeadline(row.route_date))}.</p>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      ) : null}
      <section className="promoter-list">
        {routeState === "empty" ? (
          <EmptyState title="Sem Rota hoje" description="Seu Admin ainda não montou uma Rota para hoje." />
        ) : (
          todaysRoutes.map((row) => {
            const done = doneIds.has(row.pdv_id);
            const here = active?.pdv_id === row.pdv_id;
            const retry = !done && !here && incompleteIds.has(row.pdv_id);
            const todayItem = justifications.get(justificationKey(todayDate, row.pdv_id));
            const pdv = pdvById.get(row.pdv_id);
            const place = [pdv?.address, [pdv?.city, pdv?.state].filter(Boolean).join(" - ")].filter(Boolean).join(" · ");
            return (
              <article className={`route-card${done && stampedHere === row.pdv_id ? " is-stamped" : ""}`} key={row.pdv_id}>
                <span className="order-badge">{row.order_index}</span>
                <div className="route-card-body">
                  <p className="eyebrow">PDV {row.clifor}</p>
                  <h3>{row.pdv_name}</h3>
                  {place ? (
                    <p className="route-address">
                      <MapPin size={14} aria-hidden="true" /> {place}
                    </p>
                  ) : null}
                  {done ? (
                    <span className="status-chip status-completed">Concluída</span>
                  ) : here ? (
                    <>
                      <span className="status-chip">Em andamento</span>{" "}
                      <button className="primary-button" type="button" onClick={() => setTab("Jornada")}>
                        Continuar
                      </button>
                    </>
                  ) : (
                    <>
                      {retry ? <span className="status-chip">Incompleta hoje</span> : null}
                      <button className="primary-button" type="button" disabled={startBlocked} onClick={() => void start(row.pdv_id)}>
                        {startingPdv === row.pdv_id ? "Iniciando..." : retry ? "Tentar de novo" : "Iniciar Visita"}
                      </button>
                      {todayItem ? (
                        <JustificationStatus item={todayItem} />
                      ) : (
                        <button className="link-button" type="button" onClick={() => setJustifying({ pdvId: row.pdv_id, pdvName: row.pdv_name, routeDate: todayDate })}>
                          Não vou conseguir visitar? Justificar
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>
      {justifying ? (
        <StopJustificationDialog
          target={justifying}
          online={online}
          onClose={() => setJustifying(null)}
          onSubmit={async (text) => {
            const message = await sendJustification(justifying, text);
            if (!message) setJustifying(null);
            return message;
          }}
        />
      ) : null}
    </>
  );
}
