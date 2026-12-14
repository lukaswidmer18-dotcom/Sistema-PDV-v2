import { useCallback, useState, type RefObject } from "react";
import { challengeSiteKey, turnstileHeaders } from "./login-challenge-flow";
import { useTurnstile } from "./use-turnstile";

/**
 * Verificação de segurança (Turnstile) do login. O widget só aparece depois que o servidor pede (a partir do 3º erro de senha).
 * `headers()` vai no pedido de login; `refused(erro)` entra no `catch`: guarda a chave quando o servidor pede a verificação e
 * renova o widget, porque cada token vale uma única conferência.
 */
export function useLoginChallenge(action: "login" | "master_login") {
  const [siteKey, setSiteKey] = useState<string | null>(null);
  const turnstile = useTurnstile({ siteKey, action });
  const { reset } = turnstile;
  const refused = useCallback((error: unknown) => {
    const key = challengeSiteKey(error);
    if (key) setSiteKey(key);
    reset();
  }, [reset]);
  return {
    active: siteKey !== null,
    /** Widget visível e ainda sem resposta: o botão Entrar espera. */
    waiting: siteKey !== null && !turnstile.token && !turnstile.failed,
    failed: turnstile.failed,
    container: turnstile.container,
    headers: () => turnstileHeaders(turnstile.token),
    refused,
  };
}

export type LoginChallenge = ReturnType<typeof useLoginChallenge>;

/** O container fica sempre montado (escondido até o servidor pedir): o widget precisa dele para se desenhar. */
export function LoginChallengeBox({ challenge }: { challenge: LoginChallenge }) {
  return (
    <div className="login-challenge" hidden={!challenge.active}>
      <p className="auth-copy">Por segurança, confirme que você é uma pessoa.</p>
      <div ref={challenge.container as RefObject<HTMLDivElement>} />
      {challenge.failed ? <p className="form-error" role="alert">Não foi possível carregar a verificação. Atualize a página e tente de novo.</p> : null}
    </div>
  );
}
