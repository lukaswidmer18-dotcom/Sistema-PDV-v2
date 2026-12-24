import { describe, expect, it } from "vitest";
import {
  FUEL_PRICE_CENTS_MAX, FUEL_PRICE_CENTS_MIN, KM_PER_LITER_TENTHS_MAX, KM_PER_LITER_TENTHS_MIN,
  formatFuelPrice, formatKmPerLiter, parseKmPerLiterText, parseReaisText, parseRouteCostSettings,
} from "../src/route-cost-settings";

/** Parâmetros de combustível do Planejador de Rotas (ticket 32; spec agentes-planejador-de-rotas, ficha 01): preço do litro em centavos e consumo em décimos de km por litro. */
describe("parseRouteCostSettings", () => {
  it("aceita preço e consumo inteiros dentro da faixa", () => {
    expect(parseRouteCostSettings({ fuelPriceCents: 619, kmPerLiterTenths: 115 })).toEqual({ ok: true, value: { fuelPriceCents: 619, kmPerLiterTenths: 115 } });
  });
  it("aceita os limites da faixa", () => {
    expect(parseRouteCostSettings({ fuelPriceCents: FUEL_PRICE_CENTS_MIN, kmPerLiterTenths: KM_PER_LITER_TENTHS_MIN }).ok).toBe(true);
    expect(parseRouteCostSettings({ fuelPriceCents: FUEL_PRICE_CENTS_MAX, kmPerLiterTenths: KM_PER_LITER_TENTHS_MAX }).ok).toBe(true);
  });
  it("usa a faixa da spec: preço de 1 a 5.000 centavos e consumo de 10 a 400 décimos", () => {
    expect([FUEL_PRICE_CENTS_MIN, FUEL_PRICE_CENTS_MAX, KM_PER_LITER_TENTHS_MIN, KM_PER_LITER_TENTHS_MAX]).toEqual([1, 5000, 10, 400]);
  });
  it("recusa fora da faixa, com mensagem em português que diz qual campo", () => {
    const price = parseRouteCostSettings({ fuelPriceCents: 0, kmPerLiterTenths: 115 });
    expect(price).toMatchObject({ ok: false });
    expect(price.ok === false && price.error).toMatch(/preço/i);
    const priceHigh = parseRouteCostSettings({ fuelPriceCents: 5001, kmPerLiterTenths: 115 });
    expect(priceHigh.ok).toBe(false);
    const consumption = parseRouteCostSettings({ fuelPriceCents: 619, kmPerLiterTenths: 9 });
    expect(consumption.ok === false && consumption.error).toMatch(/consumo/i);
    expect(parseRouteCostSettings({ fuelPriceCents: 619, kmPerLiterTenths: 401 }).ok).toBe(false);
  });
  it("recusa o que não é inteiro: decimal, texto, nulo, NaN e infinito", () => {
    for (const bad of [619.5, "619", null, undefined, Number.NaN, Number.POSITIVE_INFINITY, true, {}, []]) {
      expect(parseRouteCostSettings({ fuelPriceCents: bad, kmPerLiterTenths: 115 }).ok, `preço ${String(bad)}`).toBe(false);
      expect(parseRouteCostSettings({ fuelPriceCents: 619, kmPerLiterTenths: bad }).ok, `consumo ${String(bad)}`).toBe(false);
    }
  });
  it("recusa campo ausente", () => {
    expect(parseRouteCostSettings({ fuelPriceCents: 619 }).ok).toBe(false);
    expect(parseRouteCostSettings({ kmPerLiterTenths: 115 }).ok).toBe(false);
    expect(parseRouteCostSettings({}).ok).toBe(false);
  });
  it("ignora campos a mais e não aceita salário nem hora (ADR 0007)", () => {
    const parsed = parseRouteCostSettings({ fuelPriceCents: 619, kmPerLiterTenths: 115, salary: 3000, hourlyCost: 20 });
    expect(parsed).toEqual({ ok: true, value: { fuelPriceCents: 619, kmPerLiterTenths: 115 } });
  });
});

/** O Admin digita "6,19" e "11,5"; o servidor guarda 619 centavos e 115 décimos. */
describe("texto digitado pelo Admin", () => {
  it("preço: reais com vírgula ou ponto, até 2 casas, viram centavos", () => {
    expect(parseReaisText("6,19")).toBe(619);
    expect(parseReaisText("6.19")).toBe(619);
    expect(parseReaisText("6")).toBe(600);
    expect(parseReaisText(" 6,1 ")).toBe(610);
    expect(parseReaisText("R$ 6,19")).toBe(619);
    expect(parseReaisText("0,01")).toBe(1);
    expect(parseReaisText("50")).toBe(5000);
  });
  it("preço: recusa vazio, negativo, texto, 3 casas, dois separadores e o que passa da faixa", () => {
    for (const bad of ["", "   ", "abc", "-6,19", "6,199", "6,1,9", "1.234,56", "0", "0,00", "50,01", "6,", ",5", "1e2"]) {
      expect(parseReaisText(bad), bad).toBeNull();
    }
  });
  it("consumo: km por litro com 1 casa vira décimos", () => {
    expect(parseKmPerLiterText("11,5")).toBe(115);
    expect(parseKmPerLiterText("11.5")).toBe(115);
    expect(parseKmPerLiterText("12")).toBe(120);
    expect(parseKmPerLiterText(" 8 km/l ")).toBe(80);
    expect(parseKmPerLiterText("1")).toBe(10);
    expect(parseKmPerLiterText("40")).toBe(400);
  });
  it("consumo: recusa vazio, negativo, texto, 2 casas e o que passa da faixa", () => {
    for (const bad of ["", "abc", "-8", "11,55", "0,9", "40,1", "0", "11,", "1e1"]) {
      expect(parseKmPerLiterText(bad), bad).toBeNull();
    }
  });
  it("mostra de volta no formato brasileiro", () => {
    expect(formatFuelPrice(619)).toBe("R$ 6,19");
    expect(formatFuelPrice(600)).toBe("R$ 6,00");
    expect(formatFuelPrice(5)).toBe("R$ 0,05");
    expect(formatKmPerLiter(115)).toBe("11,5 km/l");
    expect(formatKmPerLiter(120)).toBe("12,0 km/l");
  });
});
