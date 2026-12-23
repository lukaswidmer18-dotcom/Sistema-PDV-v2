import { type FormEvent, useEffect, useState } from "react";
import { requestJson } from "./app-helpers";
import brandMark from "../design/marca/primor-tecla.svg";
import { UserRound } from "lucide-react";
import { PasswordField } from "./app-shared";
import { LoginChallengeBox, useLoginChallenge } from "./login-challenge";
import { SecondFactorStep } from "./second-factor-step";
import { loginStep, type LoginPayload } from "./second-factor-flow";

export type MasterUser = { id: string; username: string; email: string; mustChangePassword: boolean; mfaSetupRequired?: boolean };

export function MasterLoginScreen({
  onAuthenticated,
  onBack,
}: {
  onAuthenticated: (user: MasterUser, info?: { recoveryCodesRemaining?: number }) => void;
  onBack: () => void;
}) {
  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [bootstrapAvailable, setBootstrapAvailable] = useState(false);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [setupSecret, setSetupSecret] = useState("");
  const [showRecovery, setShowRecovery] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const challenge = useLoginChallenge("master_login");
  useEffect(() => {
    requestJson<{ initialized: boolean; bootstrapAvailable: boolean }>("/api/master/status")
      .then((data) => {
        setInitialized(data.initialized);
        setBootstrapAvailable(data.bootstrapAvailable);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Falha ao verificar o acesso Master"));
  }, []);
  const bootstrap = initialized === false && bootstrapAvailable;
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (bootstrap) {
        await requestJson("/api/master/bootstrap", { method: "POST", body: JSON.stringify({ setupSecret, username, email, password }) });
        setInitialized(true);
        setSetupSecret("");
        setPassword("");
        setError("Primeiro Master criado. Entre uma vez com seu nome e a senha temporaria; depois crie sua senha pessoal.");
      } else {
        const result = await requestJson<LoginPayload<MasterUser>>(
          "/api/master/login",
          { method: "POST", headers: challenge.headers(), body: JSON.stringify({ username, password }) },
        );
        const step = loginStep(result);
        if (step.kind === "challenge") setChallengeToken(step.token);
        else if (step.kind === "user") onAuthenticated(step.user);
        else setError("Resposta inesperada do servidor. Tente entrar de novo.");
      }
    } catch (e) {
      challenge.refused(e);
      setError(e instanceof Error ? e.message : "Nao foi possivel concluir");
    } finally {
      setBusy(false);
    }
  }
  if (challengeToken)
    return (
      <SecondFactorStep<MasterUser>
        challengeToken={challengeToken}
        endpoint="/api/master/login/mfa"
        onAuthenticated={onAuthenticated}
        onBack={() => {
          setChallengeToken(null);
          setPassword("");
        }}
      />
    );
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="auth-mark">
          <img className="brand-mark" src={brandMark} alt="" />
          <span>Primor</span>
        </div>
        <p className="eyebrow">Central interna</p>
        <h1>{bootstrap ? "Criar primeiro Master" : "Acesso Master"}</h1>
        <p className="auth-copy">
          {bootstrap
            ? "A chave inicial e usada uma vez para criar o primeiro Master. A senha desta etapa e temporaria; no primeiro login, crie sua senha pessoal."
            : "Entre na Central com seu nome e senha. Se recebeu um codigo temporario, informe-o no campo de senha."}
        </p>
        <form onSubmit={submit}>
          {bootstrap ? (
            <label>
              Chave de primeiro acesso
              <input type="password" value={setupSecret} onChange={(e) => setSetupSecret(e.target.value)} autoComplete="off" required />
            </label>
          ) : null}
          <label>
            Nome
            <span className="auth-input-wrap">
              <UserRound size={18} />
              <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
            </span>
          </label>
          {bootstrap ? (
            <label>
              E-mail
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </label>
          ) : null}
          <PasswordField
            label={bootstrap ? "Senha temporaria" : "Senha/codigo temporario"}
            value={password}
            onChange={setPassword}
            autoComplete={bootstrap ? "new-password" : "current-password"}
          />
          {!bootstrap ? <LoginChallengeBox challenge={challenge} /> : null}
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          <button className="primary-button full-width auth-submit" disabled={busy || initialized === null || challenge.waiting}>
            {busy ? "Aguarde..." : bootstrap ? "Criar primeiro Master" : "Entrar na Central"}
          </button>
        </form>
        {!bootstrap && initialized !== false ? (
          <button className="link-button master-login-link" type="button" onClick={() => setShowRecovery(!showRecovery)}>
            Esqueci a senha
          </button>
        ) : null}
        {showRecovery ? (
          <p className="lede compact">
            Peca ao dono da plataforma para gerar um codigo temporario. Informe seu nome e use o codigo neste campo de senha; depois o sistema
            pedira uma nova senha.
          </p>
        ) : null}
        {!bootstrap && initialized === false ? (
          <p className="lede compact">O primeiro acesso Master ainda nao foi habilitado neste ambiente.</p>
        ) : null}
        <button className="link-button master-login-link" type="button" onClick={onBack}>
          Voltar ao acesso da Empresa
        </button>
      </section>
    </main>
  );
}

export function MasterChangePasswordScreen({ username, onChanged }: { username: string; onChanged: () => void }) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await requestJson("/api/master/change-password", { method: "POST", body: JSON.stringify({ password, confirmation }) });
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nao foi possivel trocar a senha");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="auth-decor" />
        <div className="auth-mark">
          <img className="brand-mark" src={brandMark} alt="" />
          <span>Primor</span>
        </div>
        <p className="eyebrow">Primeiro acesso Master</p>
        <h1>Crie sua senha pessoal</h1>
        <p className="auth-copy">O codigo temporario funcionou para {username}. Defina uma senha nova para abrir a Central.</p>
        <form onSubmit={submit}>
          <PasswordField label="Nova senha" value={password} onChange={setPassword} autoComplete="new-password" />
          <PasswordField label="Repita a nova senha" value={confirmation} onChange={setConfirmation} autoComplete="new-password" />
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          <button className="primary-button full-width" disabled={busy}>
            {busy ? "Aguarde..." : "Salvar senha e abrir Central"}
          </button>
        </form>
      </section>
    </main>
  );
}
