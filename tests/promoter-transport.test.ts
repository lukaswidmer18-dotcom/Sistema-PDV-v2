import { describe, expect, it } from "vitest";
import {
  FARE_CENTS_MAX, FARE_CENTS_MIN, FUEL_TYPES, TRANSPORT_MODES, parsePromoterTransport, transportLabel,
} from "../src/promoter-transport";

/** Transporte do Promotor (ticket 32, decisão 15; spec agentes-planejador-de-rotas, ficha 08): meio de transporte, consumo, combustível, preço do litro e passagem. */
const CAR = { mode: "carro", fuelType: "gasolina", kmPerLiterTenths: 115, fuelPriceCents: 619 };

describe("parsePromoterTransport", () => {
  it("conhece os quatro meios de transporte e os combustíveis da ficha", () => {
    expect([...TRANSPORT_MODES]).toEqual(["carro", "moto", "a_pe", "transporte_publico", "nao_se_aplica"]);
    expect([...FUEL_TYPES]).toEqual(["gasolina", "etanol", "diesel"]);
    expect([FARE_CENTS_MIN, FARE_CENTS_MAX]).toEqual([1, 10000]);
  });

  it("carro: aceita combustível, consumo e preço do litro", () => {
    expect(parsePromoterTransport(CAR)).toEqual({ ok: true, value: CAR });
  });
  it("moto gasta combustível como o carro", () => {
    const moto = { ...CAR, mode: "moto", kmPerLiterTenths: 300 };
    expect(parsePromoterTransport(moto)).toEqual({ ok: true, value: moto });
  });
  it("carro e moto exigem combustível, consumo e preço, cada um com a sua mensagem", () => {
    const noFuel = parsePromoterTransport({ ...CAR, fuelType: undefined });
    expect(noFuel.ok === false && noFuel.error).toMatch(/combust[ií]vel/i);
    const badFuel = parsePromoterTransport({ ...CAR, fuelType: "querosene" });
    expect(badFuel.ok).toBe(false);
    const noConsumption = parsePromoterTransport({ ...CAR, kmPerLiterTenths: undefined });
    expect(noConsumption.ok === false && noConsumption.error).toMatch(/consumo/i);
    const noPrice = parsePromoterTransport({ ...CAR, fuelPriceCents: undefined });
    expect(noPrice.ok === false && noPrice.error).toMatch(/pre[çc]o/i);
  });
  it("usa a mesma faixa de consumo e preço da Empresa (ficha 01)", () => {
    expect(parsePromoterTransport({ ...CAR, kmPerLiterTenths: 9 }).ok).toBe(false);
    expect(parsePromoterTransport({ ...CAR, kmPerLiterTenths: 401 }).ok).toBe(false);
    expect(parsePromoterTransport({ ...CAR, fuelPriceCents: 0 }).ok).toBe(false);
    expect(parsePromoterTransport({ ...CAR, fuelPriceCents: 5001 }).ok).toBe(false);
    expect(parsePromoterTransport({ ...CAR, kmPerLiterTenths: 11.5 }).ok).toBe(false);
    expect(parsePromoterTransport({ ...CAR, fuelPriceCents: "619" }).ok).toBe(false);
  });
  it("carro não aceita valor de passagem", () => {
    const result = parsePromoterTransport({ ...CAR, fareCents: 550 });
    expect(result.ok === false && result.error).toMatch(/passagem/i);
  });

  it("a pé: só o modo, sem custo nenhum", () => {
    expect(parsePromoterTransport({ mode: "a_pe" })).toEqual({ ok: true, value: { mode: "a_pe" } });
  });
  it("não se aplica: só o modo, sem custo nenhum (ficha 09)", () => {
    expect(parsePromoterTransport({ mode: "nao_se_aplica" })).toEqual({ ok: true, value: { mode: "nao_se_aplica" } });
  });
  it("não se aplica não aceita combustível, consumo, preço nem passagem", () => {
    for (const extra of [{ fuelType: "gasolina" }, { kmPerLiterTenths: 115 }, { fuelPriceCents: 619 }, { fareCents: 550 }]) {
      expect(parsePromoterTransport({ mode: "nao_se_aplica", ...extra }).ok, JSON.stringify(extra)).toBe(false);
    }
  });
  it("a pé não aceita combustível, consumo, preço nem passagem", () => {
    for (const extra of [{ fuelType: "gasolina" }, { kmPerLiterTenths: 115 }, { fuelPriceCents: 619 }, { fareCents: 550 }]) {
      expect(parsePromoterTransport({ mode: "a_pe", ...extra }).ok, JSON.stringify(extra)).toBe(false);
    }
  });

  it("transporte público: exige o valor da passagem, em centavos, de 1 a 10.000", () => {
    expect(parsePromoterTransport({ mode: "transporte_publico", fareCents: 550 })).toEqual({ ok: true, value: { mode: "transporte_publico", fareCents: 550 } });
    expect(parsePromoterTransport({ mode: "transporte_publico", fareCents: FARE_CENTS_MIN }).ok).toBe(true);
    expect(parsePromoterTransport({ mode: "transporte_publico", fareCents: FARE_CENTS_MAX }).ok).toBe(true);
    for (const fareCents of [undefined, 0, 10001, 5.5, "550", null, Number.NaN]) {
      const result = parsePromoterTransport({ mode: "transporte_publico", fareCents });
      expect(result.ok, String(fareCents)).toBe(false);
      expect(result.ok === false && result.error).toMatch(/passagem/i);
    }
  });
  it("transporte público não aceita combustível, consumo nem preço do litro", () => {
    for (const extra of [{ fuelType: "gasolina" }, { kmPerLiterTenths: 115 }, { fuelPriceCents: 619 }]) {
      expect(parsePromoterTransport({ mode: "transporte_publico", fareCents: 550, ...extra }).ok, JSON.stringify(extra)).toBe(false);
    }
  });

  it("meio de transporte desconhecido ou ausente é recusado com mensagem em português", () => {
    for (const mode of [undefined, "", "bicicleta", 1, null]) {
      const result = parsePromoterTransport({ mode });
      expect(result.ok, String(mode)).toBe(false);
      expect(result.ok === false && result.error).toMatch(/como o Promotor se desloca/i);
    }
  });
  it("corpo que não é objeto é recusado", () => {
    for (const body of [null, undefined, "carro", 5, []]) expect(parsePromoterTransport(body).ok).toBe(false);
  });
  it("campos desconhecidos são ignorados e nunca entram no valor", () => {
    const result = parsePromoterTransport({ ...CAR, salary: 5000, companyId: "outra", userId: "x" });
    expect(result).toEqual({ ok: true, value: CAR });
  });
});

describe("transportLabel", () => {
  it("diz o meio de transporte em português", () => {
    expect(transportLabel("carro")).toBe("Carro");
    expect(transportLabel("moto")).toBe("Moto");
    expect(transportLabel("a_pe")).toBe("A pé");
    expect(transportLabel("transporte_publico")).toBe("Transporte público");
    expect(transportLabel("nao_se_aplica")).toBe("Não se aplica");
  });
});
