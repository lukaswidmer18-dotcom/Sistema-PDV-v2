import { describe, expect, it } from "vitest";
import { IMPORT_LIMITS, checkGridShape, extractRows, mapHeaders, neutralizeFormula, parseCalendarDate, parseDecimal, parseSituation, textKey, toCsv } from "../src/import-domain";

describe("cabeçalhos", () => {
  it("ignora caixa, acento e ordem, e aceita apelidos", () => {
    const mapping = mapHeaders("pdvs", ["NOME", " clifor ", "Município", "ESTADO", "Região"]);
    expect(mapping.index).toEqual({ nome: 0, clifor: 1, municipio: 2, uf: 3, regiao: 4 });
    expect(mapping.missing).toEqual([]);
  });

  it("lista coluna obrigatória que falta, coluna repetida e coluna desconhecida", () => {
    const mapping = mapHeaders("pdvs", ["Nome", "Nome", "Observação"]);
    expect(mapping.missing).toEqual(["Clifor"]);
    expect(mapping.duplicated).toEqual(["Nome"]);
    expect(mapping.unknown).toEqual(["Observação"]);
  });

  it("textKey compara sem caixa, acento nem espaço extra", () => {
    expect(textKey("  Região   SUL ")).toBe(textKey("regiao sul"));
  });
});

describe("números", () => {
  it.each([["12,90", 12.9], ["12.90", 12.9], ["1.234,56", 1234.56], ["1,234.56", 1234.56], ["1.234", 1.234], ["-24.9001", -24.9001], ["R$ 5,00", 5], ["0", 0]])("lê %s", (text, value) => {
    expect(parseDecimal(text)).toEqual({ ok: true, value });
  });
  it("vazio é nulo e lixo é inválido", () => {
    expect(parseDecimal("  ")).toEqual({ ok: true, value: null });
    for (const text of ["abc", "1,2,3", "1.2.3", "--1", "12a", "."]) expect(parseDecimal(text)).toEqual({ ok: false });
  });
});

describe("datas e situação", () => {
  it("lê dd/mm/aaaa, aaaa-mm-dd e número de série do Excel", () => {
    expect(parseCalendarDate("25/01/2027")).toBe("2027-01-25");
    expect(parseCalendarDate("5/1/2027")).toBe("2027-01-05");
    expect(parseCalendarDate("2027-01-25")).toBe("2027-01-25");
    expect(parseCalendarDate("46047")).toBe("2026-01-25");
  });
  it("recusa data inexistente ou em outro formato", () => {
    for (const text of ["31/02/2027", "2027-13-01", "25-01-2027", "ontem", ""]) expect(parseCalendarDate(text)).toBeNull();
  });
  it("situação vazia não muda; só Ativo e Inativo valem", () => {
    expect(parseSituation("")).toEqual({ ok: true, value: null });
    expect(parseSituation(" ATIVO ")).toEqual({ ok: true, value: 1 });
    expect(parseSituation("inativo")).toEqual({ ok: true, value: 0 });
    expect(parseSituation("talvez")).toEqual({ ok: false });
  });
});

describe("saída em CSV", () => {
  it("neutraliza fórmula em texto, mas não altera número negativo", () => {
    expect(neutralizeFormula("=HYPERLINK(\"x\")")).toBe("'=HYPERLINK(\"x\")");
    for (const text of ["+55 11", "-cmd", "@SOMA(A1)", "\tcmd"]) expect(neutralizeFormula(text)).toBe(`'${text}`);
    expect(neutralizeFormula("-24.9001")).toBe("-24.9001");
    expect(neutralizeFormula("+5")).toBe("+5");
    expect(neutralizeFormula("Maria")).toBe("Maria");
  });
  it("usa ; com BOM e protege aspas e quebras", () => {
    expect(toCsv([["a", "b;c", 'd"e']])).toBe('﻿a;"b;c";"d""e"\r\n');
  });
});

describe("forma do arquivo enviado", () => {
  it("recusa cabeçalho ausente, célula longa e linhas demais", () => {
    expect(checkGridShape([], [])).toMatchObject({ ok: false });
    expect(checkGridShape(["Nome"], [["x".repeat(IMPORT_LIMITS.maxCellLength + 1)]])).toMatchObject({ ok: false });
    expect(checkGridShape(["Nome"], Array.from({ length: IMPORT_LIMITS.maxRows + 1 }, () => ["x"]))).toMatchObject({ ok: false });
    expect(checkGridShape(["Nome"], [[1 as unknown as string]])).toMatchObject({ ok: false });
  });
  it("aparar células e pular linhas vazias mantendo o número da linha da planilha", () => {
    const check = checkGridShape(["Nome", "Fuso"], [[" Sul ", ""], ["", ""], ["Norte", " America/Manaus"]]);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    const rows = extractRows("regions", check.grid, mapHeaders("regions", check.grid.headers));
    expect(rows).toEqual([{ line: 2, cells: { nome: "Sul", fuso: "" } }, { line: 4, cells: { nome: "Norte", fuso: "America/Manaus" } }]);
  });
});
