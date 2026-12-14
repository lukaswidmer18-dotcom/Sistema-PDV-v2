import { ApiError } from "./api-client";

/** Código que o servidor devolve (403) quando o login já teve 3 erros e exige a verificação de segurança (Turnstile). */
export const TURNSTILE_REQUIRED_CODE = "turnstile_required";

/** Chave do widget enviada pelo servidor junto do pedido de verificação; `null` para qualquer outro erro. */
export function challengeSiteKey(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.code !== TURNSTILE_REQUIRED_CODE) return null;
  const key = error.payload?.siteKey;
  return typeof key === "string" && key ? key : null;
}

/** Cabeçalho com o token do widget; sem token (login que ainda não errou 3 vezes) não manda nada. */
export function turnstileHeaders(token: string): Record<string, string> {
  return token ? { "x-turnstile-token": token } : {};
}
