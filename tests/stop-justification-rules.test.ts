import { describe, expect, it } from "vitest";
import { checkDecisionNote, checkJustificationText, justificationDeadline, justificationWindow, shiftIsoDate } from "../src/stop-justification-rules";

describe("texto da Justificativa", () => {
  it("aceita de 10 a 500 caracteres e apara as pontas", () => {
    expect(checkJustificationText("  loja fechada hoje  ")).toEqual({ ok: true, text: "loja fechada hoje" });
    expect(checkJustificationText("a".repeat(10)).ok).toBe(true);
    expect(checkJustificationText("a".repeat(500)).ok).toBe(true);
  });
  it("recusa curto, longo e o que não é texto", () => {
    expect(checkJustificationText("a".repeat(9)).ok).toBe(false);
    expect(checkJustificationText("         ").ok).toBe(false);
    expect(checkJustificationText("a".repeat(501)).ok).toBe(false);
    expect(checkJustificationText(null).ok).toBe(false);
    expect(checkJustificationText(10).ok).toBe(false);
  });
});

describe("nota da decisão", () => {
  it("é opcional: ausente ou vazia vira null", () => {
    expect(checkDecisionNote(undefined)).toEqual({ ok: true, note: null });
    expect(checkDecisionNote("   ")).toEqual({ ok: true, note: null });
    expect(checkDecisionNote(" ok ")).toEqual({ ok: true, note: "ok" });
  });
  it("recusa o que não é texto e o que passa de 500", () => {
    expect(checkDecisionNote(3).ok).toBe(false);
    expect(checkDecisionNote("n".repeat(501)).ok).toBe(false);
  });
});

describe("prazo da Justificativa (2 dias depois da data da Rota)", () => {
  const today = "2026-12-23";
  it("hoje, ontem e anteontem estão abertos", () => {
    for (const day of ["2026-12-23", "2026-12-22", "2026-12-21"]) expect(justificationWindow(today, day)).toBe("open");
  });
  it("3 dias atrás já passou do prazo e o futuro nunca vale", () => {
    expect(justificationWindow(today, "2026-12-20")).toBe("expired");
    expect(justificationWindow(today, "2026-12-24")).toBe("future");
  });
  it("calcula o último dia e atravessa virada de mês e de ano", () => {
    expect(justificationDeadline("2026-12-21")).toBe("2026-12-23");
    expect(justificationDeadline("2026-12-30")).toBe("2027-01-01");
    expect(shiftIsoDate("2026-03-01", -1)).toBe("2026-02-28");
  });
});
