import { type FormEvent, useMemo, useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { requestJson } from "./app-helpers";
import brandMark from "../design/marca/primor-tecla.svg";
import { qrDrawing } from "./qr-code";
import { cleanTotpInput, groupSecret } from "./second-factor-flow";
import "./mfa-setup-screen.css";

type Phase = "intro" | "confirm" | "codes";

/**
 * Primeiro acesso de Admin e Diretoria, depois da senha pessoal: configura o aplicativo autenticador e mostra os 10 códigos
 * de recuperação uma única vez. Enquanto isto não termina a sessão só alcança esta tela (o servidor recusa o resto).
 */
const USER_ENDPOINTS = { setup: "/api/mfa/setup", confirm: "/api/mfa/confirm" } as const;
const USER_INTRO = "Esta conta exporta dados de Promotores. Além da senha, ela pede um código de 6 dígitos de um aplicativo autenticador (Google Authenticator, Microsoft Authenticator, 1Password ou parecido) a cada entrada.";

export function MfaSetupScreen({ onDone, onLogout, endpoints = USER_ENDPOINTS, intro = USER_INTRO }: { onDone: () => void; onLogout: () => void; endpoints?: { setup: string; confirm: string }; intro?: string }) {
  const [phase, setPhase] = useState<Phase>("intro");
  const [secret, setSecret] = useState("");
  const [uri, setUri] = useState("");
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const qr = useMemo(() => (uri ? qrDrawing(uri) : null), [uri]);

  async function begin() {
    setBusy(true);
    setError("");
    try {
      const started = await requestJson<{ secret: string; otpauthUri: string }>(endpoints.setup, { method: "POST" });
      setSecret(started.secret);
      setUri(started.otpauthUri);
      setPhase("confirm");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível iniciar a configuração");
    } finally {
      setBusy(false);
    }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const done = await requestJson<{ recoveryCodes: string[] }>(endpoints.confirm, { method: "POST", body: JSON.stringify({ code }) });
      setRecoveryCodes(done.recoveryCodes);
      setSecret("");
      setUri("");
      setPhase("codes");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível confirmar o código");
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(what);
    } catch {
      setCopied("");
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card mfa-card" aria-labelledby="mfa-title">
        <div className="auth-decor" />
        <div className="auth-mark">
          <img className="brand-mark" src={brandMark} alt="" />
          <span>Primor</span>
        </div>
        <p className="eyebrow">Primeiro acesso</p>
        <h1 id="mfa-title">{phase === "codes" ? "Guarde seus códigos" : "Proteja sua conta"}</h1>

        {phase === "intro" ? (
          <>
            <p className="auth-copy">{intro}</p>
            {error ? <p className="form-error" role="alert">{error}</p> : null}
            <button className="primary-button full-width" type="button" onClick={begin} disabled={busy}>
              <KeyRound size={20} aria-hidden="true" />
              {busy ? "Aguarde..." : "Configurar autenticador"}
            </button>
          </>
        ) : null}

        {phase === "confirm" ? (
          <>
            <ol className="mfa-steps">
              <li>
                No aplicativo autenticador, adicione uma conta e <b>aponte a câmera para o QR Code</b>. Sem câmera, escolha chave de configuração e digite a chave. No próprio
                celular, toque em &quot;Abrir no aplicativo&quot;.
              </li>
              <li>Digite aqui o código de 6 dígitos que o aplicativo mostrar.</li>
            </ol>
            {qr ? (
              <svg className="mfa-qr" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR Code para o aplicativo autenticador" shapeRendering="crispEdges">
                <path d={qr.path} />
              </svg>
            ) : null}
            <code className="mfa-secret" aria-label="Chave de configuração">{groupSecret(secret)}</code>
            <div className="mfa-actions">
              <button className="ghost-button" type="button" onClick={() => copy(secret, "secret")}>{copied === "secret" ? "Chave copiada" : "Copiar chave"}</button>
              <a className="ghost-button" href={uri}>Abrir no aplicativo</a>
            </div>
            <form onSubmit={confirm}>
              <label>
                Código de 6 dígitos
                <input value={code} onChange={(event) => setCode(cleanTotpInput(event.target.value))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" required />
              </label>
              {error ? <p className="form-error" role="alert">{error}</p> : null}
              <button className="primary-button full-width" disabled={busy || code.length !== 6}>{busy ? "Aguarde..." : "Ativar"}</button>
            </form>
          </>
        ) : null}

        {phase === "codes" ? (
          <>
            <p className="auth-copy">
              Se perder o celular, cada código abaixo vale <b>uma vez</b> no lugar do código do aplicativo. Esta é a única vez que eles aparecem.
            </p>
            <ol className="mfa-codes" aria-label="Códigos de recuperação">
              {recoveryCodes.map((item) => (
                <li key={item}><code>{item}</code></li>
              ))}
            </ol>
            <button className="ghost-button" type="button" onClick={() => copy(recoveryCodes.join("\n"), "codes")}>{copied === "codes" ? "Códigos copiados" : "Copiar os 10 códigos"}</button>
            <label className="mfa-saved">
              <input type="checkbox" checked={saved} onChange={(event) => setSaved(event.target.checked)} />
              <span>Guardei os códigos em lugar seguro</span>
            </label>
            <button className="primary-button full-width" type="button" disabled={!saved} onClick={onDone}>
              <ShieldCheck size={20} aria-hidden="true" />
              Continuar
            </button>
          </>
        ) : null}

        {phase !== "codes" ? (
          <button className="link-button" type="button" onClick={onLogout}>Sair</button>
        ) : null}
      </section>
    </main>
  );
}
