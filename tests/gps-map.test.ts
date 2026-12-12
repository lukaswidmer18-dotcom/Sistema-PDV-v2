import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EVENT_COLORS, LIVE_REFRESH_MS, TILE_ATTRIBUTION, TILE_CROSS_ORIGIN, TILE_REFERRER_POLICY, TILE_URL_TEMPLATE, evaluateTileHealth, tileUrlIsHttps,
} from "../src/gps-map-config";
import { buildGpsQuery, defaultFilterState, fitKeyOf, localDateString, validateFilterRange, type GpsFilterState } from "../src/gps-screen-model";
import { startVisibleTicker } from "../src/gps-visible-ticker";

describe("configuração do mapa", () => {
  it("usa tiles do OpenStreetMap por HTTPS, com atribuição visível e Referer de origem", () => {
    expect(tileUrlIsHttps(TILE_URL_TEMPLATE)).toBe(true);
    expect(new URL(TILE_URL_TEMPLATE.replace("{z}", "1").replace("{x}", "2").replace("{y}", "3")).origin).toBe("https://tile.openstreetmap.org");
    expect(TILE_ATTRIBUTION).toContain("OpenStreetMap");
    expect(TILE_ATTRIBUTION).toContain("https://www.openstreetmap.org/copyright");
    expect(TILE_ATTRIBUTION).toContain('rel="noreferrer noopener"');
    // a política do OSM exige o Referer: nada de no-referrer / same-origin
    expect(["strict-origin-when-cross-origin", "origin", "origin-when-cross-origin"]).toContain(TILE_REFERRER_POLICY);
    expect(TILE_CROSS_ORIGIN).toBe("anonymous");
  });

  it("recusa modelo de URL sem HTTPS ou sem {z}/{x}/{y}", () => {
    expect(tileUrlIsHttps("http://tile.example.com/{z}/{x}/{y}.png")).toBe(false);
    expect(tileUrlIsHttps("https://tile.example.com/tiles.png")).toBe(false);
    expect(tileUrlIsHttps("https://tile.example.com/{z}/{x}/{y}.png?key=abc")).toBe(true);
  });

  it("dá uma cor a cada tipo de evidência, todas diferentes", () => {
    expect(new Set(Object.values(EVENT_COLORS)).size).toBe(3);
  });

  it("avalia a saúde dos tiles: falha só com erros demais e nenhum acerto à altura", () => {
    expect(evaluateTileHealth({ loaded: 0, failed: 0 })).toBe("unknown");
    expect(evaluateTileHealth({ loaded: 0, failed: 2 })).toBe("unknown");
    expect(evaluateTileHealth({ loaded: 0, failed: 3 })).toBe("failing");
    expect(evaluateTileHealth({ loaded: 5, failed: 3 })).toBe("ok");
    expect(evaluateTileHealth({ loaded: 2, failed: 9 })).toBe("failing");
    expect(evaluateTileHealth({ loaded: 1, failed: 0 })).toBe("ok");
  });
});

describe("filtros da tela de GPS", () => {
  const state: GpsFilterState = { from: "2026-12-01", to: "2026-12-07", promoterId: "u 1", regionId: "r1", showPdvs: true };

  it("começa com os últimos 7 dias no calendário local e PDVs visíveis", () => {
    expect(localDateString(new Date(2026, 11, 12, 23, 30))).toBe("2026-12-12");
    expect(defaultFilterState(new Date(2026, 11, 12, 10, 0))).toEqual({ from: "2026-12-06", to: "2026-12-12", promoterId: "", regionId: "", showPdvs: true });
    expect(defaultFilterState(new Date(2026, 0, 3)).from).toBe("2025-12-28");
  });

  it("valida o período como o servidor: datas reais, em ordem, até 90 dias", () => {
    expect(validateFilterRange(state)).toBeNull();
    expect(validateFilterRange({ from: "", to: "2026-12-07" })).toMatch(/datas/);
    expect(validateFilterRange({ from: "2026-02-30", to: "2026-03-01" })).toMatch(/datas/);
    expect(validateFilterRange({ from: "2026-12-08", to: "2026-12-07" })).toMatch(/anterior/);
    expect(validateFilterRange({ from: "2026-09-01", to: "2026-11-30" })).toBeNull();
    expect(validateFilterRange({ from: "2026-09-01", to: "2026-12-01" })).toMatch(/90 dias/);
  });

  it("monta a consulta: Ao vivo sem datas, Histórico com período; PDVs não vão ao servidor", () => {
    expect(buildGpsQuery("Ao vivo", { ...state, promoterId: "", regionId: "" })).toBe("/api/gps/live");
    expect(buildGpsQuery("Ao vivo", state)).toBe("/api/gps/live?promoterId=u+1&regionId=r1");
    expect(buildGpsQuery("Histórico", state)).toBe("/api/gps/history?from=2026-12-01&to=2026-12-07&promoterId=u+1&regionId=r1");
    expect(buildGpsQuery("Histórico", { ...state, showPdvs: false })).toBe(buildGpsQuery("Histórico", state));
  });

  it("refaz o enquadramento ao mudar filtro, mas não por mudança de datas no Ao vivo", () => {
    const base = fitKeyOf("Ao vivo", state);
    expect(fitKeyOf("Ao vivo", { ...state, from: "2026-11-01" })).toBe(base);
    expect(fitKeyOf("Ao vivo", { ...state, regionId: "r2" })).not.toBe(base);
    expect(fitKeyOf("Ao vivo", { ...state, showPdvs: false })).not.toBe(base);
    expect(fitKeyOf("Histórico", state)).not.toBe(base);
    expect(fitKeyOf("Histórico", { ...state, to: "2026-12-08" })).not.toBe(fitKeyOf("Histórico", state));
  });
});

describe("atualização automática só com a aba visível", () => {
  let visible = true;
  let listeners: Array<() => void> = [];
  const subscribe = (listener: () => void) => { listeners.push(listener); return () => { listeners = listeners.filter((item) => item !== listener); }; };
  const setVisibility = (value: boolean) => { visible = value; for (const listener of [...listeners]) listener(); };

  beforeEach(() => { vi.useFakeTimers(); visible = true; listeners = []; });
  afterEach(() => { vi.useRealTimers(); });

  it("repete a cada 15 s com a aba visível", () => {
    const tick = vi.fn();
    const stop = startVisibleTicker({ intervalMs: LIVE_REFRESH_MS, tick, isVisible: () => visible, subscribe });
    expect(LIVE_REFRESH_MS).toBe(15_000);
    vi.advanceTimersByTime(14_999);
    expect(tick).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(tick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30_000);
    expect(tick).toHaveBeenCalledTimes(3);
    stop();
  });

  it("para com a aba oculta e atualiza na hora ao voltar", () => {
    const tick = vi.fn();
    const stop = startVisibleTicker({ intervalMs: 15_000, tick, isVisible: () => visible, subscribe });
    setVisibility(false);
    vi.advanceTimersByTime(120_000);
    expect(tick).not.toHaveBeenCalled();
    setVisibility(true);
    expect(tick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15_000);
    expect(tick).toHaveBeenCalledTimes(2);
    stop();
  });

  it("não começa se a aba já está oculta, e não duplica o intervalo ao voltar duas vezes", () => {
    visible = false;
    const tick = vi.fn();
    const stop = startVisibleTicker({ intervalMs: 15_000, tick, isVisible: () => visible, subscribe });
    vi.advanceTimersByTime(60_000);
    expect(tick).not.toHaveBeenCalled();
    setVisibility(true);
    setVisibility(true);
    expect(tick).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(15_000);
    expect(tick).toHaveBeenCalledTimes(3);
    stop();
  });

  it("desfaz o intervalo e o ouvinte ao parar", () => {
    const tick = vi.fn();
    const stop = startVisibleTicker({ intervalMs: 15_000, tick, isVisible: () => visible, subscribe });
    stop();
    expect(listeners).toHaveLength(0);
    vi.advanceTimersByTime(60_000);
    expect(tick).not.toHaveBeenCalled();
  });
});
