import { useEffect, useRef, useState, type ReactNode } from "react";
import { BellRing, ShieldCheck, Smartphone } from "lucide-react";
import brandMark from "../design/marca/primor-tecla.svg";
import type { User } from "./app-types";
import { errorMessage, isNetworkFailure } from "./api-client";
import { requestJson } from "./app-helpers";
import { LoadingScreen } from "./app-shared";
import type { ConsentState } from "./consent-term-domain";
import { decideEntry, loadProgress, markDone, NEEDS_NETWORK_MESSAGE, saveProgress, type FirstAccessProgress, type FirstAccessStep } from "./first-access-flow";
import { type FieldPackage, saveFieldPackage } from "./field-package";
import { activateNotices, NOTICE_MESSAGES } from "./notices";
import { browserStorage } from "./promoter-drafts";
import { useConsentTerm } from "./use-consent-term";
import "./first-access-screens.css";
import { AuthScene } from "./auth-scene";

/** Mostra se o aparelho está com rede; a sequência de primeiro acesso exige internet. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/** Tela cheia do primeiro acesso: sem barra inferior, com "Passo n de N" e a marca. */
export function StepShell({ position, total, eyebrow, title, children }: { position?: number; total?: number; eyebrow: string; title: string; children: ReactNode }) {
  return (
    <main className="auth-shell first-access">
      <AuthScene />
      <section className="auth-card" aria-labelledby="first-access-title">
        <div className="auth-mark">
          <img className="brand-mark" src={brandMark} alt="" />
          <span>Primor</span>
        </div>
        {position && total ? (
          <>
            <p className="step-label">Passo {position} de {total}</p>
            <ol className="step-bar" aria-hidden="true">
              {Array.from({ length: total }, (_, index) => (
                <li key={index} className={index < position ? "done" : undefined} />
              ))}
            </ol>
          </>
        ) : null}
        <p className="eyebrow">{eyebrow}</p>
        <h1 id="first-access-title">{title}</h1>
        {children}
      </section>
    </main>
  );
}

type Place = { position: number; total: number };

function TermStep({ place, consent, online, accepting, error, onAccept, onContinue }: { place: Place; consent: ConsentState; online: boolean; accepting: boolean; error: string; onAccept: () => void; onContinue: () => void }) {
  if (consent.status === "missing") {
    return (
      <StepShell {...place} eyebrow="Termo de ciência" title="O Termo ainda não foi publicado">
        <p>A sua Empresa ainda não publicou o Termo de ciência. Você pode continuar, mas a Jornada só abre depois que o Termo for publicado e você aceitar. Avise o seu Admin.</p>
        <div className="step-actions">
          <button className="primary-button full-width" type="button" onClick={onContinue}>Continuar</button>
        </div>
      </StepShell>
    );
  }
  return (
    <StepShell {...place} eyebrow={`Termo de ciência · versão ${consent.term.versionNumber}`} title={consent.term.title}>
      <article className="term-text" tabIndex={0} aria-label="Texto do termo">{consent.term.body}</article>
      <p className="form-note">Ao aceitar, o app passa a poder ler a sua localização durante a Jornada, como o termo descreve. O aceite fica registrado com a versão, a data e o Aparelho.</p>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {!online ? <p className="form-note" role="status">Sem conexão: o aceite precisa de internet.</p> : null}
      <div className="step-actions">
        <button className="primary-button full-width" type="button" onClick={onAccept} disabled={!online || accepting}>
          {accepting ? "Registrando..." : "Li e aceito o termo"}
        </button>
      </div>
    </StepShell>
  );
}

function DeviceStep({ place, onContinue }: { place: Place; onContinue: () => void }) {
  return (
    <StepShell {...place} eyebrow="Aparelho" title="Este é o seu Aparelho de trabalho">
      <p className="step-status ok" role="status"><Smartphone size={18} aria-hidden="true" /> Este Aparelho ficou vinculado ao seu usuário.</p>
      <ul className="step-facts">
        <li>Só este Aparelho entra no app com o seu usuário.</li>
        <li>Reinstalar o app, limpar os dados ou trocar de navegador conta como Aparelho novo e precisa de Liberação do seu Admin.</li>
        <li>Se trocar de celular, peça a Liberação antes: o Aparelho antigo ainda envia registros pendentes por 7 dias.</li>
      </ul>
      <div className="step-actions">
        <button className="primary-button full-width" type="button" onClick={onContinue}>Entendi</button>
      </div>
    </StepShell>
  );
}

/** "Ativar avisos": botão e "Agora não". Recusar, pular ou a falta da assinatura nunca bloqueia. */
export function NoticesPanel({ onDone, skippable = true }: { onDone?: () => void; skippable?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function enable() {
    setBusy(true);
    try {
      const outcome = await activateNotices();
      setMessage(NOTICE_MESSAGES[outcome.kind]);
      if (outcome.kind === "enabled") onDone?.();
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="step-actions">
        <button className="primary-button full-width" type="button" onClick={() => void enable()} disabled={busy}>
          <BellRing size={18} aria-hidden="true" /> {busy ? "Aguarde..." : "Ativar avisos"}
        </button>
        {skippable ? <button className="ghost-button full-width" type="button" onClick={onDone}>{message ? "Continuar" : "Agora não"}</button> : null}
      </div>
      {message ? <p className="step-status" role="status">{message}</p> : null}
    </>
  );
}

function NoticesStep({ place, onDone }: { place: Place; onDone: () => void }) {
  return (
    <StepShell {...place} eyebrow="Avisos" title="Quer receber avisos?">
      <p>Os avisos chamam a sua atenção para a Rota do dia e para pedidos do seu Admin. Recusar não bloqueia nada: você usa o app do mesmo jeito.</p>
      <NoticesPanel onDone={onDone} />
    </StepShell>
  );
}

/** "Baixando sua Rota": busca o pacote do dia e guarda no aparelho; só então abre o app na aba Rota. */
function RouteDownloadStep({ onReady, onSkip }: { onReady: () => void; onSkip: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => {
    let cancelled = false;
    setError("");
    requestJson<FieldPackage>("/api/field/package")
      .then(async (data) => {
        try { await saveFieldPackage(data); } catch { /* o app baixa de novo ao abrir; guardar no aparelho é só um ganho */ }
        if (!cancelled) ready.current();
      })
      .catch((cause) => {
        if (!cancelled) setError(isNetworkFailure(cause) ? NEEDS_NETWORK_MESSAGE : errorMessage(cause, "Não foi possível baixar a sua Rota agora."));
      });
    return () => { cancelled = true; };
  }, [attempt]);
  return (
    <StepShell eyebrow="Quase pronto" title="Baixando sua Rota">
      {error ? (
        <>
          <p className="form-error" role="alert">{error}</p>
          <div className="step-actions">
            <button className="primary-button full-width" type="button" onClick={() => setAttempt((value) => value + 1)}>Tentar de novo</button>
            <button className="ghost-button full-width" type="button" onClick={onSkip}>Abrir o app mesmo assim</button>
          </div>
        </>
      ) : (
        <p role="status"><ShieldCheck size={18} aria-hidden="true" /> Aguarde: o app abre na aba Rota quando o pacote do dia chegar.</p>
      )}
    </StepShell>
  );
}

/**
 * Primeiro acesso depois da senha: Termo, Aparelho, avisos e "Baixando sua Rota". O progresso fica no aparelho,
 * então fechar e reabrir o app retoma no passo em que parou. A escolha de tela é `decideEntry` (lógica pura).
 */
export function FirstAccessFlow({ user, onFinished, onLogout }: { user: User; onFinished: () => void; onLogout: () => void }) {
  const online = useOnline();
  const storage = browserStorage();
  const [progress, setProgress] = useState<FirstAccessProgress | null>(() => loadProgress(storage, user.id));
  const term = useConsentTerm(online);
  const decision = decideEntry({ user: { ...user, mustChangePassword: false, deviceState: undefined, syncOnlyUntil: undefined }, consent: term.consent, progress });

  function complete(step: FirstAccessStep | "route") {
    if (!progress) return;
    const next = markDone(progress, step);
    saveProgress(storage, user.id, next);
    setProgress(next);
  }

  useEffect(() => {
    if (decision.screen === "app") onFinished();
  }, [decision.screen, onFinished]);

  if (decision.screen === "checking") {
    return (
      <StepShell eyebrow="Termo de ciência" title="Conferindo o seu Termo">
        {online ? <p role="status">Aguarde um instante.</p> : <p className="form-error" role="alert">{NEEDS_NETWORK_MESSAGE}</p>}
        <div className="step-actions">
          <button className="primary-button full-width" type="button" onClick={() => void term.reloadConsent()}>Tentar de novo</button>
          <button className="ghost-button full-width" type="button" onClick={onLogout}>Sair</button>
        </div>
      </StepShell>
    );
  }
  if (decision.screen === "route_download") return <RouteDownloadStep onReady={() => complete("route")} onSkip={() => complete("route")} />;
  if (decision.screen !== "first_access") return <LoadingScreen />;
  const place = { position: decision.position, total: decision.total };
  if (decision.step === "term" && term.consent && term.consent.status !== "accepted") {
    return <TermStep place={place} consent={term.consent} online={online} accepting={term.consentAccepting} error={term.consentError} onAccept={() => void term.acceptConsent()} onContinue={() => complete("term")} />;
  }
  if (decision.step === "device") return <DeviceStep place={place} onContinue={() => complete("device")} />;
  if (decision.step === "notices") return <NoticesStep place={place} onDone={() => complete("notices")} />;
  return <LoadingScreen />;
}
