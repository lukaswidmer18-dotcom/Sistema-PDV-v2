import { describe, expect, it } from "vitest";
import { createAppHarness } from "./app-harness";
import {
  STAGING_BANNER_TEXT,
  STAGING_TITLE_PREFIX,
  environmentBanner,
  loadEnvironmentBanner,
  normalizeEnvironment,
  titleWithEnvironment,
} from "../src/environment-info";

/**
 * Homologação e produção têm bancos, Masters e Empresas separados e a mesma tela. O Worker declara o ambiente em APP_ENV,
 * o /api/health devolve e o app mostra a faixa "Homologação" só no staging. Produção nunca ganha faixa.
 */
describe("/api/health informa o ambiente", () => {
  it("sem APP_ENV conta como produção", async () => {
    const h = createAppHarness();
    const result = await h.request("/api/health");
    expect(result.status).toBe(200);
    expect(result.json.environment).toBe("production");
  });

  it("APP_ENV=staging informa homologação", async () => {
    const h = createAppHarness();
    h.env.APP_ENV = "staging";
    const result = await h.request("/api/health");
    expect(result.json.environment).toBe("staging");
  });

  it("valor desconhecido não vira homologação nem aparece cru na resposta", async () => {
    const h = createAppHarness();
    h.env.APP_ENV = "<script>alert(1)</script>";
    const result = await h.request("/api/health");
    expect(result.json.environment).toBe("production");
    expect(result.text).not.toContain("script");
  });
});

describe("normalizeEnvironment", () => {
  it.each([
    ["staging", "staging"],
    ["production", "production"],
    ["Staging", "production"],
    ["", "production"],
    [undefined, "production"],
    [null, "production"],
    [42, "production"],
  ])("%j vira %s", (value, expected) => {
    expect(normalizeEnvironment(value)).toBe(expected);
  });
});

describe("environmentBanner", () => {
  it("homologação ganha o texto da faixa", () => {
    expect(environmentBanner({ ok: true, environment: "staging" })).toBe(STAGING_BANNER_TEXT);
  });

  it("produção e resposta antiga (sem environment) não ganham faixa", () => {
    expect(environmentBanner({ ok: true, environment: "production" })).toBeNull();
    expect(environmentBanner({ ok: true })).toBeNull();
  });

  it("resposta que não é objeto não ganha faixa", () => {
    expect(environmentBanner(null)).toBeNull();
    expect(environmentBanner("staging")).toBeNull();
    expect(environmentBanner(undefined)).toBeNull();
  });
});

describe("titleWithEnvironment", () => {
  it("põe o prefixo na aba da homologação", () => {
    expect(titleWithEnvironment("Primor | Sistema de PDV", STAGING_BANNER_TEXT)).toBe(`${STAGING_TITLE_PREFIX}Primor | Sistema de PDV`);
  });

  it("não repete o prefixo (o React em desenvolvimento roda o efeito duas vezes)", () => {
    const once = titleWithEnvironment("Primor", STAGING_BANNER_TEXT);
    expect(titleWithEnvironment(once, STAGING_BANNER_TEXT)).toBe(once);
  });

  it("em produção o título não muda", () => {
    expect(titleWithEnvironment("Primor | Sistema de PDV", null)).toBe("Primor | Sistema de PDV");
  });
});

describe("loadEnvironmentBanner", () => {
  const respond = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("lê o /api/health sem usar cache", async () => {
    let seen: { url: string; cache?: RequestCache } | null = null;
    const fetcher = (async (url: string, init?: RequestInit) => {
      seen = { url, cache: init?.cache };
      return new Response(JSON.stringify({ environment: "staging" }));
    }) as unknown as typeof fetch;
    expect(await loadEnvironmentBanner(fetcher)).toBe(STAGING_BANNER_TEXT);
    expect(seen).toEqual({ url: "/api/health", cache: "no-store" });
  });

  it("produção não ganha faixa", async () => {
    expect(await loadEnvironmentBanner(respond({ environment: "production" }))).toBeNull();
  });

  it("sem rede não quebra e não mostra faixa", async () => {
    const offline = (async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch;
    expect(await loadEnvironmentBanner(offline)).toBeNull();
  });

  it("resposta com erro ou corpo inválido não mostra faixa", async () => {
    expect(await loadEnvironmentBanner(respond({ environment: "staging" }, 503))).toBeNull();
    const invalid = (async () => new Response("não é json")) as unknown as typeof fetch;
    expect(await loadEnvironmentBanner(invalid)).toBeNull();
  });
});
