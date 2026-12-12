import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError, NETWORK_MESSAGE, SESSION_EXPIRED_MESSAGE, TIMEOUT_MESSAGE, errorMessage, isAuthError, isNetworkFailure, isRetryableLater, onSessionExpired, requestJson,
} from "../src/api-client";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const rejection = async (promise: Promise<unknown>) => { try { await promise; } catch (cause) { return cause; } throw new Error("a chamada deveria falhar"); };

describe("requestJson: erros em português", () => {
  it("mapeia falha de rede (TypeError) para ApiError de rede, sem expor a mensagem do navegador", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const cause = await rejection(requestJson("/api/x", { method: "POST", body: "{}" }));
    expect(cause).toBeInstanceOf(ApiError);
    expect(cause).toMatchObject({ kind: "network", status: 0, message: NETWORK_MESSAGE });
    expect(isNetworkFailure(cause)).toBe(true);
    expect(isRetryableLater(cause)).toBe(true);
  });

  it("mapeia resposta que não é JSON em sucesso (SyntaxError) para erro de resposta inesperada", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>oops</html>", { status: 200 })));
    const cause = await rejection(requestJson("/api/x"));
    expect(cause).toMatchObject({ kind: "invalid_response" });
    expect((cause as Error).message).not.toMatch(/JSON|Unexpected/i);
  });

  it("usa uma mensagem de servidor indisponível quando o erro 502 vem em HTML", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>Bad gateway</html>", { status: 502 })));
    const cause = await rejection(requestJson("/api/x"));
    expect(cause).toMatchObject({ kind: "server", status: 502 });
    expect((cause as Error).message).toMatch(/indisponível/);
  });

  it("preserva a mensagem e o código enviados pela API em erros 4xx", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ error: "Este Produto já foi registrado", code: "product_already_recorded" }, 409)));
    const cause = await rejection(requestJson("/api/x", { method: "POST", body: "{}" }));
    expect(cause).toMatchObject({ kind: "client", status: 409, code: "product_already_recorded", message: "Este Produto já foi registrado" });
    expect(isRetryableLater(cause)).toBe(false);
  });

  it("aborta mutações lentas e devolve erro de tempo esgotado", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    })));
    const pending = rejection(requestJson("/api/x", { method: "POST", body: "{}" }));
    await vi.advanceTimersByTimeAsync(20_000);
    const cause = await pending;
    expect(cause).toMatchObject({ kind: "timeout", message: TIMEOUT_MESSAGE });
    expect(isNetworkFailure(cause)).toBe(true);
  });

  it("não aplica o limite de 20 s quando timeoutMs é 0", async () => {
    vi.useFakeTimers();
    let release!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => { release = resolve; })));
    const pending = requestJson<{ ok: boolean }>("/api/x", { method: "POST", body: "{}", timeoutMs: 0 });
    await vi.advanceTimersByTimeAsync(60_000);
    release(json({ ok: true }));
    await expect(pending).resolves.toEqual({ ok: true });
  });

  it("devolve o AbortError original quando foi o chamador que cancelou", async () => {
    vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    })));
    const controller = new AbortController();
    const pending = rejection(requestJson("/api/x", { signal: controller.signal }));
    controller.abort();
    const cause = await pending;
    expect(cause).not.toBeInstanceOf(ApiError);
    expect((cause as Error).name).toBe("AbortError");
  });
});

describe("requestJson: sessão vencida", () => {
  it("avisa quem assinou quando uma chamada autenticada recebe 401 e usa a mensagem de sessão vencida", async () => {
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ error: "Não autenticado" }, 401)));
    const cause = await rejection(requestJson("/api/visits/abc/finish", { method: "PATCH", body: "{}" }));
    unsubscribe();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(cause).toMatchObject({ kind: "auth", status: 401, message: SESSION_EXPIRED_MESSAGE });
    expect(isAuthError(cause)).toBe(true);
    expect(isRetryableLater(cause)).toBe(true);
  });

  it("não trata 401 de login, /me e rotas master como sessão vencida", async () => {
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);
    for (const url of ["/api/login", "/api/me", "/api/master/me", "/api/master/team"]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ error: "Usuário ou senha inválidos" }, 401)));
      const cause = await rejection(requestJson(url, { method: "POST", body: "{}" }));
      expect(cause).toMatchObject({ kind: "auth", message: "Usuário ou senha inválidos" });
    }
    unsubscribe();
    expect(listener).not.toHaveBeenCalled();
  });

  it("para de avisar depois de cancelada a assinatura", async () => {
    const listener = vi.fn();
    onSessionExpired(listener)();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ error: "Não autenticado" }, 401)));
    await rejection(requestJson("/api/field/package"));
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("errorMessage", () => {
  it("prioriza a mensagem do ApiError, traduz TypeError cru e usa o texto de reserva", () => {
    expect(errorMessage(new ApiError("Falhou", { kind: "client", status: 422 }), "reserva")).toBe("Falhou");
    expect(errorMessage(new TypeError("Load failed"), "reserva")).toBe(NETWORK_MESSAGE);
    expect(errorMessage(new Error("Mensagem própria"), "reserva")).toBe("Mensagem própria");
    expect(errorMessage("texto solto", "reserva")).toBe("reserva");
  });
});
