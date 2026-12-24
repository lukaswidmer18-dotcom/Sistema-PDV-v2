import { describe, expect, it } from "vitest";
import { haversineMeters } from "../src/gps-points";
import {
  ROUTE_CIRCUITY_FACTOR,
  StraightLineProvider,
  estimateRouteKm,
  fuelCost,
  type AnalysisStop,
  type DistanceProvider,
} from "../src/route-planner-analysis";

/**
 * Módulo puro da análise de Rota (spec agentes-planejador-de-rotas, ficha 02): sem banco e sem rede.
 * Distância vem da interface `DistanceProvider`; a estimativa própria é linha reta vezes o fator de circuidade.
 */
const stop = (pdvId: string, latitude: number | null, longitude: number | null): AnalysisStop => ({ pdvId, name: `Loja ${pdvId}`, latitude, longitude });

const A = stop("a", -23.55, -46.63);
const B = stop("b", -23.56, -46.64);
const C = stop("c", -23.57, -46.65);
const NO_COORD = stop("x", null, null);

const straight = (from: AnalysisStop, to: AnalysisStop) =>
  haversineMeters([from.latitude as number, from.longitude as number], [to.latitude as number, to.longitude as number]);

describe("StraightLineProvider", () => {
  it("usa a linha reta vezes o fator de circuidade 1,3 e se diz estimativa", () => {
    expect(ROUTE_CIRCUITY_FACTOR).toBe(1.3);
    const provider = new StraightLineProvider();
    expect(provider.source).toBe("estimativa");
    expect(provider.distanceMeters([-23.55, -46.63], [-23.56, -46.64])).toBeCloseTo(straight(A, B) * 1.3, 6);
  });
  it("mesmo ponto dá zero", () => {
    expect(new StraightLineProvider().distanceMeters([-23.55, -46.63], [-23.55, -46.63])).toBe(0);
  });
});

describe("estimateRouteKm", () => {
  const provider = new StraightLineProvider();

  it("Rota sem paradas não tem número e diz o motivo", () => {
    const result = estimateRouteKm([], provider);
    expect(result.totalMeters).toBeNull();
    expect(result.reason).toBe("A Rota não tem paradas");
    expect(result.partial).toBe(false);
    expect(result.legs).toEqual([]);
  });

  it("uma parada com coordenada: 0 km, sem pernas", () => {
    const result = estimateRouteKm([A], provider);
    expect(result.totalMeters).toBe(0);
    expect(result.legs).toEqual([]);
    expect(result.partial).toBe(false);
    expect(result.reason).toBeNull();
  });

  it("duas paradas: uma perna na ordem dada", () => {
    const result = estimateRouteKm([A, B], provider);
    expect(result.legs).toHaveLength(1);
    expect(result.legs[0]).toMatchObject({ fromPdvId: "a", toPdvId: "b", fromName: "Loja a", toName: "Loja b" });
    expect(result.legs[0].meters).toBeCloseTo(straight(A, B) * 1.3, 6);
    expect(result.totalMeters).toBeCloseTo(straight(A, B) * 1.3, 6);
    expect(result.partial).toBe(false);
  });

  it("muitas paradas: soma as pernas e respeita a ordem (A,C,B difere de A,B,C)", () => {
    const abc = estimateRouteKm([A, B, C], provider);
    const acb = estimateRouteKm([A, C, B], provider);
    expect(abc.legs).toHaveLength(2);
    expect(abc.totalMeters).toBeCloseTo((straight(A, B) + straight(B, C)) * 1.3, 6);
    expect(acb.totalMeters).toBeCloseTo((straight(A, C) + straight(C, B)) * 1.3, 6);
    expect(acb.totalMeters).not.toBeCloseTo(abc.totalMeters as number, 3);
  });

  it("parada sem coordenada sai do cálculo, volta na lista e o resultado é parcial", () => {
    const result = estimateRouteKm([A, NO_COORD, B], provider);
    expect(result.partial).toBe(true);
    expect(result.missing).toEqual([{ pdvId: "x", name: "Loja x" }]);
    expect(result.legs).toHaveLength(1);
    expect(result.legs[0]).toMatchObject({ fromPdvId: "a", toPdvId: "b" });
    expect(result.totalMeters).toBeCloseTo(straight(A, B) * 1.3, 6);
  });

  it("latitude fora da faixa ou NaN conta como sem coordenada", () => {
    const result = estimateRouteKm([A, stop("y", 120, -46), stop("z", Number.NaN, -46), B], provider);
    expect(result.missing.map((item) => item.pdvId)).toEqual(["y", "z"]);
    expect(result.legs).toHaveLength(1);
  });

  it("todas sem coordenada: sem número e com o motivo", () => {
    const result = estimateRouteKm([NO_COORD, stop("w", null, null)], provider);
    expect(result.totalMeters).toBeNull();
    expect(result.legs).toEqual([]);
    expect(result.partial).toBe(true);
    expect(result.reason).toBe("Nenhuma parada da Rota tem coordenada");
    expect(result.missing).toHaveLength(2);
  });

  it("só uma parada com coordenada entre várias sem: não inventa 0 km", () => {
    const result = estimateRouteKm([A, NO_COORD], provider);
    expect(result.totalMeters).toBeNull();
    expect(result.partial).toBe(true);
    expect(result.reason).toBe("Menos de duas paradas com coordenada");
    expect(result.missing).toHaveLength(1);
  });

  it("usa o provedor injetado e herda o rótulo dele", () => {
    const fake: DistanceProvider = { source: "teste", distanceMeters: () => 1000 };
    const result = estimateRouteKm([A, B, C], fake);
    expect(result.totalMeters).toBe(2000);
    expect(result.source).toBe("teste");
  });

  it("não altera a lista recebida", () => {
    const stops = [A, B, C];
    const copy = [...stops];
    estimateRouteKm(stops, provider);
    expect(stops).toEqual(copy);
  });
});

describe("fuelCost", () => {
  it("10 km a 10 km/l e R$ 6,00 o litro: 1 litro, R$ 6,00", () => {
    expect(fuelCost(10_000, { fuelPriceCents: 600, kmPerLiterTenths: 100 })).toEqual({ millilitres: 1000, costCents: 600 });
  });
  it("arredonda só no fim, em centavos inteiros", () => {
    // 1 km a 11,5 km/l = 86,956... ml; a R$ 6,19 = 53,83 centavos → 54
    expect(fuelCost(1000, { fuelPriceCents: 619, kmPerLiterTenths: 115 })).toEqual({ millilitres: 87, costCents: 54 });
  });
  it("não arredonda os litros antes de multiplicar o preço", () => {
    // 13,7 km a 7,3 km/l = 1876,7 ml (1877 arredondado); a R$ 7,99: exato 1499,4 → 1499 centavos.
    // Se arredondasse os ml antes (1877 ml × 7,99), daria 1499,7 → 1500.
    expect(fuelCost(13_700, { fuelPriceCents: 799, kmPerLiterTenths: 73 })).toEqual({ millilitres: 1877, costCents: 1499 });
  });
  it("zero metro custa zero", () => {
    expect(fuelCost(0, { fuelPriceCents: 619, kmPerLiterTenths: 115 })).toEqual({ millilitres: 0, costCents: 0 });
  });
  it("o resultado é inteiro", () => {
    const result = fuelCost(12_345.678, { fuelPriceCents: 619, kmPerLiterTenths: 115 });
    expect(Number.isInteger(result.costCents)).toBe(true);
    expect(Number.isInteger(result.millilitres)).toBe(true);
  });
});
