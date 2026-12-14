/**
 * Lógica pura do segundo fator no navegador (spec acesso-e-termo, ticket 02): o que o login devolveu, qual tela abrir
 * e como mostrar a semente e os códigos. Sem React nem rede, para testar sem navegador.
 */
import type { User } from "./app-types";

export type MfaChallenge = { required: true; challengeToken: string; expiresInMinutes: number };
export type LoginPayload<T = User> = { user?: T; mfa?: MfaChallenge; recoveryCodesRemaining?: number };

export type LoginStep<T = User> = { kind: "challenge"; token: string; expiresInMinutes: number } | { kind: "user"; user: T; recoveryCodesRemaining?: number } | { kind: "invalid" };

/** Senha certa de Admin, Diretoria ou Master devolve um desafio (sem usuário); os demais perfis devolvem o usuário direto. */
export function loginStep<T = User>(payload: LoginPayload<T>): LoginStep<T> {
  if (payload.mfa?.required && typeof payload.mfa.challengeToken === "string") return { kind: "challenge", token: payload.mfa.challengeToken, expiresInMinutes: payload.mfa.expiresInMinutes };
  if (payload.user) return { kind: "user", user: payload.user, ...(payload.recoveryCodesRemaining === undefined ? {} : { recoveryCodesRemaining: payload.recoveryCodesRemaining }) };
  return { kind: "invalid" };
}

export type AuthStatus = "password" | "mfa-setup" | "app";

/** Ordem do primeiro acesso: senha pessoal, depois o autenticador, depois o painel. */
export function statusForUser(user: Pick<User, "mustChangePassword" | "mfaSetupRequired">): AuthStatus {
  if (user.mustChangePassword) return "password";
  return user.mfaSetupRequired ? "mfa-setup" : "app";
}

/** Semente em grupos de 4 letras, mais fácil de digitar no aplicativo autenticador. */
export function groupSecret(secret: string): string {
  return secret.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();
}

/** Só dígitos, no máximo 6: aceita colar "123 456" do aplicativo. */
export function cleanTotpInput(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 6);
}

export function recoveryRemainingNotice(remaining: number | undefined): string | null {
  if (remaining === undefined) return null;
  if (remaining === 0) return "Você usou seu último código de recuperação. Peça ao dono do produto para reiniciar o autenticador.";
  return `Você entrou com um código de recuperação. ${remaining === 1 ? "Resta 1 código" : `Restam ${remaining} códigos`}.`;
}
