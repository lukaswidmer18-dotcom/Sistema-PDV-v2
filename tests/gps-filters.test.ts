import { describe, expect, it } from "vitest";
import { parseGpsFilters } from "../src/gps-filters";

const now = new Date("2026-12-12T15:00:00Z");
const reader = (values: Record<string, string>) => (name: string) => values[name];

describe("filtros de GPS", () => {
  it("usa os últimos 7 dias e o limite 500 quando nada é informado", () => {
    expect(parseGpsFilters(reader({}), { now, withRange: true })).toEqual({
      ok: true, value: { from: "2026-12-06", to: "2026-12-12", promoterId: null, regionId: null, limit: 500 },
    });
  });

  it("aceita intervalo, Promotor, Região e limite", () => {
    expect(parseGpsFilters(reader({ from: "2026-11-01", to: "2026-12-01", promoterId: " u1 ", regionId: "r1", limit: "250" }), { now, withRange: true })).toEqual({
      ok: true, value: { from: "2026-11-01", to: "2026-12-01", promoterId: "u1", regionId: "r1", limit: 250 },
    });
  });

  it("aceita exatamente 90 dias e recusa 91", () => {
    expect(parseGpsFilters(reader({ from: "2026-09-01", to: "2026-11-30" }), { now, withRange: true }).ok).toBe(true);
    expect(parseGpsFilters(reader({ from: "2026-09-01", to: "2026-12-01" }), { now, withRange: true })).toEqual({ ok: false, error: "O intervalo máximo para consultar posições é de 90 dias" });
  });

  it("exige as duas datas, reais e em ordem", () => {
    const invalid = { ok: false, error: "Informe um intervalo de datas válido" };
    expect(parseGpsFilters(reader({ from: "2026-12-01" }), { now, withRange: true })).toEqual(invalid);
    expect(parseGpsFilters(reader({ to: "2026-12-01" }), { now, withRange: true })).toEqual(invalid);
    expect(parseGpsFilters(reader({ from: "2026-02-30", to: "2026-03-01" }), { now, withRange: true })).toEqual(invalid);
    expect(parseGpsFilters(reader({ from: "ontem", to: "hoje" }), { now, withRange: true })).toEqual(invalid);
    expect(parseGpsFilters(reader({ from: "2026-12-10", to: "2026-12-01" }), { now, withRange: true })).toEqual({ ok: false, error: "A data final não pode ser anterior à data inicial" });
  });

  it.each(["0", "1001", "-5", "abc", "1.5", "99999999"])("recusa limite %j", (limit) => {
    const result = parseGpsFilters(reader({ limit }), { now, withRange: true });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Limite inválido/);
  });

  it("aceita o limite máximo", () => {
    const result = parseGpsFilters(reader({ limit: "1000" }), { now, withRange: false });
    expect(result).toMatchObject({ ok: true, value: { limit: 1000 } });
  });

  it("ao vivo ignora datas, mesmo inválidas, e mantém Promotor e Região", () => {
    expect(parseGpsFilters(reader({ from: "lixo", to: "lixo", promoterId: "u2", regionId: "r9" }), { now, withRange: false })).toEqual({
      ok: true, value: { from: "", to: "", promoterId: "u2", regionId: "r9", limit: 500 },
    });
  });

  it("corta ids muito longos e trata vazio como ausente", () => {
    const result = parseGpsFilters(reader({ promoterId: "x".repeat(300), regionId: "  " }), { now, withRange: false });
    expect(result).toMatchObject({ ok: true, value: { regionId: null } });
    if (result.ok) expect(result.value.promoterId).toHaveLength(80);
  });
});
