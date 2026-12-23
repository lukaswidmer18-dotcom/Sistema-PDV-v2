import { describe, expect, it } from "vitest";
import { greetingForHour } from "../src/app-helpers";

describe("saudação por hora", () => {
  it("manhã: de 5h até 11h59", () => {
    expect(greetingForHour(5)).toBe("Bom dia");
    expect(greetingForHour(11)).toBe("Bom dia");
  });

  it("tarde: de 12h até 17h59", () => {
    expect(greetingForHour(12)).toBe("Boa tarde");
    expect(greetingForHour(17)).toBe("Boa tarde");
  });

  it("noite: de 18h até 4h59, madrugada inclusa", () => {
    expect(greetingForHour(18)).toBe("Boa noite");
    expect(greetingForHour(23)).toBe("Boa noite");
    expect(greetingForHour(0)).toBe("Boa noite");
    expect(greetingForHour(4)).toBe("Boa noite");
  });
});
