import { type User } from "./app-types";
import { type FormEvent, useEffect, useState } from "react";
import { requestJson } from "./app-helpers";
import { isApiError, isNetworkFailure } from "./api-client";
import { getInstallId } from "./device-id";
import { NEEDS_NETWORK_MESSAGE, releaseWaitFrom, WAITING_RELEASE_TEXT } from "./first-access-flow";
import { WaitingReleaseScreen } from "./entry-screens";
import { browserStorage } from "./promoter-drafts";
import brandMark from "../design/marca/primor-tecla.svg";
import { GalnarCredit } from "./galnar-credit";
import { VersionStamp } from "./version-stamp";
import { LogIn, ScanFace, ShieldCheck, UserRound } from "lucide-react";
import { PasswordField } from "./app-shared";
import { loginWithPasskey, passkeyErrorMessage, passkeySupported } from "./passkey-client";
import { LoginChallengeBox, useLoginChallenge } from "./login-challenge";

export function LoginScreen({ onAuthenticated, onMaster }: { onAuthenticated: (user: User) => void; onMaster: () => void }) {
  const [setupMode, setSetupMode] = useState(false);
  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [createdCredentials, setCreatedCredentials] = useState<{ username: string; password: string; expiresInDays: number } | null>(null);
  const [showRecovery, setShowRecovery] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** Aparelho não liberado: a tela "aguardando liberação" guarda a senha só na memória para "Tentar de novo" não pedi-la outra vez. */
  const [waiting, setWaiting] = useState<{ deviceCode: string | null; retry: () => Promise<void> } | null>(null);
  const [waitNotice, setWaitNotice] = useState("");
  const [waitError, setWaitError] = useState("");
  const challenge = useLoginChallenge("login");
  useEffect(() => {
    requestJson<{ initialized: boolean }>("/api/setup-status")
      .then(({ initialized: value }) => {
        setInitialized(value);
        setSetupMode(!value);
      })
      .catch(() => setError("Não foi possível conectar ao servidor."));
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (setupMode) {
        const payload = await requestJson<{ user: User; temporaryPassword: string; expiresInDays: number }>("/api/setup", {
          method: "POST",
          body: JSON.stringify({ username, email, companyName }),
        });
        setCreatedCredentials({
          username: payload.user.username,
          password: payload.temporaryPassword,
          expiresInDays: payload.expiresInDays,
        });
        setSetupMode(false);
        setInitialized(true);
      } else {
        await signIn(username, password, false);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Erro ao entrar");
    } finally {
      setBusy(false);
    }
  }
  /** Entra com usuário e senha. `retry`: nova tentativa vinda da tela "aguardando liberação", que continua na tela enquanto o Admin não liberar. */
  async function signIn(name: string, secret: string, retry: boolean) {
    try {
      const { user } = await requestJson<{ user: User }>("/api/login", {
        method: "POST",
        headers: challenge.headers(),
        body: JSON.stringify({ username: name, password: secret, deviceId: getInstallId(browserStorage()) ?? undefined }),
      });
      setWaiting(null);
      onAuthenticated(user);
    } catch (requestError) {
      if (holdForRelease(requestError, () => signIn(name, secret, true), retry)) return;
      challenge.refused(requestError);
      refuse(requestError, requestError instanceof Error ? requestError.message : "Erro ao entrar", retry);
    }
  }
  /** Entra com o rosto ou a digital cadastrados neste aparelho, sem usuário nem senha. */
  async function signInWithPasskey(retry: boolean) {
    try {
      const { user } = await loginWithPasskey<{ user: User }>("/api/passkeys", { deviceId: getInstallId(browserStorage()) ?? undefined });
      setWaiting(null);
      onAuthenticated(user);
    } catch (requestError) {
      if (holdForRelease(requestError, () => signInWithPasskey(true), retry)) return;
      refuse(requestError, passkeyErrorMessage(requestError), retry);
    }
  }
  /** Aparelho não liberado: abre (ou mantém) a tela de espera e guarda como tentar de novo. */
  function holdForRelease(requestError: unknown, again: () => Promise<void>, retry: boolean): boolean {
    const wait = releaseWaitFrom(isApiError(requestError) ? requestError : null);
    if (!wait) return false;
    setError("");
    setWaitError("");
    setWaitNotice(retry ? WAITING_RELEASE_TEXT.stillWaiting : "");
    setWaiting((current) => ({ deviceCode: wait.deviceCode ?? current?.deviceCode ?? null, retry: again }));
    return true;
  }
  function refuse(requestError: unknown, detail: string, retry: boolean) {
    const message = isNetworkFailure(requestError) ? NEEDS_NETWORK_MESSAGE : detail;
    if (retry && isNetworkFailure(requestError)) {
      setWaitNotice("");
      setWaitError(message);
      return;
    }
    setWaiting(null);
    setError(message);
  }
  async function enterWithPasskey() {
    setError("");
    setBusy(true);
    try {
      await signInWithPasskey(false);
    } finally {
      setBusy(false);
    }
  }
  async function retryWaiting() {
    if (!waiting) return;
    setBusy(true);
    try {
      await waiting.retry();
    } finally {
      setBusy(false);
    }
  }
  if (waiting)
    return (
      <WaitingReleaseScreen
        deviceCode={waiting.deviceCode}
        retrying={busy}
        notice={waitNotice}
        error={waitError}
        onRetry={() => void retryWaiting()}
        onBack={() => {
          setWaiting(null);
          setPassword("");
          setWaitNotice("");
          setWaitError("");
        }}
      />
    );
  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="login-title">
        <div className="auth-decor" />
        <div className="auth-mark">
          <img className="brand-mark" src={brandMark} alt="" />
          <span>Primor</span>
        </div>
        <p className="eyebrow">Sistema de execução no PDV</p>
        <h1 id="login-title">{setupMode ? "Crie o primeiro acesso" : "Entre no Primor"}</h1>
        <p className="auth-copy">
          {setupMode ? "O sistema vai gerar uma senha provisória para o Admin." : passkeySupported() ? "Use o rosto ou a digital deste aparelho, ou o nome da pessoa e a senha." : "Use o nome da pessoa e a senha para acessar."}
        </p>
        {initialized === false ? (
          <div className="auth-tabs" role="tablist" aria-label="Acesso">
            <button
              className={!setupMode ? "auth-tab active" : "auth-tab"}
              type="button"
              onClick={() => {
                setSetupMode(false);
                setError("");
              }}
            >
              Entrar
            </button>
            <button
              className={setupMode ? "auth-tab active" : "auth-tab"}
              type="button"
              onClick={() => {
                setSetupMode(true);
                setError("");
              }}
            >
              Criar empresa
            </button>
          </div>
        ) : null}
        {createdCredentials ? (
          <div className="credential-box">
            <strong>Acesso criado uma única vez</strong>
            <span>
              Usuário: <b>{createdCredentials.username}</b>
            </span>
            <code>{createdCredentials.password}</code>
            <button className="ghost-button" type="button" onClick={() => navigator.clipboard?.writeText(createdCredentials.password)}>
              Copiar senha
            </button>
            <small>Válida por {createdCredentials.expiresInDays} dias. Entregue ao usuário e não armazene em tela.</small>
          </div>
        ) : null}
        <form onSubmit={submit}>
          {setupMode ? (
            <>
              <label>
                Empresa
                <input
                  value={companyName}
                  onChange={(event) => setCompanyName(event.target.value)}
                  placeholder="Nome da empresa"
                  required
                />
              </label>
              <label>
                E-mail do Admin
                <input
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  type="email"
                  autoComplete="email"
                  placeholder="admin@empresa.com"
                />
              </label>
            </>
          ) : null}
          <label>
            Nome da pessoa
            <span className="auth-input-wrap">
              <UserRound size={18} aria-hidden="true" />
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Ex.: Nome completo"
                autoComplete="username"
                required
              />
            </span>
          </label>
          {!setupMode ? <PasswordField label="Senha" value={password} onChange={setPassword} autoComplete="current-password" /> : null}
          {!setupMode ? <LoginChallengeBox challenge={challenge} /> : null}
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          <button className="primary-button full-width auth-submit" type="submit" disabled={busy || initialized === null || challenge.waiting}>
            {busy ? (
              "Aguarde..."
            ) : (
              <>
                <LogIn size={20} aria-hidden="true" />
                {setupMode ? "Gerar acesso" : "Entrar"}
              </>
            )}
          </button>
        </form>
        {!setupMode && passkeySupported() ? (
          <>
            <button className="ghost-button full-width passkey-enter" type="button" disabled={busy || initialized === null} onClick={() => void enterWithPasskey()}>
              <ScanFace size={20} aria-hidden="true" />
              Entrar com rosto ou digital
            </button>
            <p className="passkey-hint">Primeira vez neste aparelho? Entre com a senha e cadastre lá dentro.</p>
          </>
        ) : null}
        {!setupMode && initialized ? (
          <>
            <button className="link-button master-login-link" type="button" onClick={() => setShowRecovery(!showRecovery)}>
              Esqueci a senha
            </button>
            {showRecovery ? (
              <p className="lede compact">
                Pe&#231;a a outro Administrador da sua Empresa para redefinir sua senha. Ele entregar&#225; um c&#243;digo tempor&#225;rio;
                entre com seu nome e esse c&#243;digo no campo de senha para criar uma nova senha.
                <br />
                Mantenha pelo menos dois Administradores ativos na Empresa para evitar ficar sem acesso.
              </p>
            ) : null}
          </>
        ) : null}
        <p className="security-note">
          <ShieldCheck size={20} aria-hidden="true" />
          <span>Sessão protegida por cookie seguro. Nunca compartilhe sua senha.</span>
        </p>
        <button className="link-button master-login-link" type="button" onClick={onMaster}>
          Acesso interno · equipe Primor
        </button>
        <footer className="auth-footer">
          <GalnarCredit variant="horizontal" className="auth-credit" />
          © Primor · Sistema de execução no PDV
          <VersionStamp />
        </footer>
      </section>
    </main>
  );
}

export function ChangePasswordScreen({ user, onChanged, place }: { user: User; onChanged: (user: User) => void; /** Posição na sequência de primeiro acesso do app ("Passo n de N"); fora dela, a tela é a de sempre. */ place?: { position: number; total: number } }) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = await requestJson<{ user: User }>("/api/change-password", {
        method: "POST",
        body: JSON.stringify({ password, confirmation }),
      });
      onChanged(payload.user);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao trocar a senha");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className={place ? "auth-shell first-access" : "auth-shell"}>
      <section className="auth-card">
        <div className="auth-decor" />
        <div className="auth-mark">
          <img className="brand-mark" src={brandMark} alt="" />
          <span>Primor</span>
        </div>
        {place ? (
          <>
            <p className="step-label">Passo {place.position} de {place.total}</p>
            <ol className="step-bar" aria-hidden="true">
              {Array.from({ length: place.total }, (_, index) => (
                <li key={index} className={index < place.position ? "done" : undefined} />
              ))}
            </ol>
          </>
        ) : null}
        <p className="eyebrow">Primeiro acesso</p>
        <h1>Crie sua senha</h1>
        <p className="auth-copy">A senha provisória funcionou. Crie uma senha pessoal para continuar.</p>
        <form onSubmit={submit}>
          <PasswordField label="Nova senha" value={password} onChange={setPassword} autoComplete="new-password" />
          <PasswordField label="Repita a nova senha" value={confirmation} onChange={setConfirmation} autoComplete="new-password" />
          {error ? <p className="form-error">{error}</p> : null}
          <button className="primary-button full-width" disabled={busy}>
            {busy ? "Aguarde..." : "Salvar senha"}
          </button>
        </form>
      </section>
    </main>
  );
}
