import { ErrorNotice, PanelHeading } from "./app-shared";
import { formatDate } from "./app-helpers";
import { CalendarDays, CheckCircle2, MapPin, ShieldCheck, Utensils } from "lucide-react";
import { lazy, Suspense } from "react";
import { browserStorage, saveFinishDraft } from "./promoter-drafts";
import { entryScreen } from "./consent-term-domain";
import { LUNCH_OPEN_NOTE, lunchPanel } from "./lunch-panel";
import { JOURNEY_FINISHED_PENDING_NOTE, JOURNEY_START_PENDING_NOTE } from "./offline-journey";
import { VISIT_START_PENDING_NOTE } from "./offline-visit";
import type { PromoterView } from "./use-promoter-app";

const CLOSING_PROBLEM_TEXT = "O envio deste encerramento parou e continua guardado neste aparelho. Em Ver envios, tente de novo ou avise o escritório.";

const VisitForms = lazy(() => import("./visit-forms").then((module) => ({ default: module.VisitForms })));

const VisitChecklist = lazy(() => import("./visit-checklist").then((module) => ({ default: module.VisitChecklist })));

export function JourneyTab({ view }: { view: PromoterView }) {
  const {
    active,
    journey,
    gpsDetail,
    activeProducts,
    user,
    outbox,
    formFields,
    formRecords,
    online,
    setNoProducts,
    load,
    setPhotoGate,
    closingPending,
    setPendingNotice,
    setShowPending,
    finish,
    boxes,
    setBoxes,
    noProducts,
    setAllAvailable,
    allAvailableOn,
    hasStockout,
    visitError,
    visitPhase,
    photoGate,
    finishLabel,
    setShowIncomplete,
    journeyWarning,
    finishJourney,
    journeyPhase,
    startJourney,
    journeyStart,
    journeyStartPending,
    journeyFinishPending,
    visitStartPendingIds,
    journeyRefusal,
    consent,
    openConsent,
    lunchEnabled,
    lunch,
    lunchBusy,
    leaveLunch,
    returnLunch,
  } = view;
  const entry = entryScreen(consent);
  // Visita que só existe neste aparelho: o servidor não a conhece, então respostas e registros vão pela fila, depois do início.
  const visitStartPending = active ? visitStartPendingIds.has(active.id) : false;
  const lunchState = lunchPanel({ enabled: lunchEnabled, hasJourney: Boolean(journey), lunch });
  return (
    <section className="panel visit-panel">
      {active ? (
        <>
          <PanelHeading eyebrow="Visita em andamento" title={active.pdv_name} />
          <p>Início: {formatDate(active.started_at)}</p>
          {visitStartPending ? (
            <p className="form-note" role="status">
              {VISIT_START_PENDING_NOTE}
            </p>
          ) : null}
          {journey ? (
            <p className="form-note" role="status">
              <MapPin size={16} /> GPS: {gpsDetail}
            </p>
          ) : null}
          <Suspense
            fallback={
              <div className="screen-skeleton" aria-label="Carregando etapas">
                <span className="skeleton-block large" />
              </div>
            }
          >
            <VisitChecklist key={active.id} visitId={active.id} online={online} startPending={visitStartPending} outbox={outbox} onReadinessChange={setPhotoGate} />
          </Suspense>
          <section className="expected-products" aria-label="Produtos do PDV">
            <p className="eyebrow">Produtos vinculados</p>
            {activeProducts.length ? (
              <ul>
                {activeProducts.map((product) => (
                  <li key={product.id}>
                    <strong>{product.name}</strong>
                    {product.brand ? <span>{product.brand}</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="form-note">Nenhum Produto vinculado a este PDV.</p>
            )}
          </section>
          {photoGate.facadeDone ? (
          <Suspense
            fallback={
              <div className="screen-skeleton" aria-label="Carregando formulários">
                <span className="skeleton-block large" />
              </div>
            }
          >
            <VisitForms
              key={active.id}
              visitId={active.id}
              userId={user.id}
              outbox={outbox}
              products={activeProducts}
              fields={formFields}
              records={formRecords}
              online={online && !visitStartPending}
              onSaved={async () => {
                setNoProducts(false);
                await load({ allowCache: false });
              }}
              onRefresh={() => load({ allowCache: false })}
            />
          </Suspense>
          ) : (
            <section className="panel" aria-label="Registros da visita">
              <p className="form-note" role="status">Tire a foto da fachada acima para liberar os registros e o encerramento desta Visita.</p>
            </section>
          )}
          {closingPending ? (
            <div className="closing-pending" role="status">
              <p>
                <strong>Encerramento guardado neste aparelho.</strong>{" "}
                {closingPending.rejected ? closingPending.error : closingPending.problem ? CLOSING_PROBLEM_TEXT : "Ele será enviado quando houver conexão e sessão."}
              </p>
              <button
                className="ghost-button"
                type="button"
                onClick={() => {
                  setPendingNotice("");
                  setShowPending(true);
                }}
              >
                Ver envios
              </button>
            </div>
          ) : null}
          <form className="record-form" onSubmit={finish}>
            <fieldset disabled={!photoGate.facadeDone} style={{ display: "contents", border: 0, margin: 0, padding: 0 }}>
            <label>
              Caixas abertas
              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={boxes}
                onChange={(event) => {
                  setBoxes(event.target.value);
                  saveFinishDraft(browserStorage(), user.id, active.id, { boxes: event.target.value });
                }}
                required
              />
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={noProducts}
                disabled={formRecords.length > 0}
                onChange={(event) => {
                  setNoProducts(event.target.checked);
                  if (event.target.checked) setAllAvailable(false);
                  saveFinishDraft(
                    browserStorage(),
                    user.id,
                    active.id,
                    event.target.checked ? { noProducts: true, allAvailable: false } : { noProducts: false },
                  );
                }}
              />{" "}
              Não encontrei produtos
            </label>
            {formRecords.length > 0 ? (
              <p className="form-note">Já há Produtos registrados nesta Visita; mantenha essa opção desmarcada.</p>
            ) : null}
            <label className="check-row">
              <input
                type="checkbox"
                checked={allAvailableOn}
                disabled={noProducts || hasStockout}
                onChange={(event) => {
                  setAllAvailable(event.target.checked);
                  saveFinishDraft(browserStorage(), user.id, active.id, { allAvailable: event.target.checked });
                }}
              />{" "}
              Todos disponíveis (nenhum Produto em ruptura)
            </label>
            {hasStockout ? (
              <p className="form-note">Há Ruptura registrada nesta Visita; "Todos disponíveis" fica desligado.</p>
            ) : !allAvailableOn && !noProducts ? (
              <p className="form-note">Sem Ruptura listada nem "Todos disponíveis", a Disponibilidade da nota fica 0.</p>
            ) : null}
            </fieldset>
            <ErrorNotice error={visitError} />
            <button className="primary-button" type="submit" disabled={visitPhase !== null || Boolean(closingPending) || !photoGate.ready}>
              <CheckCircle2 size={17} />
              {finishLabel}
            </button>
            {!photoGate.ready ? <p className="form-note">Complete as fotos e etapas acima para finalizar a Visita.</p> : null}
          </form>
          <button
            className="ghost-button"
            type="button"
            disabled={visitPhase !== null || Boolean(closingPending)}
            onClick={() => setShowIncomplete(true)}
          >
            Não consegui concluir
          </button>
        </>
      ) : journey ? (
        <>
          <PanelHeading eyebrow="Jornada ativa" title="Você está em campo" icon={CalendarDays} />
          <div className="institutional-content">
            <span>Início: {formatDate(journey.started_at)}</span>
            <span>Data local: {journey.local_date}</span>
            <span>Fuso: {journey.time_zone}</span>
          </div>
          <p className="form-note" role="status">
            <MapPin size={16} /> GPS: {gpsDetail}
          </p>
          {journeyWarning ? (
            <p className="form-note" role="status">
              {journeyWarning}
            </p>
          ) : null}
          {journeyStartPending ? (
            <p className="form-note" role="status">
              {JOURNEY_START_PENDING_NOTE}
            </p>
          ) : null}
          {lunchState.kind !== "hidden" ? (
            <section className="lunch-panel" aria-label="Almoço">
              <p className="eyebrow">Almoço</p>
              {lunchState.kind === "can_leave" ? (
                <>
                  <p className="form-note">Registre só o horário de saída e o de retorno. Sem sair do app e sem posição.</p>
                  <button className="ghost-button" type="button" onClick={() => void leaveLunch()} disabled={!online || lunchBusy || journeyPhase !== null}>
                    <Utensils size={17} />
                    {lunchBusy ? "Registrando..." : "Sair para o Almoço"}
                  </button>
                </>
              ) : null}
              {lunchState.kind === "out" ? (
                <>
                  <p role="status">
                    <strong>Em Almoço</strong> desde {formatDate(lunchState.leftAt)}
                  </p>
                  <button className="primary-button" type="button" onClick={() => void returnLunch()} disabled={!online || lunchBusy}>
                    <Utensils size={17} />
                    {lunchBusy ? "Registrando..." : "Voltar do Almoço"}
                  </button>
                </>
              ) : null}
              {lunchState.kind === "done" ? (
                <p>
                  Saída: {formatDate(lunchState.leftAt)} · Retorno: {formatDate(lunchState.returnedAt)}
                </p>
              ) : null}
            </section>
          ) : null}
          {lunchState.kind === "out" ? (
            <p className="form-note" role="status">
              {LUNCH_OPEN_NOTE}
            </p>
          ) : null}
          <button className="primary-button" type="button" onClick={() => void finishJourney()} disabled={journeyPhase !== null || lunchBusy || lunchState.kind === "out"}>
            <CheckCircle2 size={17} />
            {journeyPhase === "reading" ? "Lendo posição..." : journeyPhase === "sending" ? "Encerrando..." : "Encerrar Jornada"}
          </button>
        </>
      ) : (
        <>
          <PanelHeading eyebrow="Jornada" title="Ainda não iniciada" icon={CalendarDays} />
          {journeyWarning ? (
            <p className="form-note" role="status">
              {journeyWarning}
            </p>
          ) : null}
          <p>
            Durante a Jornada, o app tenta enviar sua última posição enquanto está aberto. O navegador pode limitar esse envio quando o app
            fica em segundo plano; sem permissão de GPS, a Jornada continua sem posição.
          </p>
          {entry === "checking" ? (
            <p className="form-note" role="status">
              <ShieldCheck size={16} /> {online ? "Conferindo o Termo de ciência..." : "Sem conexão: não deu para conferir o Termo de ciência. Ele é necessário para iniciar a Jornada."}
            </p>
          ) : null}
          {entry === "term_missing" ? (
            <p className="form-note" role="status">
              <ShieldCheck size={16} /> Sua Empresa ainda não publicou o Termo de ciência. Fale com o Admin: sem ele não dá para iniciar a Jornada.
            </p>
          ) : null}
          {entry === "show_term" ? (
            <p className="form-note" role="status">
              <ShieldCheck size={16} /> Antes de iniciar a Jornada, leia e aceite o Termo de ciência da sua Empresa. Ele diz o que o app lê, para quê e por quanto tempo.
            </p>
          ) : null}
          {!online && !journeyStart.allowed ? (
            <p className="form-note" role="status">
              {journeyStart.reason}
            </p>
          ) : null}
          {journeyFinishPending ? (
            <p className="form-note" role="status">
              {JOURNEY_FINISHED_PENDING_NOTE}
            </p>
          ) : null}
          {journeyRefusal ? (
            <p className="form-note" role="alert">
              {journeyRefusal}
            </p>
          ) : null}
          {entry === "show_term" ? (
            <button className="primary-button" type="button" onClick={openConsent} disabled={journeyPhase !== null}>
              <ShieldCheck size={17} />
              Ler o Termo de ciência
            </button>
          ) : (
            <button
              className="primary-button"
              type="button"
              onClick={() => void startJourney()}
              disabled={!journeyStart.allowed || journeyPhase !== null || entry !== "journey"}
            >
              <CalendarDays size={17} />
              {journeyPhase === "reading" ? "Lendo posição..." : journeyPhase === "sending" ? "Iniciando..." : "Iniciar Jornada"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
