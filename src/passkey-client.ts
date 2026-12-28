/**
 * Rosto ou digital no navegador (ticket 33): pede o desafio ao Worker, deixa o aparelho conferir a pessoa e devolve a assinatura.
 * O `base` escolhe o tipo de conta: a das Empresas ou a do Master.
 */
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { requestJson } from "./app-helpers";

export type PasskeyBase = "/api/passkeys" | "/api/master/passkeys";
export type PasskeyItem = { id: string; label: string; createdAt: string; lastUsedAt: string | null };

/** Só celular e tablet (ponteiro principal é o dedo): no computador a entrada é por senha, por decisão do dono do produto. */
export function passkeySupported(): boolean {
  return browserSupportsWebAuthn() && globalThis.matchMedia?.("(pointer: coarse)").matches === true;
}

/** Entrada sem usuário nem senha. `extra` leva o identificador do Aparelho, como no login com senha. */
export async function loginWithPasskey<T>(base: PasskeyBase, extra: { deviceId?: string } = {}): Promise<T> {
  const start = await requestJson<{ challengeId: string; options: Parameters<typeof startAuthentication>[0]["optionsJSON"] }>(`${base}/login/options`, { method: "POST", body: "{}" });
  const response = await startAuthentication({ optionsJSON: start.options });
  return requestJson<T>(`${base}/login`, { method: "POST", body: JSON.stringify({ challengeId: start.challengeId, response, ...extra }) });
}

export async function registerPasskey(base: PasskeyBase, password: string): Promise<void> {
  const start = await requestJson<{ challengeId: string; options: Parameters<typeof startRegistration>[0]["optionsJSON"] }>(`${base}/options`, { method: "POST", body: JSON.stringify({ password }) });
  const response = await startRegistration({ optionsJSON: start.options });
  await requestJson(base, { method: "POST", body: JSON.stringify({ challengeId: start.challengeId, response }) });
}

export async function listOwnPasskeys(base: PasskeyBase): Promise<PasskeyItem[]> {
  return (await requestJson<{ passkeys: PasskeyItem[] }>(base)).passkeys;
}

export async function removeOwnPasskey(base: PasskeyBase, id: string): Promise<void> {
  await requestJson(`${base}/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** Os erros do navegador vêm em inglês e com nome técnico; o resto (rede, servidor) já chega com texto. */
export function passkeyErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "AbortError") return "Não foi confirmado neste aparelho. Tente de novo ou use a senha.";
  if (name === "InvalidStateError") return "Este aparelho já está cadastrado.";
  if (name === "NotSupportedError" || name === "SecurityError") return "Este aparelho ou navegador não permite entrar por rosto ou digital. Use a senha.";
  return error instanceof Error ? error.message : "Não foi possível concluir. Tente de novo.";
}
