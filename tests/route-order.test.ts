import { describe, expect, it } from "vitest";
import { classifyStart, justificationLengthOk, justificationRequiredMessage, START_REVIEW_REASONS, type RouteStopForOrder } from "../src/route-order";

const stop = (pdvId: string, completed = false): RouteStopForOrder => ({ routeStopId: `s-${pdvId}`, pdvId, pdvName: `Loja ${pdvId}`, completed });

describe("ordem da Rota (regra pura)", () => {
  const route = [stop("p1"), stop("p2"), stop("p3")];

  it("o primeiro PDV ainda sem Visita completa é o esperado", () => {
    expect(classifyStart("p1", route)).toEqual({ kind: "in_order", routeStopId: "s-p1" });
    expect(classifyStart("p1", [stop("p1", true), stop("p2"), stop("p3")])).toEqual({ kind: "out_of_order", routeStopId: "s-p1", expectedPdvName: "Loja p2" });
    expect(classifyStart("p2", [stop("p1", true), stop("p2"), stop("p3")])).toEqual({ kind: "in_order", routeStopId: "s-p2" });
  });

  it("outro PDV da Rota é fora de ordem e aponta o PDV esperado", () => {
    expect(classifyStart("p3", route)).toEqual({ kind: "out_of_order", routeStopId: "s-p3", expectedPdvName: "Loja p1" });
  });

  it("PDV que não está na Rota é fora da Rota, com ou sem PDV esperado", () => {
    expect(classifyStart("p9", route)).toEqual({ kind: "off_route", routeStopId: null, expectedPdvName: "Loja p1" });
    expect(classifyStart("p9", [])).toEqual({ kind: "off_route", routeStopId: null, expectedPdvName: null });
    expect(classifyStart("p9", [stop("p1", true)])).toEqual({ kind: "off_route", routeStopId: null, expectedPdvName: null });
  });

  it("com todas as paradas completas não há PDV esperado e nenhum PDV da Rota pede justificativa", () => {
    expect(classifyStart("p1", [stop("p1", true), stop("p2", true)])).toEqual({ kind: "in_order", routeStopId: "s-p1" });
  });

  it("a lista chega já na ordem do Admin: a ordem do array é a ordem da Rota", () => {
    expect(classifyStart("p3", [stop("p3"), stop("p1"), stop("p2")]).kind).toBe("in_order");
    expect(classifyStart("p1", [stop("p3"), stop("p1"), stop("p2")]).kind).toBe("out_of_order");
  });

  it("cada saída tem o seu motivo de revisão", () => {
    expect(START_REVIEW_REASONS.out_of_order).toBe("out_of_order");
    expect(START_REVIEW_REASONS.off_route).toBe("route_deviation");
  });

  it("a mensagem de recusa cita a justificativa e o PDV esperado só quando é fora de ordem", () => {
    const outOfOrder = justificationRequiredMessage(classifyStart("p3", route));
    expect(outOfOrder).toContain("A sequência esperada começa em Loja p1");
    expect(outOfOrder.toLocaleLowerCase("pt-BR")).toContain("justificativa");
    const offRoute = justificationRequiredMessage(classifyStart("p9", route));
    expect(offRoute).toBe("Visita fora da rota exige justificativa de 10 a 500 caracteres.");
    expect(offRoute).not.toContain("sequência");
  });

  it("a justificativa tem de 10 a 500 caracteres", () => {
    expect(justificationLengthOk("123456789")).toBe(false);
    expect(justificationLengthOk("1234567890")).toBe(true);
    expect(justificationLengthOk("a".repeat(500))).toBe(true);
    expect(justificationLengthOk("a".repeat(501))).toBe(false);
  });
});
