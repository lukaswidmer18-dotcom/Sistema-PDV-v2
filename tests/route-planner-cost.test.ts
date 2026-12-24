import { describe, expect, it } from "vitest";
import { fuelCost } from "../src/route-planner-analysis";
import { fareCost, routeCost, totalCosts, withoutCostNotice, type RouteCost } from "../src/route-planner-cost";

/** Custo da Rota por Promotor (ticket 32, decisão 15; spec agentes-planejador-de-rotas, ficha 08). Combustível ou passagem; a pé e sem cadastro nunca viram zero. */
const COMPANY = { fuelPriceCents: 600, kmPerLiterTenths: 100 };
const CAR = { mode: "carro", fuelType: "gasolina", kmPerLiterTenths: 115, fuelPriceCents: 619 } as const;
const MOTO = { mode: "moto", fuelType: "gasolina", kmPerLiterTenths: 300, fuelPriceCents: 619 } as const;
const BUS = { mode: "transporte_publico", fareCents: 550 } as const;

describe("fareCost", () => {
  it("uma passagem por perna: 3 PDVs são 2 passagens", () => {
    expect(fareCost(2, 550)).toBe(1100);
    expect(fareCost(0, 550)).toBe(0);
    expect(fareCost(5, 475)).toBe(2375);
  });
});

describe("routeCost", () => {
  it("carro: combustível pelos valores do Promotor, não pelos da Empresa", () => {
    const cost = routeCost({ totalMeters: 50_000, stopCount: 5, transport: CAR, companyDefault: COMPANY });
    expect(cost).toMatchObject({ kind: "fuel", basis: "promotor", mode: "carro", meters: 50_000 });
    expect(cost?.kind === "fuel" && cost.fuel).toEqual(fuelCost(50_000, { fuelPriceCents: 619, kmPerLiterTenths: 115 }));
  });
  it("moto gasta combustível, com o consumo próprio", () => {
    const cost = routeCost({ totalMeters: 30_000, stopCount: 4, transport: MOTO, companyDefault: null });
    expect(cost).toMatchObject({ kind: "fuel", basis: "promotor", mode: "moto" });
    expect(cost?.kind === "fuel" && cost.fuel).toEqual(fuelCost(30_000, { fuelPriceCents: 619, kmPerLiterTenths: 300 }));
  });
  it("transporte público: passagem vezes o número de pernas, sem combustível", () => {
    const cost = routeCost({ totalMeters: 12_000, stopCount: 4, transport: BUS, companyDefault: COMPANY });
    expect(cost).toEqual({ kind: "fare", fareCents: 550, legs: 3, costCents: 1650 });
  });
  it("a pé: sem custo, com o motivo dito (nunca zero)", () => {
    const cost = routeCost({ totalMeters: 12_000, stopCount: 4, transport: { mode: "a_pe" }, companyDefault: COMPANY });
    expect(cost).toEqual({ kind: "none", reason: "a_pe", notice: "a pé: sem custo de deslocamento" });
  });
  it("não se aplica: sem custo e sem padrão da Empresa, com ou sem distância (nunca zero)", () => {
    const expected = { kind: "none", reason: "nao_se_aplica", notice: "transporte não se aplica a este Promotor: sem custo de deslocamento" };
    expect(routeCost({ totalMeters: 12_000, stopCount: 4, transport: { mode: "nao_se_aplica" }, companyDefault: COMPANY })).toEqual(expected);
    expect(routeCost({ totalMeters: null, stopCount: 4, transport: { mode: "nao_se_aplica" }, companyDefault: COMPANY })).toEqual(expected);
  });
  it("sem transporte cadastrado usa o padrão da Empresa, dizendo que é o padrão", () => {
    const cost = routeCost({ totalMeters: 20_000, stopCount: 3, transport: null, companyDefault: COMPANY });
    expect(cost).toMatchObject({ kind: "fuel", basis: "empresa", mode: null });
    expect(cost?.kind === "fuel" && cost.fuel).toEqual(fuelCost(20_000, COMPANY));
  });
  it("sem transporte e sem padrão da Empresa: não calcula e diz o que falta", () => {
    const cost = routeCost({ totalMeters: 20_000, stopCount: 3, transport: null, companyDefault: null });
    expect(cost).toMatchObject({ kind: "none", reason: "nao_cadastrado" });
    expect(cost?.kind === "none" && cost.notice).toMatch(/transporte do Promotor não cadastrado/);
  });
  it("sem distância calculável (totalMeters nulo) não há custo a mostrar", () => {
    expect(routeCost({ totalMeters: null, stopCount: 0, transport: CAR, companyDefault: COMPANY })).toBeNull();
    expect(routeCost({ totalMeters: null, stopCount: 0, transport: null, companyDefault: null })).toBeNull();
  });
  it("transporte público não depende de coordenada: com paradas e sem distância calculável, a passagem sai pelas paradas", () => {
    expect(routeCost({ totalMeters: null, stopCount: 4, transport: BUS, companyDefault: null })).toEqual({ kind: "fare", fareCents: 550, legs: 3, costCents: 1650 });
    expect(routeCost({ totalMeters: null, stopCount: 2, transport: BUS, companyDefault: COMPANY })).toMatchObject({ kind: "fare", legs: 1, costCents: 550 });
  });
  it("Rota sem nenhuma parada não tem passagem para cobrar", () => {
    expect(routeCost({ totalMeters: null, stopCount: 0, transport: BUS, companyDefault: null })).toBeNull();
  });
  it("Rota de uma parada só: custo zero de verdade (0 km, 0 pernas), não ausência", () => {
    const fuel = routeCost({ totalMeters: 0, stopCount: 1, transport: CAR, companyDefault: null });
    expect(fuel?.kind === "fuel" && fuel.fuel).toEqual({ millilitres: 0, costCents: 0 });
    const fare = routeCost({ totalMeters: 0, stopCount: 1, transport: BUS, companyDefault: null });
    expect(fare).toMatchObject({ kind: "fare", costCents: 0, legs: 0 });
  });
});

describe("totalCosts", () => {
  const fuelRoute = (promoterId: string, meters: number, transport: typeof CAR | typeof MOTO | null, stopCount = 3) => {
    const cost = routeCost({ totalMeters: meters, stopCount, transport, companyDefault: COMPANY }) as RouteCost;
    return { promoterId, cost };
  };

  it("sem Rota, nada a somar", () => {
    expect(totalCosts([])).toEqual({ fuel: null, fare: null, withoutCost: { onFoot: 0, notRegistered: 0, notApplicable: 0 } });
  });
  it("mesmos parâmetros: soma os metros e arredonda uma vez, como antes da ficha 08", () => {
    const routes = [fuelRoute("a", 10_333, null), fuelRoute("b", 20_777, null), fuelRoute("c", 3_001, null)];
    const total = totalCosts(routes);
    expect(total.fuel).toEqual(fuelCost(10_333 + 20_777 + 3_001, COMPANY));
  });
  it("parâmetros diferentes: soma o combustível de cada grupo", () => {
    const total = totalCosts([fuelRoute("a", 50_000, CAR), fuelRoute("b", 30_000, MOTO), fuelRoute("c", 20_000, CAR)]);
    const car = fuelCost(70_000, { fuelPriceCents: 619, kmPerLiterTenths: 115 });
    const moto = fuelCost(30_000, { fuelPriceCents: 619, kmPerLiterTenths: 300 });
    expect(total.fuel).toEqual({ millilitres: car.millilitres + moto.millilitres, costCents: car.costCents + moto.costCents });
  });
  it("passagem: soma custo, pernas e Rotas, separado do combustível", () => {
    const bus = (promoterId: string, legs: number) => ({ promoterId, cost: routeCost({ totalMeters: 9_000, stopCount: legs + 1, transport: BUS, companyDefault: null }) as RouteCost });
    const total = totalCosts([bus("a", 3), bus("a", 2), bus("b", 4), fuelRoute("c", 10_000, CAR)]);
    expect(total.fare).toEqual({ costCents: 550 * 9, legs: 9, routes: 3 });
    expect(total.fuel).toEqual(fuelCost(10_000, { fuelPriceCents: 619, kmPerLiterTenths: 115 }));
  });
  it("conta Promotores (não Rotas) sem custo, por motivo", () => {
    const onFoot = (promoterId: string) => ({ promoterId, cost: routeCost({ totalMeters: 5_000, stopCount: 2, transport: { mode: "a_pe" }, companyDefault: null }) as RouteCost });
    const missing = (promoterId: string) => ({ promoterId, cost: routeCost({ totalMeters: 5_000, stopCount: 2, transport: null, companyDefault: null }) as RouteCost });
    const notApplicable = (promoterId: string) => ({ promoterId, cost: routeCost({ totalMeters: 5_000, stopCount: 2, transport: { mode: "nao_se_aplica" }, companyDefault: COMPANY }) as RouteCost });
    const total = totalCosts([onFoot("a"), onFoot("a"), onFoot("b"), missing("c"), missing("c"), notApplicable("d"), notApplicable("d"), notApplicable("e")]);
    expect(total.withoutCost).toEqual({ onFoot: 2, notRegistered: 1, notApplicable: 2 });
    expect(total.fuel).toBeNull();
    expect(total.fare).toBeNull();
  });
  it("Rota sem distância calculável (custo nulo) não entra em nenhuma conta", () => {
    expect(totalCosts([{ promoterId: "a", cost: null }])).toEqual({ fuel: null, fare: null, withoutCost: { onFoot: 0, notRegistered: 0, notApplicable: 0 } });
  });
  it("não guarda nem devolve nada por Promotor: só totais (sem ranking, ADR 0007)", () => {
    const total = totalCosts([fuelRoute("a", 50_000, CAR), fuelRoute("b", 30_000, MOTO)]);
    expect(Object.keys(total).sort()).toEqual(["fare", "fuel", "withoutCost"]);
    expect(JSON.stringify(total)).not.toMatch(/promoterId|"a"|"b"/);
  });
});

describe("withoutCostNotice", () => {
  it("sem Promotor sem custo, não há aviso", () => {
    expect(withoutCostNotice({ onFoot: 0, notRegistered: 0, notApplicable: 0 })).toBeNull();
  });
  it("diz quantos Promotores não têm transporte cadastrado, no singular e no plural", () => {
    expect(withoutCostNotice({ onFoot: 0, notRegistered: 1, notApplicable: 0 })).toBe("1 Promotor sem transporte cadastrado: custo não calculado");
    expect(withoutCostNotice({ onFoot: 0, notRegistered: 3, notApplicable: 0 })).toBe("3 Promotores sem transporte cadastrado: custo não calculado");
  });
  it("diz quantos andam a pé, no singular e no plural", () => {
    expect(withoutCostNotice({ onFoot: 1, notRegistered: 0, notApplicable: 0 })).toBe("1 Promotor anda a pé: sem custo de deslocamento");
    expect(withoutCostNotice({ onFoot: 2, notRegistered: 0, notApplicable: 0 })).toBe("2 Promotores andam a pé: sem custo de deslocamento");
  });
  it("junta os dois motivos, o cadastro faltando primeiro", () => {
    expect(withoutCostNotice({ onFoot: 2, notRegistered: 1, notApplicable: 0 })).toBe("1 Promotor sem transporte cadastrado: custo não calculado; 2 Promotores andam a pé: sem custo de deslocamento");
  });
  it("diz quantos têm transporte \"não se aplica\", sem tratar como pendência", () => {
    expect(withoutCostNotice({ onFoot: 0, notRegistered: 0, notApplicable: 1 })).toBe("1 Promotor com transporte não se aplica: sem custo de deslocamento");
    expect(withoutCostNotice({ onFoot: 0, notRegistered: 0, notApplicable: 3 })).toBe("3 Promotores com transporte não se aplica: sem custo de deslocamento");
    expect(withoutCostNotice({ onFoot: 1, notRegistered: 1, notApplicable: 2 })).toBe(
      "1 Promotor sem transporte cadastrado: custo não calculado; 1 Promotor anda a pé: sem custo de deslocamento; 2 Promotores com transporte não se aplica: sem custo de deslocamento");
  });
});
