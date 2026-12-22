import { describe, expect, it } from "vitest";
import { LOCAL_PAGE_SIZE, localPage } from "../src/local-page";

const numbers = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

describe("localPage", () => {
  it("lista vazia dá página 1 sem linhas e sem mais páginas", () => {
    expect(localPage([], 1)).toEqual({ rows: [], page: 1, hasMore: false });
  });

  it("lista que cabe numa página não tem mais páginas", () => {
    const result = localPage(numbers(LOCAL_PAGE_SIZE), 1);
    expect(result.rows).toHaveLength(LOCAL_PAGE_SIZE);
    expect(result.hasMore).toBe(false);
  });

  it("uma linha além da página liga hasMore e a página 2 traz só ela", () => {
    const items = numbers(LOCAL_PAGE_SIZE + 1);
    expect(localPage(items, 1).hasMore).toBe(true);
    expect(localPage(items, 2)).toEqual({ rows: [LOCAL_PAGE_SIZE + 1], page: 2, hasMore: false });
  });

  it("as páginas somadas dão a lista inteira, na mesma ordem e sem repetir", () => {
    const items = numbers(53);
    const seen: number[] = [];
    for (let page = 1; localPage(items, page).page === page; page += 1) {
      seen.push(...localPage(items, page).rows);
      if (!localPage(items, page).hasMore) break;
    }
    expect(seen).toEqual(items);
  });

  it("página além da última volta para a última; abaixo de 1 ou inválida vira 1", () => {
    const items = numbers(45);
    expect(localPage(items, 99).page).toBe(3);
    expect(localPage(items, 0).page).toBe(1);
    expect(localPage(items, -4).page).toBe(1);
    expect(localPage(items, Number.NaN).page).toBe(1);
  });

  it("aceita tamanho próprio", () => {
    expect(localPage(numbers(7), 2, 3)).toEqual({ rows: [4, 5, 6], page: 2, hasMore: true });
  });
});
