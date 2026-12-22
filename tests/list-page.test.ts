import { describe, expect, it } from "vitest";
import { LIST_PAGE_DEFAULT_SIZE, LIST_PAGE_MAX_SIZE, LIST_PAGE_MIN_SIZE, likePattern, listPageUrl, listSqlParts, pageOf, parseListPage, pageSqlTail } from "../src/list-page";

const params = (values: Record<string, string>) => (name: string) => values[name];

describe("parseListPage", () => {
  it("sem page e sem q devolve a lista inteira (chamadas antigas continuam valendo)", () => {
    expect(parseListPage(params({}))).toEqual({ ok: true, request: null });
  });

  it("page vale a partir de 1 e o tamanho padrão é o da lista", () => {
    expect(parseListPage(params({ page: "3" }))).toEqual({ ok: true, request: { page: 3, pageSize: LIST_PAGE_DEFAULT_SIZE, query: "" } });
  });

  it("só q liga a paginação na página 1", () => {
    expect(parseListPage(params({ q: "  Mercado  " }))).toEqual({ ok: true, request: { page: 1, pageSize: LIST_PAGE_DEFAULT_SIZE, query: "Mercado" } });
  });

  it("q vazia ou só com espaços não liga a paginação", () => {
    expect(parseListPage(params({ q: "   " }))).toEqual({ ok: true, request: null });
  });

  it("recusa página fora de 1 a 10000 ou não inteira", () => {
    for (const page of ["0", "-1", "1.5", "abc", "10001", ""]) {
      expect(parseListPage(params({ page })).ok).toBe(false);
    }
  });

  it("recusa tamanho fora do limite e aceita os extremos", () => {
    for (const pageSize of [String(LIST_PAGE_MIN_SIZE - 1), String(LIST_PAGE_MAX_SIZE + 1), "x", "20.5"]) {
      expect(parseListPage(params({ page: "1", pageSize })).ok).toBe(false);
    }
    expect(parseListPage(params({ page: "1", pageSize: String(LIST_PAGE_MIN_SIZE) })).ok).toBe(true);
    expect(parseListPage(params({ page: "1", pageSize: String(LIST_PAGE_MAX_SIZE) })).ok).toBe(true);
  });

  it("pageSize inválido é recusado mesmo sem page e sem q", () => {
    expect(parseListPage(params({ pageSize: "500" })).ok).toBe(false);
    expect(parseListPage(params({ pageSize: "20" }))).toEqual({ ok: true, request: null });
  });

  it("corta a busca em 80 caracteres", () => {
    const result = parseListPage(params({ page: "1", q: "a".repeat(200) }));
    expect(result.ok && result.request?.query.length).toBe(80);
  });
});

describe("likePattern", () => {
  it("escapa % _ e a própria barra para a busca ser literal", () => {
    expect(likePattern("50%_a\\b")).toBe("%50\\%\\_a\\\\b%");
  });
});

describe("pageSqlTail", () => {
  it("pede uma linha a mais que a página e calcula o deslocamento", () => {
    expect(pageSqlTail({ page: 3, pageSize: 25, query: "" }, 4)).toEqual({ sql: "LIMIT ?4 OFFSET ?5", values: [26, 50] });
  });
});

describe("listSqlParts", () => {
  it("sem pedido não muda a consulta", () => {
    expect(listSqlParts(null, ["name"], 2)).toEqual({ where: "", tail: "", values: [] });
  });

  it("só página: LIMIT e OFFSET nos próximos parâmetros", () => {
    expect(listSqlParts({ page: 2, pageSize: 10, query: "" }, ["name"], 2)).toEqual({ where: "", tail: " LIMIT ?2 OFFSET ?3", values: [11, 10] });
  });

  it("com busca: LIKE em cada coluna com o mesmo parâmetro e LIMIT depois dele", () => {
    const parts = listSqlParts({ page: 1, pageSize: 25, query: "100%" }, ["p.name", "p.clifor"], 2);
    expect(parts.where).toBe(" AND (p.name LIKE ?2 ESCAPE '\\' OR p.clifor LIKE ?2 ESCAPE '\\')");
    expect(parts.tail).toBe(" LIMIT ?3 OFFSET ?4");
    expect(parts.values).toEqual(["%100\\%%", 26, 0]);
  });
});

describe("listPageUrl", () => {
  it("monta page e pageSize e só leva q quando há busca", () => {
    expect(listPageUrl("/api/pdvs", { page: 2, pageSize: 25, query: "" })).toBe("/api/pdvs?page=2&pageSize=25");
  });

  it("codifica o texto da busca", () => {
    expect(listPageUrl("/api/pdvs", { page: 1, pageSize: 25, query: "São José & cia" })).toBe("/api/pdvs?page=1&pageSize=25&q=S%C3%A3o+Jos%C3%A9+%26+cia");
  });
});

describe("pageOf", () => {
  const rows = Array.from({ length: 6 }, (_, index) => index);

  it("sem pedido devolve tudo e nenhum dado de página", () => {
    expect(pageOf(rows, null)).toEqual({ rows });
  });

  it("corta a linha extra e marca que há mais", () => {
    expect(pageOf(rows, { page: 2, pageSize: 5, query: "" })).toEqual({ rows: [0, 1, 2, 3, 4], page: 2, pageSize: 5, hasMore: true });
  });

  it("última página não tem mais", () => {
    expect(pageOf(rows.slice(0, 3), { page: 2, pageSize: 5, query: "" })).toEqual({ rows: [0, 1, 2], page: 2, pageSize: 5, hasMore: false });
  });
});
