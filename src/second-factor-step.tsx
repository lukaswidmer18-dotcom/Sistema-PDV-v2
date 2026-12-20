import { type FormEvent, useId, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { requestJson } from "./app-helpers";
import { ApiError } from "./api-client";
import { useShake } from "./use-motion-cues";
import type { User } from "./app-types";
import brandMark from "../design/marca/primor-tecla.svg";
import { cleanTotpInput, loginStep, type LoginPayload } from "./second-factor-flow";

/** Segundo passo do login de Admin, Diretoria e Master: código do aplicativo ou, se perdeu o celular, um código de recuperação. */
export function SecondFactorStep<T = User>({
  challengeToken,
  endpoint = "/api/login/mfa",
  onAuthenticated,
  onBack,
}: {
  challengeToken: string;
  /** Rota que confere o código: a dos usuários da Empresa (padrão) ou a do Master. */
  endpoint?: string;
  onAuthenticated: (user: T, info: { recoveryCodesRemaining?: number }) => void;
  onBack: () => void;
}) {
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Só o servidor recusar o código sacode o campo; falha de rede ou desafio vencido não é culpa do campo.
  const [rejected, setRejected] = useState(false);
  const shaker = useShake();
  const errorId = useId();
  const ready = useRecovery ? recoveryCode.replace(/[\s-]/g, "").length >= 16 : code.length === 6;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setRejected(false);
    try {
      const payload = await requestJson<LoginPayload<T>>(endpoint, {
        method: "POST",
        body: JSON.stringify(useRecovery ? { challengeToken, recoveryCode } : { challengeToken, code }),
      });
      const step = loginStep(payload);
      if (step.kind === "user") onAuthenticated(step.user, { recoveryCodesRemaining: step.recoveryCodesRemaining });
      else setError("Resposta inesperada do servidor. Tente entrar de novo.");
    } catch (cause) {
      const wrongCode = cause instanceof ApiError && cause.code === "mfa_code_invalid";
      setRejected(wrongCode);
      if (wrongCode) shaker.shake();
      setError(cause instanceof Error ? cause.message : "Não foi possível confirmar o código");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="second-factor-title">
        <div className="auth-decor" />
        <div className="auth-mark">
          <img className="brand-mark" src={brandMark} alt="" />
          <span>Primor</span>
        </div>
        <p className="eyebrow">Verificação em duas etapas</p>
        <h1 id="second-factor-title">{useRecovery ? "Código de recuperação" : "Digite o código"}</h1>
        <p className="auth-copy">
          {useRecovery
            ? "Use um dos 10 códigos que você guardou no primeiro acesso. Cada um vale uma vez."
            : "Abra o aplicativo autenticador e digite o código de 6 dígitos do Primor."}
        </p>
        <form onSubmit={submit}>
          {useRecovery ? (
            <label>
              Código de recuperação
              <input {...shaker.props} aria-invalid={rejected ? true : undefined} aria-describedby={error ? errorId : undefined} value={recoveryCode} onChange={(event) => setRecoveryCode(event.target.value)} autoComplete="off" autoCapitalize="characters" placeholder="ABCD-EFGH-IJKL-MNOP" required />
            </label>
          ) : (
            <label>
              Código de 6 dígitos
              <input {...shaker.props} aria-invalid={rejected ? true : undefined} aria-describedby={error ? errorId : undefined} value={code} onChange={(event) => setCode(cleanTotpInput(event.target.value))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" required autoFocus />
            </label>
          )}
          {error ? <p className="form-error" role="alert" id={errorId}>{error}</p> : null}
          <button className="primary-button full-width auth-submit" disabled={busy || !ready}>
            {busy ? "Aguarde..." : (<><ShieldCheck size={20} aria-hidden="true" />Entrar</>)}
          </button>
        </form>
        <button className="link-button" type="button" onClick={() => { setUseRecovery(!useRecovery); setError(""); }}>
          {useRecovery ? "Usar o código do aplicativo" : "Perdi o celular: usar código de recuperação"}
        </button>
        <button className="link-button" type="button" onClick={onBack}>Voltar</button>
      </section>
    </main>
  );
}
