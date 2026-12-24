import { describe, expect, it } from "vitest";
import { describeTransport, draftFromTransport, draftToBody, emptyTransportDraft, parseFareText } from "../src/promoter-transport-draft";
import { parseMoneyText } from "../src/route-cost-settings";

/** Formulário de transporte do Promotor (ficha 08): texto brasileiro vira o corpo da API, e o transporte guardado volta como texto. */
describe("parseMoneyText", () => {
  it("lê reais brasileiros dentro da faixa e devolve centavos", () => {
    expect(parseMoneyText("5,50", 1, 10000)).toBe(550);
    expect(parseMoneyText("R$ 100,00", 1, 10000)).toBe(10000);
    expect(parseMoneyText("0,01", 1, 10000)).toBe(1);
  });
  it("recusa fora da faixa e mal formado", () => {
    expect(parseMoneyText("100,01", 1, 10000)).toBeNull();
    expect(parseMoneyText("0", 1, 10000)).toBeNull();
    expect(parseMoneyText("abc", 1, 10000)).toBeNull();
    expect(parseMoneyText("1,234", 1, 10000)).toBeNull();
    expect(parseMoneyText("-5", 1, 10000)).toBeNull();
  });
});

describe("parseFareText", () => {
  it("passagem de R$ 0,01 a R$ 100,00", () => {
    expect(parseFareText("5,50")).toBe(550);
    expect(parseFareText("R$ 4.5")).toBe(450);
    expect(parseFareText("100,01")).toBeNull();
    expect(parseFareText("")).toBeNull();
  });
});

describe("draftToBody", () => {
  it("sem meio de transporte escolhido, o Admin pulou: não há o que gravar", () => {
    expect(draftToBody(emptyTransportDraft)).toEqual({ ok: true, body: null });
  });
  it("carro: converte consumo e preço do litro em décimos e centavos", () => {
    expect(draftToBody({ ...emptyTransportDraft, mode: "carro", fuelType: "etanol", consumption: "11,5", price: "6,19" }))
      .toEqual({ ok: true, body: { mode: "carro", fuelType: "etanol", kmPerLiterTenths: 115, fuelPriceCents: 619 } });
  });
  it("moto converte igual", () => {
    expect(draftToBody({ ...emptyTransportDraft, mode: "moto", consumption: "30", price: "6,19" }))
      .toEqual({ ok: true, body: { mode: "moto", fuelType: "gasolina", kmPerLiterTenths: 300, fuelPriceCents: 619 } });
  });
  it("carro e moto sem consumo ou preço válidos voltam erro em português que diz o campo", () => {
    const noConsumption = draftToBody({ ...emptyTransportDraft, mode: "carro", price: "6,19" });
    expect(noConsumption.ok === false && noConsumption.error).toMatch(/consumo/i);
    const noPrice = draftToBody({ ...emptyTransportDraft, mode: "moto", consumption: "30", price: "0" });
    expect(noPrice.ok === false && noPrice.error).toMatch(/pre[çc]o do litro/i);
  });
  it("não se aplica: só o modo, mesmo que sobre texto dos outros campos", () => {
    expect(draftToBody({ ...emptyTransportDraft, mode: "nao_se_aplica", consumption: "11,5", price: "6,19", fare: "5" })).toEqual({ ok: true, body: { mode: "nao_se_aplica" } });
  });
  it("a pé: só o modo, mesmo que sobre texto dos outros campos", () => {
    expect(draftToBody({ ...emptyTransportDraft, mode: "a_pe", consumption: "11,5", price: "6,19", fare: "5" })).toEqual({ ok: true, body: { mode: "a_pe" } });
  });
  it("transporte público: a passagem em centavos, e erro se faltar ou passar de R$ 100,00", () => {
    expect(draftToBody({ ...emptyTransportDraft, mode: "transporte_publico", fare: "5,50", consumption: "11" })).toEqual({ ok: true, body: { mode: "transporte_publico", fareCents: 550 } });
    const empty = draftToBody({ ...emptyTransportDraft, mode: "transporte_publico" });
    expect(empty.ok === false && empty.error).toMatch(/passagem/i);
    expect(draftToBody({ ...emptyTransportDraft, mode: "transporte_publico", fare: "100,01" }).ok).toBe(false);
  });
});

describe("draftFromTransport", () => {
  it("sem cadastro, o rascunho vem vazio", () => {
    expect(draftFromTransport(null)).toEqual(emptyTransportDraft);
  });
  it("carro volta como texto brasileiro, sem R$ nem unidade (ficam no rótulo)", () => {
    expect(draftFromTransport({ mode: "carro", fuelType: "diesel", kmPerLiterTenths: 115, fuelPriceCents: 619 }))
      .toEqual({ mode: "carro", fuelType: "diesel", consumption: "11,5", price: "6,19", fare: "" });
  });
  it("passagem volta em reais", () => {
    expect(draftFromTransport({ mode: "transporte_publico", fareCents: 550 })).toMatchObject({ mode: "transporte_publico", fare: "5,50" });
  });
  it("não se aplica volta só com o modo", () => {
    expect(draftFromTransport({ mode: "nao_se_aplica" })).toEqual({ ...emptyTransportDraft, mode: "nao_se_aplica" });
  });
  it("a pé volta só com o modo", () => {
    expect(draftFromTransport({ mode: "a_pe" })).toEqual({ ...emptyTransportDraft, mode: "a_pe" });
  });
  it("ida e volta: o rascunho de um transporte gera o mesmo corpo", () => {
    const transport = { mode: "moto", fuelType: "gasolina", kmPerLiterTenths: 300, fuelPriceCents: 649 } as const;
    expect(draftToBody(draftFromTransport(transport))).toEqual({ ok: true, body: transport });
  });
});

describe("describeTransport", () => {
  it("resume em uma linha, com combustível, consumo e preço", () => {
    expect(describeTransport({ mode: "carro", fuelType: "gasolina", kmPerLiterTenths: 115, fuelPriceCents: 619 })).toBe("Carro, gasolina, 11,5 km/l, R$ 6,19 por litro");
    expect(describeTransport({ mode: "moto", fuelType: "etanol", kmPerLiterTenths: 300, fuelPriceCents: 449 })).toBe("Moto, etanol, 30,0 km/l, R$ 4,49 por litro");
  });
  it("a pé e transporte público", () => {
    expect(describeTransport({ mode: "a_pe" })).toBe("A pé, sem custo de deslocamento");
    expect(describeTransport({ mode: "nao_se_aplica" })).toBe("Não se aplica, sem custo de deslocamento");
    expect(describeTransport({ mode: "transporte_publico", fareCents: 550 })).toBe("Transporte público, passagem de R$ 5,50");
  });
});
