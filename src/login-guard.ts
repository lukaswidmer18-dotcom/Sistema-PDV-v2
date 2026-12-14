/**
 * Decide, antes de conferir a senha, se uma tentativa de login pode seguir (spec acesso-e-termo, ticket 03).
 *
 *  - conta bloqueada: recusa sem olhar a senha (a resposta é a mesma de senha errada; quem chama monta o 401 genérico);
 *  - 3 ou mais erros na janela: exige Turnstile válido; sem o token, devolve a chave do widget para a tela mostrar;
 *  - Turnstile indisponível (sem configuração ou sem resposta da Cloudflare): recusa quem já errou 3 vezes e não atrapalha ninguém antes disso.
 *
 * O contador é por nome digitado, então a decisão é a mesma para nome que existe e nome que não existe.
 */
import { loginAttemptStatus, type LoginScope } from "./login-throttle";
import { verifyTurnstile } from "./turnstile";

export type LoginGuardDecision =
  | { kind: "proceed" }
  | { kind: "locked" }
  | { kind: "challenge"; siteKey: string }
  | { kind: "unavailable" };

export interface LoginGuardInput {
  db: D1Database;
  scope: LoginScope;
  subject: string;
  env: { TURNSTILE_SECRET?: string; TURNSTILE_SITE_KEY?: string };
  token: unknown;
  ip: string | null | undefined;
  hostname: string;
  now?: Date;
  fetcher?: typeof fetch;
}

/** Ações do widget, uma por tela: o Turnstile confere que o token foi resolvido para esta tela. */
export const LOGIN_TURNSTILE_ACTION: Readonly<Record<LoginScope, string>> = { user: "login", master: "master_login" };

export async function guardLoginAttempt(input: LoginGuardInput): Promise<LoginGuardDecision> {
  const status = await loginAttemptStatus(input.db, input.scope, input.subject, input.now);
  if (status.locked) return { kind: "locked" };
  if (!status.needsChallenge) return { kind: "proceed" };
  const { TURNSTILE_SECRET: secret, TURNSTILE_SITE_KEY: siteKey } = input.env;
  if (!secret || !siteKey) return { kind: "unavailable" };
  const human = await verifyTurnstile(
    { secret, token: input.token, remoteIp: input.ip, expectedAction: LOGIN_TURNSTILE_ACTION[input.scope], expectedHostname: input.hostname },
    input.fetcher,
  );
  if (human.ok) return { kind: "proceed" };
  return human.reason === "unavailable" ? { kind: "unavailable" } : { kind: "challenge", siteKey };
}
