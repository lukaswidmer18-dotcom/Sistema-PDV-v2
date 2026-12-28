/** Telas da recuperação de senha por e-mail (ticket 34, parte 2): o pedido do link, no login, e a senha nova, aberta pelo link. */
import { type FormEvent, useEffect, useState } from "react";
import { PasswordField } from "./app-shared";
import { requestJson } from "./app-helpers";
import { useTurnstile } from "./use-turnstile";
import brandMark from "../design/marca/primor-tecla.svg";
import { GalnarCredit } from "./galnar-credit";
import { AuthScene } from "./auth-scene";

/** "Esqueci a senha". Sem envio configurado no ambiente, continua sendo o Admin quem redefine. */
export function RecoveryPanel() {
  const [siteKey, setSiteKey] = useState<string | null>(null);
  useEffect(() => {
    requestJson<{ available: boolean; siteKey: string | null }>("/api/password-recovery")
      .then((result) => setSiteKey(result.available ? result.siteKey : null))
      .catch(() => setSiteKey(null));
  }, []);
  return siteKey ? <RequestLink siteKey={siteKey} /> : <AskAdmin />;
}

function AskAdmin() {
  return (
    <p className="lede compact">
      Peça a outro Administrador da sua Empresa para redefinir sua senha. Ele entregará um código temporário; entre com seu
      nome e esse código no campo de senha para criar uma nova senha.
      <br />
      Mantenha pelo menos dois Administradores ativos na Empresa para evitar ficar sem acesso.
    </p>
  );
}

function RequestLink({ siteKey }: { siteKey: string }) {
  const [username, setUsername] = useState("");
  const [sent, setSent] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const turnstile = useTurnstile({ siteKey, action: "password_recovery" });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSent("");
    setBusy(true);
    try {
      const result = await requestJson<{ message: string }>("/api/password-recovery/request", {
        method: "POST",
        headers: { "x-turnstile-token": turnstile.token },
        body: JSON.stringify({ username }),
      });
      setSent(result.message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível pedir o link.");
    } finally {
      // O token do Turnstile vale um envio.
      turnstile.reset();
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <label>
        Nome de quem esqueceu a senha
        <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" required />
      </label>
      {turnstile.failed ? <p className="form-error" role="alert">Não foi possível carregar a verificação de segurança. Recarregue a página.</p> : <div ref={turnstile.container} />}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {sent ? <p className="form-note" role="status">{sent}</p> : null}
      <button className="ghost-button full-width" type="submit" disabled={busy || !turnstile.token}>
        {busy ? "Aguarde..." : "Enviar link por e-mail"}
      </button>
      <p className="passkey-hint">Sem e-mail cadastrado? Peça ao seu Admin para redefinir a senha. A conta da Diretoria não usa este link: fale com o responsável pelo sistema.</p>
    </form>
  );
}

export function PasswordResetScreen() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState(token ? "" : "Link inválido ou vencido. Peça outro.");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  // O token sai do endereço assim que é lido, para não ficar no histórico do aparelho.
  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await requestJson("/api/password-recovery/reset", { method: "POST", body: JSON.stringify({ token, password, confirmation }) });
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível trocar a senha.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <AuthScene />
      <section className="auth-card" aria-labelledby="reset-title">
        <div className="auth-decor" />
        <div className="auth-mark">
          <img className="brand-mark" src={brandMark} alt="" />
          <span>Primor</span>
        </div>
        <p className="eyebrow">Recuperação de acesso</p>
        <h1 id="reset-title">{done ? "Senha alterada" : "Crie uma senha nova"}</h1>
        {done ? (
          <p className="auth-copy">Entre com seu nome e a senha nova. O rosto ou a digital precisam ser cadastrados de novo.</p>
        ) : (
          <form onSubmit={submit}>
            <PasswordField label="Nova senha" value={password} onChange={setPassword} autoComplete="new-password" />
            <PasswordField label="Repita a nova senha" value={confirmation} onChange={setConfirmation} autoComplete="new-password" />
            {error ? <p className="form-error" role="alert">{error}</p> : null}
            <button className="primary-button full-width" type="submit" disabled={busy || !token}>
              {busy ? "Aguarde..." : "Salvar senha"}
            </button>
          </form>
        )}
        <a className="link-button master-login-link" href="/">Voltar para a entrada</a>
        <footer className="auth-footer">
          <GalnarCredit variant="horizontal" className="auth-credit" />
          © Primor · Sistema de execução no PDV
        </footer>
      </section>
    </main>
  );
}
