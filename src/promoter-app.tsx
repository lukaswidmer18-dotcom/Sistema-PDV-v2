import { useEffect, useState } from "react";
import brandMark from "../design/marca/primor-tecla.svg";
import { CalendarDays, FileText, LogOut, Route, Users } from "lucide-react";
import { StatusStrip } from "./promoter-status";
import { ErrorNotice } from "./app-shared";
import { IncompleteDialog, JustificationDialog, PendingSheet } from "./promoter-dialogs";
import { browserStorage, readFinishDraft, saveFinishDraft } from "./promoter-drafts";
import { IOS_NOTICE_TEXT, markIosNoticeShown } from "./ios-notice";
import { usePromoterApp } from "./use-promoter-app";
import type { User } from "./app-types";
import { RouteTab } from "./promoter-route-tab";
import { JourneyTab } from "./promoter-journey-tab";
import { HistoryTab } from "./promoter-history-tab";
import { ProfileTab } from "./promoter-profile-tab";
import { lastSendLabel } from "./queue-status";
import { ConsentTermScreen } from "./consent-term-screen";
import { PasskeyButton } from "./passkey-dialog";

export function PromoterApp({ user, onLogout, offlineStart = false }: { user: User; onLogout: () => void; offlineStart?: boolean }) {
  const view = usePromoterApp(user, onLogout, offlineStart);
  const {
    setTab,
    online,
    requestLogout,
    gps,
    outbox,
    setPendingNotice,
    setShowPending,
    tab,
    sessionVerified,
    topError,
    notice,
    cacheNotice,
    pendingPdv,
    pendingKind,
    clearPendingStart,
    offlineVisitStart,
    start,
    showIncomplete,
    active,
    setShowIncomplete,
    submitIncomplete,
    showPending,
    pendingNotice,
    resendPending,
    retryPending,
    discardPending,
    dialog,
    consent,
    consentReading,
    consentAccepting,
    consentError,
    acceptConsent,
    closeConsent,
    updateReady,
    outdated,
    applyUpdate,
    showIosNotice,
    queueStorage,
    timeZone,
  } = view;
  // "Uma vez": o aviso vale para esta abertura e já fica marcado ao aparecer, mesmo que a pessoa feche o app sem tocar em "Entendi".
  const [iosShown] = useState(showIosNotice);
  const [iosDismissed, setIosDismissed] = useState(false);
  useEffect(() => {
    if (iosShown) markIosNoticeShown(browserStorage());
  }, [iosShown]);

  return (
    <div className="promoter-shell">
      <header className="promoter-header">
        <a
          className="brand"
          href="#rota"
          onClick={(event) => {
            event.preventDefault();
            setTab("Rota");
          }}
        >
          <img className="brand-mark" src={brandMark} alt="" />
          <span>Primor</span>
        </a>
        <div className="user-menu">
          <span className={`status-dot ${online ? "online" : "offline"}`} />
          {online ? "Online" : "Offline"}
          {online ? <PasskeyButton label="Rosto" /> : null}
          <button className="logout-button" type="button" onClick={() => void requestLogout()}>
            <LogOut size={16} /> Sair
          </button>
        </div>
      </header>
      <StatusStrip
        gps={gps}
        pendingCount={outbox.count}
        onOpenPending={() => {
          setPendingNotice("");
          setShowPending(true);
        }}
      />
      <main className="promoter-main">
        <p className="eyebrow">{user.companyName}</p>
        <h1>{tab === "Rota" ? `Olá, ${user.username}.` : tab}</h1>
        <p className="lede">
          {tab === "Rota"
            ? "Veja seus PDVs e inicie a próxima Visita."
            : tab === "Jornada"
              ? "Registre o começo e o fim da sua atividade de campo."
              : tab === "Histórico"
                ? "Suas Visitas dos últimos 7 dias aparecem nesta lista."
                : "Seu acesso e estado da conexão."}
        </p>
        {!sessionVerified ? (
          <p className="form-note offline-banner" role="status">
            Modo sem conexão: sua sessão ainda não foi conferida. Quando a conexão voltar, o app confere o acesso e atualiza a Rota.
          </p>
        ) : null}
        {updateReady || outdated ? (
          <p className="form-note offline-banner" role="status">
            {outdated
              ? "Esta versão do aplicativo está desatualizada: não dá para iniciar Visita nova, mas o que você registrou continua sendo enviado. "
              : "Há uma versão nova do aplicativo. "}
            <button className="link-button inline" type="button" onClick={() => void applyUpdate()}>
              Atualizar agora
            </button>
          </p>
        ) : null}
        {iosShown && !iosDismissed ? (
          <p className="form-note" role="status">
            {IOS_NOTICE_TEXT}{" "}
            <button
              className="link-button inline"
              type="button"
              onClick={() => setIosDismissed(true)}
            >
              Entendi
            </button>
          </p>
        ) : null}
        {queueStorage.level === "warn" || (queueStorage.level === "blocked" && tab !== "Rota") ? (
          <>
            <p className={queueStorage.level === "blocked" ? "form-error" : "form-note"} role={queueStorage.level === "blocked" ? "alert" : "status"}>
              {queueStorage.message}
            </p>
            <p className="form-note">
              <button
                className="link-button inline"
                type="button"
                onClick={() => {
                  setPendingNotice("");
                  setShowPending(true);
                }}
              >
                Ver envios
              </button>
            </p>
          </>
        ) : null}
        <ErrorNotice error={topError} />
        {notice ? (
          <p className="form-note" role="status">
            {notice}
          </p>
        ) : null}
        {cacheNotice ? (
          <p className="form-note" role="status">
            {cacheNotice}
          </p>
        ) : null}
        {tab === "Rota" ? <RouteTab view={view} /> : null}
        {tab === "Jornada" ? <JourneyTab view={view} /> : null}
        {tab === "Histórico" ? <HistoryTab view={view} /> : null}
        {tab === "Perfil" ? <ProfileTab view={view} /> : null}
      </main>
      <nav className="bottom-nav" aria-label="Área do Promotor">
        {(["Rota", "Jornada", "Histórico", "Perfil"] as const).map((item) => (
          <button
            className={tab === item ? "active" : ""}
            key={item}
            type="button"
            aria-current={tab === item ? "page" : undefined}
            onClick={() => setTab(item)}
          >
            {item === "Rota" ? (
              <Route size={18} />
            ) : item === "Jornada" ? (
              <CalendarDays size={18} />
            ) : item === "Histórico" ? (
              <FileText size={18} />
            ) : (
              <Users size={18} />
            )}
            {item}
          </button>
        ))}
      </nav>
      {pendingPdv ? (
        <JustificationDialog kind={pendingKind} online={online || offlineVisitStart.allowed} onClose={clearPendingStart} onSubmit={(reason) => start(pendingPdv, reason)} />
      ) : null}
      {showIncomplete && active ? (
        <IncompleteDialog
          initialReason={readFinishDraft(browserStorage(), user.id, active.id)?.incompleteReason ?? ""}
          onDraft={(reason) => {
            saveFinishDraft(browserStorage(), user.id, active.id, { incompleteReason: reason });
          }}
          onClose={() => setShowIncomplete(false)}
          onSubmit={submitIncomplete}
        />
      ) : null}
      {showPending ? (
        <PendingSheet
          items={outbox.items}
          photos={outbox.photos}
          removals={outbox.removals}
          settled={outbox.ready && !outbox.problem}
          loading={!outbox.ready}
          warning={[outbox.problem, outbox.persistent ? "" : "Este navegador não guarda a fila em disco: o que está a enviar se perde se você fechar o app. Envie antes de sair."].filter(Boolean).join(" ")}
          resending={outbox.resending}
          online={online}
          notice={pendingNotice}
          lastSend={lastSendLabel(outbox.lastSentAt, new Date(), timeZone ?? "America/Sao_Paulo")}
          storage={queueStorage}
          onResend={() => void resendPending()}
          onRetry={(item) => void retryPending(item)}
          onDiscard={(item) => void discardPending(item)}
          onClose={() => setShowPending(false)}
        />
      ) : null}
      {consentReading && consent && consent.status !== "missing" ? (
        <ConsentTermScreen state={consent} online={online} accepting={consentAccepting} error={consentError} onAccept={() => void acceptConsent()} onClose={closeConsent} />
      ) : null}
      {dialog}
    </div>
  );
}
