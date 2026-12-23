import { describe, expect, it } from "vitest";
import { createAppHarness } from "./app-harness";
import { environmentInfo, loadEnvironmentInfo, normalizeVersion, versionStampText } from "../src/environment-info";

const FULL_SHA = "93a647f0123456789abcdef0123456789abcdef0";

/**
 * Carimbo de versão: o deploy grava o commit publicado em APP_VERSION, o /api/health devolve a versão curta e a tela mostra.
 * Serve para ver, a qualquer hora, qual versão cada ambiente está rodando (homologação, produção) sem abrir o GitHub.
 */
describe("/api/health informa a versão publicada", () => {
  it("devolve os 7 primeiros caracteres do commit", async () => {
    const h = createAppHarness();
    h.env.APP_VERSION = FULL_SHA;
    const result = await h.request("/api/health");
    expect(result.status).toBe(200);
    expect(result.json.version).toBe("93a647f");
  });

  it("sem APP_VERSION (desenvolvimento local, Worker antigo) a versão é null", async () => {
    const h = createAppHarness();
    const result = await h.request("/api/health");
    expect(result.json.version).toBeNull();
  });

  it("valor que não é commit não aparece cru na resposta", async () => {
    const h = createAppHarness();
    h.env.APP_VERSION = "<script>alert(1)</script>";
    const result = await h.request("/api/health");
    expect(result.json.version).toBeNull();
    expect(result.text).not.toContain("script");
  });

  it("não perde o que o /api/health já informava", async () => {
    const h = createAppHarness();
    h.env.APP_VERSION = FULL_SHA;
    h.env.APP_ENV = "staging";
    const result = await h.request("/api/health");
    expect(result.json).toMatchObject({ ok: true, service: "sistema-pdv-v2", environment: "staging", version: "93a647f" });
  });
});

describe("normalizeVersion", () => {
  it.each([
    [FULL_SHA, "93a647f"],
    ["93A647F", "93a647f"],
    ["93a647f", "93a647f"],
    ["  93a647f0  ", "93a647f"],
  ])("%j vira %s", (value, expected) => {
    expect(normalizeVersion(value)).toBe(expected);
  });

  it.each([["dev"], [""], ["93a64"], ["xyz1234"], ["93a647f; DROP TABLE"], [undefined], [null], [42], [{}]])("%j não é versão", (value) => {
    expect(normalizeVersion(value)).toBeNull();
  });
});

describe("environmentInfo", () => {
  it("lê ambiente e versão do /api/health", () => {
    expect(environmentInfo({ ok: true, environment: "staging", version: "93a647f" })).toEqual({ environment: "staging", version: "93a647f" });
    expect(environmentInfo({ ok: true, environment: "production", version: FULL_SHA })).toEqual({ environment: "production", version: "93a647f" });
  });

  it("resposta antiga, sem version, devolve versão null e produção", () => {
    expect(environmentInfo({ ok: true })).toEqual({ environment: "production", version: null });
  });

  it("resposta que não é objeto não informa nada", () => {
    expect(environmentInfo(null)).toBeNull();
    expect(environmentInfo("staging")).toBeNull();
    expect(environmentInfo(undefined)).toBeNull();
  });
});

describe("versionStampText", () => {
  it("junta o ambiente e a versão, em português", () => {
    expect(versionStampText({ environment: "production", version: "93a647f" })).toBe("Produção · versão 93a647f");
    expect(versionStampText({ environment: "staging", version: "93a647f" })).toBe("Homologação · versão 93a647f");
  });

  it("sem versão não desenha carimbo (nada de 'versão null')", () => {
    expect(versionStampText({ environment: "production", version: null })).toBeNull();
    expect(versionStampText(null)).toBeNull();
  });
});

describe("loadEnvironmentInfo", () => {
  const respond = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("lê o /api/health sem usar cache", async () => {
    let seen: { url: string; cache?: RequestCache } | null = null;
    const fetcher = (async (url: string, init?: RequestInit) => {
      seen = { url, cache: init?.cache };
      return new Response(JSON.stringify({ environment: "production", version: "93a647f" }));
    }) as unknown as typeof fetch;
    expect(await loadEnvironmentInfo(fetcher)).toEqual({ environment: "production", version: "93a647f" });
    expect(seen).toEqual({ url: "/api/health", cache: "no-store" });
  });

  it("sem rede, com erro ou com corpo inválido não quebra e não informa nada", async () => {
    const offline = (async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch;
    expect(await loadEnvironmentInfo(offline)).toBeNull();
    expect(await loadEnvironmentInfo(respond({ version: "93a647f" }, 503))).toBeNull();
    const invalid = (async () => new Response("não é json")) as unknown as typeof fetch;
    expect(await loadEnvironmentInfo(invalid)).toBeNull();
  });
});
