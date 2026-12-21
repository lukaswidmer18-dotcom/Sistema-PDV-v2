import { describe, expect, it } from "vitest";
import { APP_VERSION, DEFAULT_MIN_APP_VERSION, isBelowMinimum, minAppVersionOf } from "../src/app-version";

describe("minAppVersionOf: a versão mínima que o servidor exige", () => {
  it("sem configuração vale o padrão", () => {
    expect(minAppVersionOf({})).toBe(DEFAULT_MIN_APP_VERSION);
    expect(minAppVersionOf(undefined)).toBe(DEFAULT_MIN_APP_VERSION);
  });

  it("lê um inteiro positivo, em texto ou número", () => {
    expect(minAppVersionOf({ MIN_APP_VERSION: "7" })).toBe(7);
    expect(minAppVersionOf({ MIN_APP_VERSION: 3 })).toBe(3);
  });

  it("valor ilegível, zero ou negativo cai no padrão: configuração errada nunca bloqueia todo mundo", () => {
    for (const value of ["abc", "", "0", "-2", "1.5", Number.NaN, null, {}]) expect(minAppVersionOf({ MIN_APP_VERSION: value })).toBe(DEFAULT_MIN_APP_VERSION);
  });
});

describe("isBelowMinimum: o app que mandou a versão está abaixo da mínima?", () => {
  it("abaixo, na mínima e acima", () => {
    expect(isBelowMinimum("1", 2)).toBe(true);
    expect(isBelowMinimum("2", 2)).toBe(false);
    expect(isBelowMinimum("3", 2)).toBe(false);
  });

  it("sem versão ou ilegível não bloqueia: só se barra quem declara uma versão velha", () => {
    expect(isBelowMinimum(null, 5)).toBe(false);
    expect(isBelowMinimum(undefined, 5)).toBe(false);
    expect(isBelowMinimum("", 5)).toBe(false);
    expect(isBelowMinimum("abc", 5)).toBe(false);
    expect(isBelowMinimum("1.5", 5)).toBe(false);
  });

  it("a versão deste app nunca está abaixo da mínima padrão", () => {
    expect(isBelowMinimum(String(APP_VERSION), DEFAULT_MIN_APP_VERSION)).toBe(false);
  });
});
