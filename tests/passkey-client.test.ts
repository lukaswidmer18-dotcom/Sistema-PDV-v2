import { beforeEach, describe, expect, it, vi } from "vitest";

const browser = vi.hoisted(() => ({ browserSupportsWebAuthn: vi.fn(() => true), startAuthentication: vi.fn(), startRegistration: vi.fn() }));
const api = vi.hoisted(() => ({ requestJson: vi.fn() }));
vi.mock("@simplewebauthn/browser", () => browser);
vi.mock("../src/app-helpers", () => api);

import { listOwnPasskeys, loginWithPasskey, passkeyErrorMessage, passkeySupported, registerPasskey, removeOwnPasskey } from "../src/passkey-client";

/** Celular e tablet têm ponteiro principal grosso (dedo); computador tem mouse. */
const pointer = (coarse: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({ matches: coarse && query === "(pointer: coarse)" }));

beforeEach(() => {
  pointer(true);
  api.requestJson.mockReset();
  browser.startAuthentication.mockReset();
  browser.startRegistration.mockReset();
});

const sent = (call: number) => api.requestJson.mock.calls[call] as [string, { method?: string; body?: string }?];

describe("rosto ou digital no navegador", () => {
  it("entra: pede o desafio, confere no aparelho e devolve a assinatura com o Aparelho", async () => {
    api.requestJson.mockResolvedValueOnce({ challengeId: "c1", options: { challenge: "x" } }).mockResolvedValueOnce({ user: { id: "u1" } });
    browser.startAuthentication.mockResolvedValue({ id: "cred" });
    expect(await loginWithPasskey("/api/passkeys", { deviceId: "aparelho-1" })).toEqual({ user: { id: "u1" } });
    expect(browser.startAuthentication).toHaveBeenCalledWith({ optionsJSON: { challenge: "x" } });
    expect(sent(0)[0]).toBe("/api/passkeys/login/options");
    expect(sent(1)[0]).toBe("/api/passkeys/login");
    expect(JSON.parse(sent(1)[1]!.body!)).toEqual({ challengeId: "c1", response: { id: "cred" }, deviceId: "aparelho-1" });
  });

  it("cadastra com a senha e não grava nada se o aparelho recusar", async () => {
    api.requestJson.mockResolvedValueOnce({ challengeId: "c2", options: {} }).mockResolvedValueOnce({ ok: true });
    browser.startRegistration.mockResolvedValue({ id: "novo" });
    await registerPasskey("/api/master/passkeys", "Senha-Forte-123");
    expect(JSON.parse(sent(0)[1]!.body!)).toEqual({ password: "Senha-Forte-123" });
    expect(sent(1)[0]).toBe("/api/master/passkeys");

    api.requestJson.mockReset().mockResolvedValueOnce({ challengeId: "c3", options: {} });
    browser.startRegistration.mockRejectedValue(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
    await expect(registerPasskey("/api/passkeys", "Senha-Forte-123")).rejects.toThrow("denied");
    expect(api.requestJson).toHaveBeenCalledTimes(1);
  });

  it("lista, remove e diz se o navegador suporta", async () => {
    api.requestJson.mockResolvedValueOnce({ passkeys: [{ id: "a" }] }).mockResolvedValueOnce({ ok: true });
    expect(await listOwnPasskeys("/api/passkeys")).toEqual([{ id: "a" }]);
    await removeOwnPasskey("/api/passkeys", "a/b");
    expect(sent(1)).toEqual(["/api/passkeys/a%2Fb", { method: "DELETE" }]);
    expect(passkeySupported()).toBe(true);
  });

  it("oferece só no celular e no tablet, não no computador", () => {
    expect(passkeySupported()).toBe(true);
    pointer(false);
    expect(passkeySupported()).toBe(false);
    vi.stubGlobal("matchMedia", undefined);
    expect(passkeySupported()).toBe(false);
  });

  it("traduz os erros do navegador", () => {
    const named = (name: string) => passkeyErrorMessage(Object.assign(new Error("raw"), { name }));
    expect(named("NotAllowedError")).toContain("Não foi confirmado");
    expect(named("InvalidStateError")).toContain("já está cadastrado");
    expect(named("SecurityError")).toContain("não permite");
    expect(named("Error")).toBe("raw");
    expect(passkeyErrorMessage("x")).toContain("Não foi possível");
  });
});
