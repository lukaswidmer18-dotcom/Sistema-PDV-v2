import { describe, expect, it } from "vitest";
import { CLOCK_DIVERGENCE_MS, closingInstants, FUTURE_TOLERANCE_MS, LATE_DELIVERY_MS, arrivalInstant, dbInstants, marksColumn, resolveFactInstant } from "../src/fact-time";

const received = new Date("2026-12-21T20:00:00.000Z");
const iso = (offsetMs: number) => new Date(received.getTime() + offsetMs).toISOString();

describe("resolveFactInstant", () => {
  it("usa o instante corrigido e guarda o bruto e o de recebimento", () => {
    const fact = resolveFactInstant({ rawAt: iso(-3_600_000), correctedAt: iso(-3_599_000) }, received);
    expect(fact.at.toISOString()).toBe(iso(-3_599_000));
    expect(fact.rawAt.toISOString()).toBe(iso(-3_600_000));
    expect(fact.receivedAt).toEqual(received);
    expect(fact.marks).toEqual([]);
    expect(fact.fromQueue).toBe(true);
  });

  it("sem correção (aparelho nunca falou com o servidor) o fato é o instante bruto", () => {
    expect(resolveFactInstant({ rawAt: iso(-60_000), correctedAt: null }, received).at.toISOString()).toBe(iso(-60_000));
    expect(resolveFactInstant({ rawAt: iso(-60_000) }, received).at.toISOString()).toBe(iso(-60_000));
  });

  it("instante no futuro é marcado, mas só além da folga do relógio", () => {
    expect(resolveFactInstant({ rawAt: iso(FUTURE_TOLERANCE_MS) }, received).marks).toEqual([]);
    expect(resolveFactInstant({ rawAt: iso(FUTURE_TOLERANCE_MS + 1) }, received).marks).toEqual(["future"]);
  });

  it("instante no futuro é contido no recebimento; o bruto fica como veio", () => {
    const resolved = resolveFactInstant({ rawAt: iso(24 * 3_600_000) }, received);
    expect(resolved.at).toEqual(received);
    expect(resolved.rawAt.getTime()).toBe(received.getTime() + 24 * 3_600_000);
    expect(resolveFactInstant({ rawAt: iso(FUTURE_TOLERANCE_MS) }, received).at.getTime()).toBe(received.getTime() + FUTURE_TOLERANCE_MS);
  });

  it("relógio muito divergente (corrigido longe do bruto) é marcado, nos dois sentidos", () => {
    expect(resolveFactInstant({ rawAt: iso(-3_600_000), correctedAt: iso(-3_600_000 + CLOCK_DIVERGENCE_MS) }, received).marks).toEqual([]);
    expect(resolveFactInstant({ rawAt: iso(-3_600_000), correctedAt: iso(-3_600_000 + CLOCK_DIVERGENCE_MS + 1) }, received).marks).toEqual(["divergent"]);
    expect(resolveFactInstant({ rawAt: iso(-3_600_000), correctedAt: iso(-3_600_000 - CLOCK_DIVERGENCE_MS - 1) }, received).marks).toEqual(["divergent"]);
  });

  it("envio com muito atraso é marcado só passado o limite", () => {
    expect(resolveFactInstant({ rawAt: iso(-LATE_DELIVERY_MS) }, received).marks).toEqual([]);
    expect(resolveFactInstant({ rawAt: iso(-LATE_DELIVERY_MS - 1) }, received).marks).toEqual(["late"]);
  });

  it("junta as marcas que valem, sem repetir", () => {
    const fact = resolveFactInstant({ rawAt: iso(-LATE_DELIVERY_MS - 3_600_000), correctedAt: iso(-LATE_DELIVERY_MS - 3_600_000 + 2 * CLOCK_DIVERGENCE_MS) }, received);
    expect(fact.marks).toEqual(["divergent", "late"]);
  });
});

describe("arrivalInstant e colunas", () => {
  it("pedido que não veio da fila: o fato é a chegada, sem marca", () => {
    const fact = arrivalInstant(received);
    expect(fact).toEqual({ at: received, rawAt: received, receivedAt: received, marks: [], fromQueue: false });
  });

  it("formata os instantes no formato do banco (UTC, sem fuso)", () => {
    const fact = resolveFactInstant({ rawAt: "2026-12-20T13:00:00.900Z", correctedAt: "2026-12-20T13:00:01.100Z" }, received);
    expect(dbInstants(fact)).toEqual({ at: "2026-12-20 13:00:01", rawAt: "2026-12-20 13:00:00", receivedAt: "2026-12-21 20:00:00" });
  });

  it("guarda as marcas em JSON, ou nada quando não há", () => {
    expect(marksColumn(arrivalInstant(received))).toBeNull();
    expect(marksColumn({ ...arrivalInstant(received), marks: ["future", "late"] })).toBe('["future","late"]');
  });
});

describe("closingInstants", () => {
  it("o encerramento nunca fica antes do início, mas guarda o bruto e o recebimento como vieram", () => {
    const fact = resolveFactInstant({ rawAt: "2026-12-20T12:00:00.000Z" }, received);
    expect(closingInstants(fact, "2026-12-20 12:30:00")).toEqual({ at: "2026-12-20 12:30:00", rawAt: "2026-12-20 12:00:00", receivedAt: "2026-12-21 20:00:00", marks: null });
    expect(closingInstants(fact, "2026-12-20 11:00:00").at).toBe("2026-12-20 12:00:00");
  });
});
