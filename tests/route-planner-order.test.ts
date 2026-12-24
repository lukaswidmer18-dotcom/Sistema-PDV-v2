import { describe, expect, it } from "vitest";
import { StraightLineProvider, type AnalysisStop, estimateRouteKm } from "../src/route-planner-analysis";
import {
  MAX_SUGGEST_STOPS, MIN_SAVING_METERS, OUT_OF_WAY_MIN_KM, OUT_OF_WAY_SHARE, outOfWayStops, shorterOrder,
} from "../src/route-planner-order";

/**
 * Fora do caminho e ordem mais curta (spec agentes-planejador-de-rotas, ficha 04). Funções puras, sem banco.
 * Os pontos ficam sobre um meridiano (1° de latitude ≈ 111,2 km em linha reta; a estimativa multiplica por 1,3).
 */
const provider = new StraightLineProvider();
const stop = (id: string, lat: number | null, lon: number | null = -46.6): AnalysisStop => ({ pdvId: id, name: `Loja ${id}`, latitude: lat, longitude: lon });
const onLine = (ids: string[], step: number) => ids.map((id, index) => stop(id, -23 - index * step));
const totalOf = (stops: AnalysisStop[]) => estimateRouteKm(stops, provider).totalMeters ?? 0;
const reorder = (stops: AnalysisStop[], order: string[]) => order.map((id) => stops.find((s) => s.pdvId === id)!);

describe("outOfWayStops", () => {
  it("as constantes da spec", () => {
    expect(OUT_OF_WAY_MIN_KM).toBe(5);
    expect(OUT_OF_WAY_SHARE).toBe(0.3);
  });

  it("Rota em linha reta e bem repartida não marca ninguém", () => {
    expect(outOfWayStops(onLine(["a", "b", "c", "d", "e", "f"], 0.1), provider)).toEqual([]);
  });

  it("um PDV distante, fora da linha, é marcado com o desvio e a fatia da Rota", () => {
    const stops = [stop("a", -23), stop("b", -23.02), stop("x", -23.04, -46.3), stop("c", -23.06), stop("d", -23.08), stop("e", -23.1)];
    const found = outOfWayStops(stops, provider);
    expect(found.map((item) => item.pdvId)).toEqual(["x"]);
    const [x] = found;
    const [a, b, , c] = [stops[0], stops[1], stops[2], stops[3]];
    const d = (p: AnalysisStop, q: AnalysisStop) => estimateRouteKm([p, q], provider).totalMeters ?? 0;
    const expected = d(b, stops[2]) + d(stops[2], c) - d(b, c);
    expect(x.detourMeters).toBeCloseTo(expected, 6);
    expect(x.shareOfRoute).toBeCloseTo(expected / totalOf(stops), 6);
    expect(x.name).toBe("Loja x");
    expect(a.pdvId).toBe("a");
  });

  it("desvio grande no número mas abaixo da fatia mínima da Rota não marca", () => {
    // Rota longa (muitos km) com um desvio de ~6 km: passa dos 5 km, mas é menos de 30% da Rota.
    const stops = [stop("a", -23), stop("b", -23.3), stop("x", -23.6, -46.57), stop("c", -23.9), stop("d", -24.2), stop("e", -24.5)];
    expect(outOfWayStops(stops, provider)).toEqual([]);
  });

  it("desvio alto na fatia mas abaixo de 5 km não marca (Rota curta)", () => {
    const stops = [stop("a", -23), stop("b", -23.004), stop("x", -23.008, -46.595), stop("c", -23.012), stop("d", -23.016)];
    expect(outOfWayStops(stops, provider)).toEqual([]);
  });

  it("a primeira e a última parada medem pela perna única", () => {
    // A está longe de B, que está colado em C e D: o desvio de A é a perna A–B inteira.
    const stops = [stop("a", -23.5), stop("b", -23), stop("c", -23.001), stop("d", -23.002)];
    const found = outOfWayStops(stops, provider);
    expect(found.map((item) => item.pdvId)).toEqual(["a"]);
    expect(found[0].detourMeters).toBeCloseTo(estimateRouteKm([stops[0], stops[1]], provider).totalMeters ?? 0, 6);
  });

  it("com menos de três paradas com coordenada não há o que marcar", () => {
    expect(outOfWayStops([stop("a", -23), stop("b", -25)], provider)).toEqual([]);
    expect(outOfWayStops([stop("a", -23), stop("m", null, null), stop("b", -25)], provider)).toEqual([]);
    expect(outOfWayStops([], provider)).toEqual([]);
  });

  it("parada sem coordenada fica de fora e as vizinhas se ligam", () => {
    const stops = [stop("a", -23), stop("b", -23.02), stop("m", null, null), stop("x", -23.04, -46.3), stop("c", -23.06), stop("d", -23.08), stop("e", -23.1)];
    expect(outOfWayStops(stops, provider).map((item) => item.pdvId)).toEqual(["x"]);
  });

  it("vem do maior desvio para o menor", () => {
    const stops = [stop("a", -23), stop("x", -23.02, -46.42), stop("b", -23.04), stop("y", -23.06, -46.3), stop("c", -23.08), stop("d", -23.1)];
    const found = outOfWayStops(stops, provider);
    // `b` fica entre dois desvios e tamb�m � marcada: o que importa aqui � a ordem, do maior desvio para o menor.
    expect(found.map((item) => item.pdvId)).toEqual(["y", "b", "x"]);
    expect(found.map((item) => item.detourMeters)).toEqual([...found.map((item) => item.detourMeters)].sort((p, q) => q - p));
  });
});

describe("shorterOrder", () => {
  it("constantes: no máximo 40 paradas", () => {
    expect(MAX_SUGGEST_STOPS).toBe(40);
    expect(MIN_SAVING_METERS).toBeGreaterThan(0);
  });

  it("Rota já ótima não sugere troca", () => {
    const stops = onLine(["a", "b", "c", "d", "e"], 0.05);
    const result = shorterOrder(stops, provider);
    expect(result.suggested).toBe(false);
    expect(result.suggestedOrder).toEqual(["a", "b", "c", "d", "e"]);
    expect(result.savedMeters).toBe(0);
    expect(result.reason).toBe("A ordem atual já é a mais curta que o Planejador encontrou");
  });

  it("ordem em zigue-zague vira a ordem em linha, com os km economizados, e a primeira parada não muda", () => {
    const base = onLine(["a", "b", "c", "d", "e"], 0.05);
    const stops = reorder(base, ["a", "d", "b", "e", "c"]);
    const result = shorterOrder(stops, provider);
    expect(result.suggested).toBe(true);
    expect(result.suggestedOrder).toEqual(["a", "b", "c", "d", "e"]);
    expect(result.currentOrder).toEqual(["a", "d", "b", "e", "c"]);
    expect(result.currentMeters).toBeCloseTo(totalOf(stops), 6);
    expect(result.suggestedMeters).toBeCloseTo(totalOf(base), 6);
    expect(result.savedMeters).toBeCloseTo(totalOf(stops) - totalOf(base), 6);
    expect(result.source).toBe("estimativa");
    expect(result.reason).toBeNull();
  });

  it("nunca é pior que a atual, nunca perde nem repete parada e mantém a primeira (50 sorteios)", () => {
    let seed = 7;
    const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    for (let round = 0; round < 50; round += 1) {
      const count = 3 + Math.floor(random() * 12);
      const stops = Array.from({ length: count }, (_, index) => stop(`s${index}`, -23 - random() * 0.5, -46.6 - random() * 0.5));
      const result = shorterOrder(stops, provider);
      expect(result.suggestedOrder[0]).toBe("s0");
      expect([...result.suggestedOrder].sort()).toEqual(stops.map((s) => s.pdvId).sort());
      expect(result.suggestedMeters).toBeLessThanOrEqual(result.currentMeters + 1e-6);
      const real = totalOf(reorder(stops, result.suggestedOrder));
      expect(real).toBeCloseTo(result.suggestedMeters, 6);
      if (!result.suggested) expect(result.suggestedOrder).toEqual(result.currentOrder);
      else expect(result.savedMeters).toBeGreaterThanOrEqual(MIN_SAVING_METERS);
    }
  });

  it("acima de 40 paradas não sugere e diz o motivo", () => {
    const stops = Array.from({ length: 41 }, (_, index) => stop(`s${index}`, -23 - (index % 7) * 0.03, -46.6 - index * 0.01));
    const result = shorterOrder(stops, provider);
    expect(result.suggested).toBe(false);
    expect(result.reason).toBe("A Rota tem mais de 40 paradas: o Planejador só sugere ordem até 40");
    expect(result.suggestedOrder).toEqual(stops.map((s) => s.pdvId));
  });

  it("com exatamente 40 paradas sugere normalmente", () => {
    const base = onLine(Array.from({ length: 40 }, (_, index) => `s${index}`), 0.01);
    const result = shorterOrder([base[0], ...base.slice(1).reverse()], provider);
    expect(result.reason).not.toBe("A Rota tem mais de 40 paradas: o Planejador só sugere ordem até 40");
    expect(result.suggested).toBe(true);
    expect(result.suggestedOrder).toEqual(base.map((s) => s.pdvId));
  });

  it("parada sem coordenada mantém a posição e é avisada; as demais se reordenam", () => {
    const base = onLine(["a", "b", "c", "d", "e"], 0.05);
    const stops = [base[0], stop("m", null, null), base[3], base[1], base[4], base[2]];
    const result = shorterOrder(stops, provider);
    expect(result.suggested).toBe(true);
    expect(result.suggestedOrder).toEqual(["a", "m", "b", "c", "d", "e"]);
    expect(result.missing).toEqual([{ pdvId: "m", name: "Loja m" }]);
    expect(result.partial).toBe(true);
  });

  it("menos de três paradas com coordenada: não há o que reordenar", () => {
    const result = shorterOrder([stop("a", -23), stop("m", null, null), stop("b", -24)], provider);
    expect(result.suggested).toBe(false);
    expect(result.reason).toBe("Menos de três paradas com coordenada: não há o que reordenar");
    expect(result.suggestedOrder).toEqual(["a", "m", "b"]);
  });

  it("Rota vazia: sem sugestão", () => {
    const result = shorterOrder([], provider);
    expect(result.suggested).toBe(false);
    expect(result.suggestedOrder).toEqual([]);
    expect(result.currentMeters).toBeNull();
  });

  it("empate de distância: o resultado é o mesmo toda vez (menor posição atual primeiro)", () => {
    // b e c estão à mesma distância de a (um para cada lado); d fica mais longe. A ordem atual é a, d, c, b.
    const stops = [stop("a", -23, -46.6), stop("d", -23.3, -46.6), stop("c", -23.05, -46.55), stop("b", -23.05, -46.65)];
    const first = shorterOrder(stops, provider);
    const second = shorterOrder(stops, provider);
    expect(second).toEqual(first);
    expect(first.suggestedOrder[0]).toBe("a");
    expect(first.suggestedMeters).toBeLessThanOrEqual(first.currentMeters! + 1e-6);
  });

  it("não altera a lista recebida", () => {
    const stops = reorder(onLine(["a", "b", "c", "d"], 0.05), ["a", "c", "b", "d"]);
    const copy = JSON.parse(JSON.stringify(stops));
    shorterOrder(stops, provider);
    outOfWayStops(stops, provider);
    expect(stops).toEqual(copy);
  });
});
