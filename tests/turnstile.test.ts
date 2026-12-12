import { describe, expect, it, vi } from "vitest";
import { verifyTurnstile } from "../src/turnstile";

const base = { secret: "segredo-de-teste", token: "token-do-widget", expectedAction: "degustation_request", expectedHostname: "staging.exemplo.dev" };
const answer = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("verifyTurnstile", () => {
  it("aceita resposta de sucesso com ação e host esperados", async () => {
    const fetcher = answer({ success: true, action: "degustation_request", hostname: "staging.exemplo.dev" });
    expect(await verifyTurnstile({ ...base, remoteIp: "203.0.113.9" }, fetcher as unknown as typeof fetch)).toEqual({ ok: true });
    const sent = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(sent).toMatchObject({ secret: "segredo-de-teste", response: "token-do-widget", remoteip: "203.0.113.9" });
  });
  it("recusa token ausente, vazio ou grande demais sem chamar a Cloudflare", async () => {
    const fetcher = answer({ success: true });
    for (const token of [undefined, "", "x".repeat(2049), 42]) expect(await verifyTurnstile({ ...base, token }, fetcher as unknown as typeof fetch)).toEqual({ ok: false, reason: "missing" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("recusa sucesso emitido para outra ação ou outro host", async () => {
    expect(await verifyTurnstile(base, answer({ success: true, action: "login", hostname: "staging.exemplo.dev" }) as unknown as typeof fetch)).toEqual({ ok: false, reason: "invalid" });
    expect(await verifyTurnstile(base, answer({ success: true, action: "degustation_request", hostname: "outro.dev" }) as unknown as typeof fetch)).toEqual({ ok: false, reason: "invalid" });
  });
  it("recusa token inválido", async () => {
    expect(await verifyTurnstile(base, answer({ success: false, "error-codes": ["invalid-input-response"] }) as unknown as typeof fetch)).toEqual({ ok: false, reason: "invalid" });
  });
  it("distingue indisponibilidade da Cloudflare de token inválido", async () => {
    expect(await verifyTurnstile(base, answer({}, 500) as unknown as typeof fetch)).toEqual({ ok: false, reason: "unavailable" });
    expect(await verifyTurnstile(base, vi.fn(async () => { throw new Error("rede"); }) as unknown as typeof fetch)).toEqual({ ok: false, reason: "unavailable" });
  });
});
