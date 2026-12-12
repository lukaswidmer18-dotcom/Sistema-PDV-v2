import { describe, expect, it } from "vitest";
import {
  DEFAULT_FREQUENCY, evaluatePdvFrequency, normalizePdvClass, parseFrequencySettings, parsePdvClass, sortByOverdue,
} from "../src/visit-frequency";

const base = { pdvClass: "A" as const, settings: DEFAULT_FREQUENCY, lastCompletedDate: null, createdDate: "2026-01-01", activatedDate: null, today: "2026-12-12" };

describe("Classe do PDV", () => {
  it("normaliza: ausente ou inválida vale C", () => {
    expect(normalizePdvClass("A")).toBe("A");
    expect(normalizePdvClass("b")).toBe("B");
    expect(normalizePdvClass(null)).toBe("C");
    expect(normalizePdvClass("Z")).toBe("C");
    expect(normalizePdvClass(7)).toBe("C");
  });
  it("valida a entrada do Admin", () => {
    expect(parsePdvClass("b")).toEqual({ ok: true, value: "B" });
    expect(parsePdvClass(" A ")).toEqual({ ok: true, value: "A" });
    expect(parsePdvClass("D").ok).toBe(false);
    expect(parsePdvClass(undefined).ok).toBe(false);
    expect(parsePdvClass(1).ok).toBe(false);
  });
});

describe("tabela de Frequência", () => {
  it("o padrão é A 7, B 14, C 30", () => expect(DEFAULT_FREQUENCY).toEqual({ A: 7, B: 14, C: 30 }));
  it("aceita inteiros de 1 a 365", () => {
    expect(parseFrequencySettings({ A: 5, B: 10, C: 45 })).toEqual({ ok: true, value: { A: 5, B: 10, C: 45 } });
    expect(parseFrequencySettings({ A: 1, B: 365, C: 365 }).ok).toBe(true);
  });
  it("recusa vazio, zero, negativo, fracionário, texto e acima de 365", () => {
    for (const bad of [{ A: 0, B: 14, C: 30 }, { A: -1, B: 14, C: 30 }, { A: 7.5, B: 14, C: 30 }, { A: "7", B: 14, C: 30 }, { A: 7, B: 14, C: 366 }, { A: 7, B: 14 }, null, [], "x"]) {
      expect(parseFrequencySettings(bad).ok).toBe(false);
    }
  });
});

describe("evaluatePdvFrequency", () => {
  it("dentro do intervalo: em dia", () => {
    const result = evaluatePdvFrequency({ ...base, lastCompletedDate: "2026-12-08" });
    expect(result).toMatchObject({ daysSince: 4, limit: 7, overdueDays: 0, status: "ok", neverVisited: false, dueDate: "2026-12-15", anchorDate: "2026-12-08" });
  });
  it("no dia exato do limite: vence hoje, ainda não é atraso", () => {
    expect(evaluatePdvFrequency({ ...base, lastCompletedDate: "2026-12-05" })).toMatchObject({ daysSince: 7, overdueDays: 0, status: "due", dueDate: "2026-12-12" });
  });
  it("passou do limite: em atraso pelos dias acima do intervalo", () => {
    expect(evaluatePdvFrequency({ ...base, lastCompletedDate: "2026-12-01" })).toMatchObject({ daysSince: 11, overdueDays: 4, status: "overdue" });
  });
  it("usa o intervalo da Classe e a configuração da Empresa", () => {
    const custom = { A: 3, B: 20, C: 60 };
    expect(evaluatePdvFrequency({ ...base, pdvClass: "B", settings: custom, lastCompletedDate: "2026-11-25" })).toMatchObject({ limit: 20, daysSince: 17, status: "ok" });
    expect(evaluatePdvFrequency({ ...base, pdvClass: "A", settings: custom, lastCompletedDate: "2026-12-08" })).toMatchObject({ limit: 3, overdueDays: 1, status: "overdue" });
  });
  it("PDV nunca visitado conta desde o cadastro", () => {
    const result = evaluatePdvFrequency({ ...base, pdvClass: "C", createdDate: "2026-10-01" });
    expect(result).toMatchObject({ neverVisited: true, anchorDate: "2026-10-01", daysSince: 72, limit: 30, overdueDays: 42, status: "overdue", lastCompletedDate: null });
  });
  it("PDV novo, nunca visitado, ainda está em dia", () => {
    expect(evaluatePdvFrequency({ ...base, createdDate: "2026-12-10" })).toMatchObject({ neverVisited: true, daysSince: 2, status: "ok" });
  });
  it("reativação reinicia a contagem quando é mais nova que a última Visita completa", () => {
    expect(evaluatePdvFrequency({ ...base, lastCompletedDate: "2026-09-01", activatedDate: "2026-12-10" })).toMatchObject({ anchorDate: "2026-12-10", daysSince: 2, status: "ok", neverVisited: false });
    expect(evaluatePdvFrequency({ ...base, lastCompletedDate: "2026-12-11", activatedDate: "2026-12-01" })).toMatchObject({ anchorDate: "2026-12-11", daysSince: 1 });
  });
  it("reativação também reinicia a contagem de PDV nunca visitado", () => {
    expect(evaluatePdvFrequency({ ...base, createdDate: "2026-01-01", activatedDate: "2026-12-11" })).toMatchObject({ anchorDate: "2026-12-11", daysSince: 1, status: "ok", neverVisited: true });
  });
  it("data futura (relógio adiantado) não gera dias negativos", () => {
    expect(evaluatePdvFrequency({ ...base, lastCompletedDate: "2026-12-14" })).toMatchObject({ daysSince: 0, overdueDays: 0, status: "ok" });
  });
  it("atravessa virada de mês e ano e dia bissexto", () => {
    expect(evaluatePdvFrequency({ ...base, today: "2027-01-03", lastCompletedDate: "2026-12-28" })).toMatchObject({ daysSince: 6, dueDate: "2027-01-04" });
    expect(evaluatePdvFrequency({ ...base, today: "2028-03-01", lastCompletedDate: "2028-02-27" })).toMatchObject({ daysSince: 3 });
  });
  it("Classe inválida vale C", () => {
    expect(evaluatePdvFrequency({ ...base, pdvClass: "X" as never, lastCompletedDate: "2026-12-01" })).toMatchObject({ limit: 30, pdvClass: "C" });
  });
  it("data malformada nas entradas falha com erro claro", () => {
    expect(() => evaluatePdvFrequency({ ...base, today: "12/12/2026" })).toThrow(/data/i);
  });
});

describe("sortByOverdue", () => {
  it("ordena do mais atrasado ao menos atrasado, sem mutar a entrada", () => {
    const rows = [
      { name: "B", overdueDays: 2, daysSince: 9 }, { name: "A", overdueDays: 10, daysSince: 17 }, { name: "C", overdueDays: 2, daysSince: 16 }, { name: "D", overdueDays: 0, daysSince: 3 },
    ];
    const sorted = sortByOverdue(rows);
    expect(sorted.map((row) => row.name)).toEqual(["A", "C", "B", "D"]);
    expect(rows.map((row) => row.name)).toEqual(["B", "A", "C", "D"]);
  });
});
