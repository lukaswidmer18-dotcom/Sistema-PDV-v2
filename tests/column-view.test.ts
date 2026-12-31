import { describe, expect, it } from "vitest";
import {
  applyColumns, columnQuery, foldText, hasColumnView, clicksToReach, columnViewLabel, matchesFilter, readColumnView, toggleSort, viewPage, EMPTY_VIEW,
  type Column,
} from "../src/column-view";

type Row = { name: string; boxes: number | null; status: string; day: string; at: string | null };

const columns: Column<Row>[] = [
  { key: "name", label: "Nome", kind: "text", value: (row) => row.name },
  { key: "boxes", label: "Caixas", kind: "number", value: (row) => row.boxes },
  { key: "status", label: "Situação", kind: "choice", value: (row) => row.status },
  { key: "day", label: "Dia", kind: "date", value: (row) => row.day },
  { key: "at", label: "Quando", kind: "instant", value: (row) => row.at },
  { key: "actions", label: "Ações" },
];

const rows: Row[] = [
  { name: "Mercado São João", boxes: 10, status: "Ativo", day: "2026-12-30", at: "2026-12-31T01:00:00.000Z" },
  { name: "atacado Bom Preço", boxes: null, status: "Inativo", day: "2026-12-31", at: null },
  { name: "Loja 10", boxes: 2, status: "Ativo", day: "2026-12-31", at: "2026-12-31T15:00:00.000Z" },
  { name: "Loja 9", boxes: 30, status: "Ativo", day: "2026-11-01", at: "2026-11-01T12:00:00.000Z" },
];

const view = (filters: Record<string, string>, sort: { key: string; dir: "asc" | "desc" } | null = null) => ({ filters, sort, offsetMinutes: -180 });
const names = (result: readonly Row[]) => result.map((row) => row.name);

describe("filtro por coluna", () => {
  it("ignora acento e caixa no texto", () => {
    expect(foldText("  São JOÃO Ç ")).toBe("sao joao c");
    expect(names(applyColumns(rows, columns, view({ name: "sao joao" })))).toEqual(["Mercado São João"]);
  });

  it("escolha é igualdade exata: 'Ativo' não traz 'Inativo'", () => {
    expect(names(applyColumns(rows, columns, view({ status: "Ativo" })))).not.toContain("atacado Bom Preço");
  });

  it("número aceita igual, maior, menor e vírgula", () => {
    expect(matchesFilter("number", 10, "10", 0)).toBe(true);
    expect(matchesFilter("number", 10, ">9", 0)).toBe(true);
    expect(matchesFilter("number", 10, ">=10", 0)).toBe(true);
    expect(matchesFilter("number", 10, "<10", 0)).toBe(false);
    expect(matchesFilter("number", 10, "<= 10", 0)).toBe(true);
    expect(matchesFilter("number", 2.5, "2,5", 0)).toBe(true);
    expect(matchesFilter("number", null, ">1", 0)).toBe(false);
  });

  it("número pela metade (só o sinal) não esconde nada", () => {
    expect(matchesFilter("number", 10, ">", 0)).toBe(true);
    expect(matchesFilter("number", null, "<=", 0)).toBe(true);
  });

  it("dia compara a data, e o instante compara o dia no fuso de quem olha", () => {
    expect(names(applyColumns(rows, columns, view({ day: "2026-12-31" })))).toEqual(["atacado Bom Preço", "Loja 10"]);
    // 01:00 UTC do dia 31 ainda é dia 30 em UTC-3.
    expect(names(applyColumns(rows, columns, view({ at: "2026-12-30" })))).toEqual(["Mercado São João"]);
  });

  it("filtros de colunas diferentes somam, e coluna desconhecida ou sem tipo é ignorada", () => {
    expect(names(applyColumns(rows, columns, view({ status: "Ativo", name: "loja" })))).toEqual(["Loja 10", "Loja 9"]);
    expect(applyColumns(rows, columns, view({ actions: "x", nada: "y" }))).toHaveLength(4);
  });

  it("sem filtro nem ordem devolve a mesma lista", () => {
    expect(applyColumns(rows, columns, EMPTY_VIEW)).toBe(rows);
  });
});

describe("ordenar pelo título", () => {
  it("texto em ordem de gente: sem caixa e com número natural", () => {
    expect(names(applyColumns(rows, columns, view({}, { key: "name", dir: "asc" })))).toEqual(["atacado Bom Preço", "Loja 9", "Loja 10", "Mercado São João"]);
  });

  it("vazio fica por último nos dois sentidos e a lista original não muda", () => {
    const before = names(rows);
    expect(applyColumns(rows, columns, view({}, { key: "boxes", dir: "asc" })).map((row) => row.boxes)).toEqual([2, 10, 30, null]);
    expect(applyColumns(rows, columns, view({}, { key: "boxes", dir: "desc" })).map((row) => row.boxes)).toEqual([30, 10, 2, null]);
    expect(names(rows)).toEqual(before);
  });

  it("cada clique: crescente, decrescente, volta ao normal", () => {
    expect(toggleSort(null, "name")).toEqual({ key: "name", dir: "asc" });
    expect(toggleSort({ key: "name", dir: "asc" }, "name")).toEqual({ key: "name", dir: "desc" });
    expect(toggleSort({ key: "name", dir: "desc" }, "name")).toBeNull();
    expect(toggleSort({ key: "boxes", dir: "desc" }, "name")).toEqual({ key: "name", dir: "asc" });
  });
});

describe("filtro na URL", () => {
  it("vai e volta, só com o que está preenchido", () => {
    const state = view({ name: "joão", status: "" }, { key: "boxes", dir: "desc" });
    const query = columnQuery(state);
    const params = new URLSearchParams(query);
    expect(params.get("f.name")).toBe("joão");
    expect(params.has("f.status")).toBe(false);
    expect(params.get("csort")).toBe("boxes");
    expect(params.get("cdir")).toBe("desc");
    const read = readColumnView((key) => params.get(key) ?? undefined, columns);
    expect(read).toEqual({ filters: { name: "joão" }, sort: { key: "boxes", dir: "desc" }, offsetMinutes: -180 });
    expect(hasColumnView(read)).toBe(true);
  });

  it("sem filtro a URL fica vazia", () => {
    expect(columnQuery(view({ name: "  " }))).toBe("");
    expect(hasColumnView(readColumnView(() => undefined, columns))).toBe(false);
  });

  it("o servidor ignora coluna fora da lista, sentido e fuso inválidos, e corta texto enorme", () => {
    const params = new URLSearchParams({ "f.name": "a".repeat(200), "f.actions": "x", "f.senha": "y", csort: "senha", cdir: "lado", tzo: "99999" });
    const read = readColumnView((key) => params.get(key) ?? undefined, columns);
    expect(read.filters).toEqual({ name: "a".repeat(80) });
    expect(read.sort).toBeNull();
    expect(read.offsetMinutes).toBe(0);
  });
});

describe("página no servidor, depois do filtro", () => {
  const many = Array.from({ length: 30 }, (_, index) => ({ ...rows[0]!, name: `Loja ${index + 1}`, boxes: index }));

  it("filtra a lista toda antes de cortar a página", () => {
    const first = viewPage(many, columns, view({ boxes: ">=5" }), 1, 10);
    expect(first).toMatchObject({ page: 1, pageSize: 10, hasMore: true, truncated: false });
    expect(first.rows[0]!.boxes).toBe(5);
    const last = viewPage(many, columns, view({ boxes: ">=5" }), 3, 10);
    expect(last.rows).toHaveLength(5);
    expect(last.hasMore).toBe(false);
  });

  it("repassa o aviso de que só parte das linhas foi lida", () => {
    expect(viewPage(many, columns, view({}), 1, 10, true).truncated).toBe(true);
  });
});

describe("descrição do recorte para a exportação", () => {
  it("usa os nomes das colunas e das opções", () => {
    const withOptions: Column<Row>[] = [{ key: "status", label: "Situação", kind: "choice", value: (row) => row.status, options: [{ value: "1", label: "Ativo" }] }, ...columns.slice(0, 2)];
    expect(columnViewLabel(view({ status: "1", boxes: ">2" }, { key: "name", dir: "asc" }), withOptions)).toBe("Situação: Ativo · Caixas: >2 · ordem: Nome crescente");
    expect(columnViewLabel(view({}), withOptions)).toBe("");
  });

  it("ordena a escolha pelo que a pessoa lê quando há `sortValue`", () => {
    const byName: Column<{ id: string; name: string }>[] = [{ key: "region", label: "Região", kind: "choice", value: (row) => row.id, sortValue: (row) => row.name }];
    const found = applyColumns([{ id: "a", name: "Sorocaba" }, { id: "b", name: "Campinas" }], byName, view({}, { key: "region", dir: "asc" }));
    expect(found.map((row) => row.name)).toEqual(["Campinas", "Sorocaba"]);
  });
});

describe("horário como o banco grava", () => {
  it("sem fuso no texto é UTC, também no navegador", () => {
    expect(matchesFilter("instant", "2026-12-31 01:00:00", "2026-12-30", -180)).toBe(true);
    expect(matchesFilter("instant", "2026-12-31 01:00:00", "2026-12-31", 0)).toBe(true);
  });
});

describe("número escrito como no Brasil", () => {
  it("ponto separa milhar e vírgula separa centavo", () => {
    expect(matchesFilter("number", 1000, "1.000", 0)).toBe(true);
    expect(matchesFilter("number", 500, ">1.000", 0)).toBe(false);
    expect(matchesFilter("number", 1234.56, "1.234,56", 0)).toBe(true);
    expect(matchesFilter("number", 10.5, "10.5", 0)).toBe(true);
  });
});

describe("escolher a ordem direto (celular)", () => {
  const cycle = (from: ReturnType<typeof toggleSort>, key: string, clicks: number) => Array.from({ length: clicks }).reduce<ReturnType<typeof toggleSort>>((sort) => toggleSort(sort, key), from);

  it("chega na ordem pedida partindo de qualquer uma", () => {
    const starts = [null, { key: "a", dir: "asc" }, { key: "a", dir: "desc" }, { key: "b", dir: "asc" }] as const;
    const targets = [null, { key: "a", dir: "asc" }, { key: "a", dir: "desc" }] as const;
    for (const from of starts) {
      for (const to of targets) {
        const key = to?.key ?? from?.key;
        expect(key ? cycle(from, key, clicksToReach(from, to)) : from).toEqual(to);
      }
    }
  });
});
