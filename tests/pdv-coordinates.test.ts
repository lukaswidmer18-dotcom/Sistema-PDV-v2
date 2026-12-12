import { describe, expect, it } from "vitest";
import { formatLatLng, openStreetMapPointUrl, parseLatLng, readCoordinatePayload } from "../src/pdv-coordinates";

describe("leitura de 'latitude, longitude' colada", () => {
  it.each([
    ["-23.55052, -46.63331", -23.55052, -46.63331],
    ["-23.55052,-46.63331", -23.55052, -46.63331],
    ["-23.55052 -46.63331", -23.55052, -46.63331],
    ["-23.55052;-46.63331", -23.55052, -46.63331],
    ["-23,55052; -46,63331", -23.55052, -46.63331],
    ["-23,55052 -46,63331", -23.55052, -46.63331],
    ["-23,55052, -46,63331", -23.55052, -46.63331],
    ["  (-23.55052, -46.63331)  ", -23.55052, -46.63331],
    ["−23.55052, −46.63331", -23.55052, -46.63331],
    ["-23, -46", -23, -46],
    ["-23,-46", -23, -46],
    ["+10.5 ; 20.25", 10.5, 20.25],
    ["-23.5505199999, -46.6333100001", -23.55052, -46.63331],
  ])("aceita %j", (text, latitude, longitude) => {
    expect(parseLatLng(text)).toEqual({ kind: "ok", latitude, longitude });
  });

  it("trata texto vazio como ausência de coordenada", () => {
    expect(parseLatLng("")).toEqual({ kind: "empty" });
    expect(parseLatLng("   ")).toEqual({ kind: "empty" });
  });

  it.each(["abc", "-23.5", "-23.5, -46.6, 10", "-23.5, abc", "1e3, 2", "-23.55.1, -46", "23°33'S 46°38'W"])("recusa formato inválido %j", (text) => {
    const result = parseLatLng(text);
    expect(result.kind).toBe("error");
    if (result.kind === "error") expect(result.message).toMatch(/latitude, longitude/i);
  });

  it("recusa coordenada fora da Terra", () => {
    expect(parseLatLng("10, 200")).toMatchObject({ kind: "error", message: expect.stringMatching(/fora do intervalo/i) });
    expect(parseLatLng("95, 200")).toMatchObject({ kind: "error" });
  });

  it("sugere conferir a ordem quando a latitude não cabe mas a longitude caberia", () => {
    const wrongOrder = parseLatLng("-120.5, -46.63331");
    expect(wrongOrder.kind).toBe("error");
    if (wrongOrder.kind === "error") expect(wrongOrder.message).toMatch(/ordem/i);
  });
});

describe("apresentação e link de conferência", () => {
  it("formata com 6 casas no máximo e ponto decimal", () => {
    expect(formatLatLng(-23.5505199, -46.63331)).toBe("-23.55052, -46.63331");
    expect(formatLatLng(0, 0)).toBe("0, 0");
  });

  it("monta o link do OpenStreetMap só com a coordenada do PDV", () => {
    const url = new URL(openStreetMapPointUrl(-23.55052, -46.63331));
    expect(url.origin).toBe("https://www.openstreetmap.org");
    expect(url.searchParams.get("mlat")).toBe("-23.55052");
    expect(url.searchParams.get("mlon")).toBe("-46.63331");
    expect(url.hash).toBe("#map=17/-23.55052/-46.63331");
  });

  it("não gera link para coordenada inválida", () => {
    expect(() => openStreetMapPointUrl(91, 0)).toThrow("Coordenadas inválidas");
  });
});

describe("coordenadas no corpo de POST/PATCH /pdvs", () => {
  it("mantém a coordenada quando as duas chaves faltam", () => {
    expect(readCoordinatePayload({ name: "Loja" })).toEqual({ ok: true, patch: { kind: "keep" } });
  });

  it("aceita o par numérico e arredonda a 6 casas", () => {
    expect(readCoordinatePayload({ latitude: -23.55052123, longitude: -46.633309 })).toEqual({
      ok: true, patch: { kind: "set", latitude: -23.550521, longitude: -46.633309 },
    });
  });

  it("aceita null nos dois campos para limpar a coordenada", () => {
    expect(readCoordinatePayload({ latitude: null, longitude: null })).toEqual({ ok: true, patch: { kind: "set", latitude: null, longitude: null } });
  });

  it("recusa coordenada parcial (tudo ou nada)", () => {
    expect(readCoordinatePayload({ latitude: -23.5 })).toEqual({ ok: false, error: "Latitude e longitude devem vir juntas" });
    expect(readCoordinatePayload({ latitude: -23.5, longitude: null })).toEqual({ ok: false, error: "Latitude e longitude devem vir juntas" });
    expect(readCoordinatePayload({ longitude: 10 })).toEqual({ ok: false, error: "Latitude e longitude devem vir juntas" });
  });

  it("recusa valores fora dos limites, textos e números não finitos", () => {
    expect(readCoordinatePayload({ latitude: 91, longitude: 0 })).toEqual({ ok: false, error: "Coordenadas inválidas" });
    expect(readCoordinatePayload({ latitude: 0, longitude: 181 })).toEqual({ ok: false, error: "Coordenadas inválidas" });
    expect(readCoordinatePayload({ latitude: "-23.5", longitude: "-46.6" })).toEqual({ ok: false, error: "Coordenadas inválidas" });
    expect(readCoordinatePayload({ latitude: Number.NaN, longitude: 0 })).toEqual({ ok: false, error: "Coordenadas inválidas" });
    expect(readCoordinatePayload({ latitude: Infinity, longitude: 0 })).toEqual({ ok: false, error: "Coordenadas inválidas" });
  });
});
