import { describe, expect, it } from "vitest";
import { VALIDITY_WARNING_DAYS } from "../src/execution-score";
import { shiftDay } from "../src/content-report-domain";
import {
  VALIDITY_EXPIRY_LABELS, VALIDITY_SORTS, parseValidityFilters, validityBounds, validitySearchParams, validitySituation,
} from "../src/content-validity-domain";

const today = "2026-12-15";

describe("situação de vencimento", () => {
  it("vence hoje não é vencido; ontem é; o dia 30 conta como até 30 dias e o 31 não", () => {
    expect(validitySituation("2026-12-14", today)).toBe("expired");
    expect(validitySituation("2026-12-15", today)).toBe("soon");
    expect(validitySituation("2026-12-16", today)).toBe("soon");
    expect(validitySituation("2027-01-14", today)).toBe("soon");
    expect(validitySituation("2027-01-15", today)).toBe("later");
  });

  it("a janela é a constante da Nota, sem segunda definição", () => {
    expect(VALIDITY_WARNING_DAYS).toBe(30);
    expect(validityBounds(today)).toEqual({ today, soonLimit: shiftDay(today, VALIDITY_WARNING_DAYS) });
    expect(VALIDITY_EXPIRY_LABELS.soon).toContain(String(VALIDITY_WARNING_DAYS));
  });

  it("atravessa fim de mês, de ano e ano bissexto", () => {
    expect(validityBounds("2027-12-20").soonLimit).toBe("2028-01-19");
    expect(validityBounds("2028-02-01").soonLimit).toBe("2028-03-02");
    expect(validitySituation("2028-03-02", "2028-02-01")).toBe("soon");
    expect(validitySituation("2028-03-03", "2028-02-01")).toBe("later");
  });
});

describe("filtros da Validade", () => {
  it("abre por Produto, com situação de vencimento 'todas' e vencimento mais próximo primeiro na lista de registros", () => {
    const parsed = parseValidityFilters({}, today);
    expect(parsed.ok && parsed.value).toMatchObject({ view: "products", expiry: "all", productId: null, sort: "name", dir: "asc", page: 1, situation: "all" });
    const records = parseValidityFilters({ view: "records" }, today);
    expect(records.ok && records.value).toMatchObject({ view: "records", sort: "expiration", dir: "asc" });
  });

  it("recusa situação de vencimento, visão e coluna inválidas", () => {
    expect(parseValidityFilters({ expiry: "tomorrow" }, today)).toEqual({ ok: false, error: "Situação de vencimento inválida." });
    expect(parseValidityFilters({ view: "constructor" }, today)).toEqual({ ok: false, error: "Visão do relatório inválida." });
    expect(parseValidityFilters({ view: "records", sort: "boxes" }, today)).toEqual({ ok: false, error: "Coluna de ordenação inválida." });
  });

  it("herda as regras comuns de período e página", () => {
    expect(parseValidityFilters({ from: "2026-01-01", to: "2027-01-01" }, today).ok).toBe(false);
    expect(parseValidityFilters({ from: "2026-01-01", to: "2026-12-31" }, today).ok).toBe(true);
    expect(parseValidityFilters({ page: "0" }, today)).toEqual({ ok: false, error: "Página inválida." });
  });

  it("o endereço leva só o que difere do padrão e reabre o mesmo recorte", () => {
    expect(validitySearchParams((parseValidityFilters({}, today) as { value: never }).value, today).toString()).toBe("");
    const query = { view: "records", expiry: "soon", productId: "pr1", pdvId: "p1", situation: "completed", q: "centro", sort: "quantity", dir: "desc", page: "3", from: "2026-11-01", to: "2026-11-30" };
    const parsed = parseValidityFilters(query, today);
    expect(parsed.ok).toBe(true);
    const params = validitySearchParams((parsed as { value: never }).value, today);
    expect(Object.fromEntries(params)).toEqual(query);
    expect(parseValidityFilters(Object.fromEntries(params), today)).toEqual(parsed);
  });

  it("toda coluna ordenável tem um padrão que está na própria lista", () => {
    for (const sorts of Object.values(VALIDITY_SORTS)) expect(sorts.keys).toContain(sorts.default);
  });
});
