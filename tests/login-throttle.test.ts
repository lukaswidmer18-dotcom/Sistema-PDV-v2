import { describe, expect, it, vi } from "vitest";
import { guardLoginAttempt, LOGIN_TURNSTILE_ACTION } from "../src/login-guard";
import {
  allowLoginFromIp, clearLoginFailures, loginAttemptStatus, purgeLoginAttempts, recordLoginFailure, statusFromRow,
  LOGIN_ATTEMPTS_RETENTION_HOURS, LOGIN_CHALLENGE_AFTER, LOGIN_LOCK_MINUTES, LOGIN_MAX_FAILURES, LOGIN_WINDOW_MINUTES,
} from "../src/login-throttle";
import { ApiError } from "../src/api-client";
import { challengeSiteKey, turnstileHeaders } from "../src/login-challenge-flow";
import { createTestDatabase } from "./d1-sqlite";

const NOW = new Date("2026-12-14T12:00:00Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString().replace("T", " ").slice(0, 19);

describe("regras do bloqueio (valores do ticket)", () => {
  it("5 erros, 15 minutos de janela, 15 de bloqueio, Turnstile a partir do 3º", () => {
    expect([LOGIN_MAX_FAILURES, LOGIN_WINDOW_MINUTES, LOGIN_LOCK_MINUTES, LOGIN_CHALLENGE_AFTER, LOGIN_ATTEMPTS_RETENTION_HOURS]).toEqual([5, 15, 15, 3, 24]);
  });
});

describe("statusFromRow", () => {
  it("sem linha: livre", () => {
    expect(statusFromRow(null, NOW)).toEqual({ locked: false, failures: 0, needsChallenge: false });
  });
  it("conta os erros da janela e pede o desafio a partir do 3º", () => {
    const row = (failures: number) => ({ failures, window_started_at: at(-5), locked_until: null });
    expect(statusFromRow(row(2), NOW)).toEqual({ locked: false, failures: 2, needsChallenge: false });
    expect(statusFromRow(row(3), NOW)).toEqual({ locked: false, failures: 3, needsChallenge: true });
    expect(statusFromRow(row(4), NOW).needsChallenge).toBe(true);
  });
  it("janela vencida vale como zero erros (14 min conta, 15 min não)", () => {
    expect(statusFromRow({ failures: 4, window_started_at: at(-14), locked_until: null }, NOW).failures).toBe(4);
    expect(statusFromRow({ failures: 4, window_started_at: at(-15), locked_until: null }, NOW)).toEqual({ locked: false, failures: 0, needsChallenge: false });
  });
  it("bloqueio vale até o prazo e depois expira, mesmo com a janela já vencida", () => {
    expect(statusFromRow({ failures: 5, window_started_at: at(-20), locked_until: at(5) }, NOW).locked).toBe(true);
    expect(statusFromRow({ failures: 5, window_started_at: at(-20), locked_until: at(0) }, NOW)).toEqual({ locked: false, failures: 0, needsChallenge: false });
  });
});

describe("contador no banco", () => {
  it("soma erros, bloqueia no 5º, recomeça depois do prazo e some com a limpeza do login", async () => {
    const { d1 } = createTestDatabase();
    for (let n = 1; n <= 4; n += 1) {
      await recordLoginFailure(d1, "user", "ana", new Date(NOW.getTime() + n * 1000));
      expect((await loginAttemptStatus(d1, "user", "ana", NOW)).failures).toBe(n);
    }
    await recordLoginFailure(d1, "user", "ana", NOW);
    expect(await loginAttemptStatus(d1, "user", "ana", NOW)).toMatchObject({ locked: true });
    const later = new Date(NOW.getTime() + 16 * 60_000);
    expect(await loginAttemptStatus(d1, "user", "ana", later)).toEqual({ locked: false, failures: 0, needsChallenge: false });
    await recordLoginFailure(d1, "user", "ana", later);
    expect(await loginAttemptStatus(d1, "user", "ana", later)).toMatchObject({ locked: false, failures: 1 });
    await clearLoginFailures(d1, "user", "ana");
    expect(await loginAttemptStatus(d1, "user", "ana", later)).toEqual({ locked: false, failures: 0, needsChallenge: false });
  });

  it("escopos e nomes diferentes não se misturam", async () => {
    const { d1 } = createTestDatabase();
    await recordLoginFailure(d1, "user", "ana", NOW);
    expect((await loginAttemptStatus(d1, "master", "ana", NOW)).failures).toBe(0);
    expect((await loginAttemptStatus(d1, "user", "rui", NOW)).failures).toBe(0);
  });

  it("erros simultâneos não se perdem na contagem", async () => {
    const { d1 } = createTestDatabase();
    await Promise.all(Array.from({ length: 5 }, () => recordLoginFailure(d1, "user", "ana", NOW)));
    expect(await loginAttemptStatus(d1, "user", "ana", NOW)).toMatchObject({ locked: true, failures: 5 });
  });

  it("nome gigante vira chave limitada e não quebra", async () => {
    const { d1 } = createTestDatabase();
    await recordLoginFailure(d1, "user", "x".repeat(5000), NOW);
    expect((await loginAttemptStatus(d1, "user", "x".repeat(5000), NOW)).failures).toBe(1);
  });

  it("a limpeza apaga só o que está parado há mais de 24 horas", async () => {
    const { d1, sqlite } = createTestDatabase();
    await recordLoginFailure(d1, "user", "velho", new Date(NOW.getTime() - 25 * 3_600_000));
    await recordLoginFailure(d1, "user", "ontem", new Date(NOW.getTime() - 23 * 3_600_000));
    await recordLoginFailure(d1, "user", "hoje", NOW);
    expect(await purgeLoginAttempts(d1, NOW)).toEqual({ purged: 1 });
    expect((sqlite.prepare("SELECT COUNT(*) AS n FROM login_attempts").get() as { n: number }).n).toBe(2);
  });
});

describe("limite por IP", () => {
  it("usa IP e escopo na chave, aceita sem binding e segue se o binding falhar", async () => {
    const limiter = { limit: vi.fn(async () => ({ success: false })) };
    expect(await allowLoginFromIp(limiter, "203.0.113.1", "master")).toBe(false);
    expect(limiter.limit).toHaveBeenCalledWith({ key: "master-login:203.0.113.1" });
    await allowLoginFromIp(limiter, null, "user");
    expect(limiter.limit).toHaveBeenLastCalledWith({ key: "user-login:desconhecido" });
    expect(await allowLoginFromIp(undefined, "203.0.113.1", "user")).toBe(true);
    expect(await allowLoginFromIp({ limit: async () => { throw new Error("fora do ar"); } }, "203.0.113.1", "user")).toBe(true);
  });
});

describe("guarda do login", () => {
  const env = { TURNSTILE_SECRET: "segredo", TURNSTILE_SITE_KEY: "chave" };
  const verified = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
  async function guardAfter(failures: number, extra: { token?: unknown; fetcher?: typeof fetch; env?: typeof env | Record<string, never> } = {}) {
    const { d1 } = createTestDatabase();
    for (let n = 0; n < failures; n += 1) await recordLoginFailure(d1, "user", "ana", NOW);
    return guardLoginAttempt({ db: d1, scope: "user", subject: "ana", env: extra.env ?? env, token: extra.token, ip: "203.0.113.1", hostname: "app.exemplo", now: NOW, fetcher: extra.fetcher });
  }
  const good = { success: true, action: "login", hostname: "app.exemplo" };

  it("até 2 erros segue sem consultar o Turnstile", async () => {
    const fetcher = verified(good);
    expect(await guardAfter(2, { fetcher })).toEqual({ kind: "proceed" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("com 3 erros e sem token pede o desafio com a chave do widget", async () => {
    expect(await guardAfter(3, { fetcher: verified(good) })).toEqual({ kind: "challenge", siteKey: "chave" });
  });
  it("com 3 erros e token válido segue; ação de outra tela, host diferente ou recusa pedem de novo", async () => {
    expect(await guardAfter(3, { token: "t", fetcher: verified(good) })).toEqual({ kind: "proceed" });
    expect((await guardAfter(3, { token: "t", fetcher: verified({ ...good, action: "master_login" }) })).kind).toBe("challenge");
    expect((await guardAfter(3, { token: "t", fetcher: verified({ ...good, hostname: "outro" }) })).kind).toBe("challenge");
    expect((await guardAfter(3, { token: "t", fetcher: verified({ success: false }) })).kind).toBe("challenge");
  });
  it("Turnstile sem resposta ou sem configuração fecha para quem já errou 3 vezes", async () => {
    expect((await guardAfter(3, { token: "t", fetcher: (async () => { throw new Error("rede"); }) as unknown as typeof fetch })).kind).toBe("unavailable");
    expect((await guardAfter(3, { token: "t", fetcher: (async () => new Response("", { status: 500 })) as unknown as typeof fetch })).kind).toBe("unavailable");
    expect((await guardAfter(3, { token: "t", env: {} })).kind).toBe("unavailable");
    expect((await guardAfter(3, { token: "t", env: { TURNSTILE_SECRET: "só o segredo" } as never })).kind).toBe("unavailable");
  });
  it("conta bloqueada recusa sem consultar o Turnstile", async () => {
    const fetcher = verified(good);
    expect(await guardAfter(5, { token: "t", fetcher })).toEqual({ kind: "locked" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("o Master usa a ação master_login", () => {
    expect(LOGIN_TURNSTILE_ACTION).toEqual({ user: "login", master: "master_login" });
  });
});

describe("helpers da tela (login-challenge-flow)", () => {
  it("só reconhece o pedido de verificação com a chave do widget", () => {
    const asked = new ApiError("Confirme", { status: 403, kind: "client", payload: { code: "turnstile_required", siteKey: "chave" } });
    expect(challengeSiteKey(asked)).toBe("chave");
    expect(challengeSiteKey(new ApiError("x", { status: 403, kind: "client", payload: { code: "turnstile_required" } }))).toBeNull();
    expect(challengeSiteKey(new ApiError("x", { status: 403, kind: "client", payload: { code: "outro", siteKey: "chave" } }))).toBeNull();
    expect(challengeSiteKey(new Error("rede"))).toBeNull();
    expect(challengeSiteKey("texto")).toBeNull();
  });
  it("manda o cabeçalho só quando há token", () => {
    expect(turnstileHeaders("abc")).toEqual({ "x-turnstile-token": "abc" });
    expect(turnstileHeaders("")).toEqual({});
  });
});
