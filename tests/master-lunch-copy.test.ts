import { describe, expect, it } from "vitest";
import { lunchToggleActionLabel, lunchToggleDialog, lunchToggleStatusLabel } from "../src/master-lunch-copy";

describe("interruptor do Almoço na Central do Master", () => {
  it("mostra o estado: carregando, desligado e ligado", () => {
    expect(lunchToggleStatusLabel(null)).toBe("—");
    expect(lunchToggleStatusLabel(false)).toBe("Desligado");
    expect(lunchToggleStatusLabel(true)).toBe("Ligado");
  });

  it("o botão oferece a mudança oposta ao estado", () => {
    expect(lunchToggleActionLabel(false)).toBe("Ligar Almoço");
    expect(lunchToggleActionLabel(true)).toBe("Desligar Almoço");
  });

  it("ligar pede confirmação que cita a Empresa, o aval do jurídico e a ausência de localização", () => {
    const copy = lunchToggleDialog("Unidade Centro", true);
    expect(copy.title).toContain("Unidade Centro");
    expect(copy.description).toContain("jurídico");
    expect(copy.description).toContain("sem localização");
    expect(copy.confirmLabel).toBe("Ligar Almoço");
    expect(copy.destructive).toBe(false);
  });

  it("desligar avisa que os horários gravados ficam e que um Almoço aberto fica sem retorno", () => {
    const copy = lunchToggleDialog("Unidade Centro", false);
    expect(copy.title).toContain("Unidade Centro");
    expect(copy.description).toContain("continuam guardados");
    expect(copy.description).toContain("sem retorno");
    expect(copy.confirmLabel).toBe("Desligar Almoço");
    expect(copy.destructive).toBe(true);
  });

  it("os textos não falam de horas trabalhadas nem de ponto", () => {
    for (const turnOn of [true, false]) {
      const copy = lunchToggleDialog("X", turnOn);
      expect(`${copy.title} ${copy.description}`).not.toMatch(/\bponto\b|saldo|horas trabalhadas/i);
    }
  });
});
