import { describe, expect, it } from "vitest";
import { forgottenAfter, localWallTimeToInstant, monthsBefore, normalizeDbTimestamp, toDbTimestamp } from "../src/scheduled-time";

const iso = (date: Date | null) => date?.toISOString() ?? null;

describe("corte das 03:00 locais do dia seguinte", () => {
  it("São Paulo (sem horário de verão): 03:00 local é 06:00 UTC", () => {
    expect(iso(forgottenAfter("2026-12-11", "America/Sao_Paulo"))).toBe("2026-12-12T06:00:00.000Z");
  });

  it("fuso a leste de UTC cai no dia UTC anterior (Tóquio)", () => {
    expect(iso(forgottenAfter("2026-12-11", "Asia/Tokyo"))).toBe("2026-12-11T18:00:00.000Z");
  });

  it("respeita o horário de verão: início (08/03/2026) e fim (01/11/2026) em Nova York", () => {
    expect(iso(forgottenAfter("2026-12-11", "America/New_York"))).toBe("2026-12-12T08:00:00.000Z");
    expect(iso(forgottenAfter("2026-03-07", "America/New_York"))).toBe("2026-03-08T07:00:00.000Z");
    expect(iso(forgottenAfter("2026-10-31", "America/New_York"))).toBe("2026-11-01T08:00:00.000Z");
  });

  it("vira o mês e o ano", () => {
    expect(iso(forgottenAfter("2026-12-31", "America/Sao_Paulo"))).toBe("2027-01-01T06:00:00.000Z");
  });

  it("devolve null para data ou fuso inválidos", () => {
    expect(forgottenAfter("2026-02-30", "America/Sao_Paulo")).toBeNull();
    expect(forgottenAfter("2026-12-11", "Marte/Olimpo")).toBeNull();
    expect(localWallTimeToInstant("2026-12-11", 24, "America/Sao_Paulo")).toBeNull();
  });
});

describe("datas do banco", () => {
  it("normaliza ISO com e sem fuso para o formato do banco", () => {
    expect(normalizeDbTimestamp("2026-12-11T20:30:00.000Z")).toBe("2026-12-11 20:30:00");
    expect(normalizeDbTimestamp("2026-12-11T17:30:00-03:00")).toBe("2026-12-11 20:30:00");
    expect(normalizeDbTimestamp("2026-12-11 20:30:00")).toBe("2026-12-11 20:30:00");
    expect(normalizeDbTimestamp("lixo")).toBeNull();
    expect(normalizeDbTimestamp(null)).toBeNull();
  });

  it("toDbTimestamp grava em UTC sem milissegundos", () => {
    expect(toDbTimestamp(new Date("2026-12-12T06:00:00.987Z"))).toBe("2026-12-12 06:00:00");
  });

  it("monthsBefore ajusta o fim do mês e o ano bissexto", () => {
    expect(monthsBefore(new Date("2026-12-12T10:00:00Z"), 12).toISOString()).toBe("2025-12-12T10:00:00.000Z");
    expect(monthsBefore(new Date("2026-03-31T00:00:00Z"), 1).toISOString()).toBe("2026-02-28T00:00:00.000Z");
    expect(monthsBefore(new Date("2028-02-29T00:00:00Z"), 12).toISOString()).toBe("2027-02-28T00:00:00.000Z");
  });
});
