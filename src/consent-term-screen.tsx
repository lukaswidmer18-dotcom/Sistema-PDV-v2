import { useEffect, useRef } from "react";
import { ShieldCheck, X } from "lucide-react";
import { formatDate } from "./app-helpers";
import type { ConsentState } from "./consent-term-domain";
import "./consent-term-screen.css";

interface ConsentTermScreenProps {
  state: Exclude<ConsentState, { status: "missing" }>;
  online: boolean;
  accepting: boolean;
  error: string;
  onAccept: () => void;
  onClose: () => void;
}

/** Termo de ciência em tela cheia: pendente mostra "Li e aceito"; já aceito é só leitura (Perfil). */
export function ConsentTermScreen({ state, online, accepting, error, onAccept, onClose }: ConsentTermScreenProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headingRef.current?.focus(); }, []);
  const pending = state.status === "pending";
  return (
    <div className="consent-screen" role="dialog" aria-modal="true" aria-labelledby="consent-title">
      <header className="consent-head">
        <ShieldCheck size={22} aria-hidden="true" />
        <div>
          <p className="eyebrow">Termo · versão {state.term.versionNumber}</p>
          <h2 id="consent-title" ref={headingRef} tabIndex={-1}>{state.term.title}</h2>
        </div>
        <button className="ghost-button" type="button" onClick={onClose} aria-label="Fechar o termo"><X size={16} /> Fechar</button>
      </header>
      <article className="consent-body">{state.term.body}</article>
      <footer className="consent-foot">
        {state.status === "accepted" ? (
          <p className="form-note" role="status">Você aceitou esta versão em {formatDate(state.acceptedAt)}.</p>
        ) : (
          <>
            <p className="form-note">Ao aceitar, o app passa a poder ler sua localização durante a Jornada, como o termo descreve. Seu aceite fica registrado com a versão, a data e o Aparelho.</p>
            {error ? <p className="form-error" role="alert">{error}</p> : null}
            {!online ? <p className="form-note" role="status">Sem conexão: o aceite precisa de internet.</p> : null}
            <button className="primary-button full-width" type="button" onClick={onAccept} disabled={!online || accepting}>
              {accepting ? "Registrando..." : "Li e aceito o termo"}
            </button>
          </>
        )}
        {pending ? null : <button className="ghost-button full-width" type="button" onClick={onClose}>Voltar</button>}
      </footer>
    </div>
  );
}
