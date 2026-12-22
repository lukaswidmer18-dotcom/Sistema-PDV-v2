/**
 * Paginação das listas de cadastro (PDVs, Usuários, Produtos e as do Master).
 *
 * A lista só é paginada quando a chamada traz `page` ou `q`; sem nenhum dos dois o servidor devolve tudo, como antes,
 * porque telas como montar Rota e GPS usam a lista inteira como lista de escolha. Não há contagem total: o servidor lê
 * uma linha a mais que a página e diz só se há mais (`hasMore`), o mesmo padrão de `/visits`, da Revisão e do Conteúdo.
 */

export const LIST_PAGE_DEFAULT_SIZE = 25;
export const LIST_PAGE_MIN_SIZE = 10;
export const LIST_PAGE_MAX_SIZE = 100;
const LIST_MAX_PAGE = 10_000;
const LIST_QUERY_MAX = 80;

export interface ListPageRequest {
  readonly page: number;
  readonly pageSize: number;
  /** Texto da busca, sem espaços nas pontas; vazio quando não há busca. */
  readonly query: string;
}

export type ListPageParse =
  | { readonly ok: true; readonly request: ListPageRequest | null }
  | { readonly ok: false; readonly error: string };

/** Lê `page`, `pageSize` e `q` da URL. `request: null` quer dizer "lista inteira". */
export function parseListPage(read: (name: string) => string | undefined): ListPageParse {
  const rawPage = read("page");
  const rawSize = read("pageSize");
  const query = (read("q") ?? "").trim().slice(0, LIST_QUERY_MAX);
  if (rawSize !== undefined && !/^[0-9]{1,4}$/.test(rawSize)) return { ok: false, error: "Tamanho da página inválido" };
  const pageSize = rawSize === undefined ? LIST_PAGE_DEFAULT_SIZE : Number(rawSize);
  if (pageSize < LIST_PAGE_MIN_SIZE || pageSize > LIST_PAGE_MAX_SIZE) {
    return { ok: false, error: `Tamanho da página deve ficar entre ${LIST_PAGE_MIN_SIZE} e ${LIST_PAGE_MAX_SIZE}` };
  }
  if (rawPage === undefined && !query) return { ok: true, request: null };
  if (rawPage !== undefined && !/^[1-9][0-9]{0,5}$/.test(rawPage)) return { ok: false, error: "Página inválida" };
  const page = rawPage === undefined ? 1 : Number(rawPage);
  if (page > LIST_MAX_PAGE) return { ok: false, error: "Página inválida" };
  return { ok: true, request: { page, pageSize, query } };
}

/** Padrão para `LIKE ... ESCAPE '\'`: `%`, `_` e a barra do texto valem como letras comuns. */
export function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/**
 * Final do SELECT: `LIMIT` com uma linha a mais que a página e `OFFSET`. `firstIndex` é o número do primeiro parâmetro
 * livre (`?N`); os valores vêm na ordem para entrar no `bind` depois dos que a consulta já tem.
 */
export function pageSqlTail(request: ListPageRequest, firstIndex: number): { sql: string; values: number[] } {
  return {
    sql: `LIMIT ?${firstIndex} OFFSET ?${firstIndex + 1}`,
    values: [request.pageSize + 1, (request.page - 1) * request.pageSize],
  };
}

/**
 * Peças do SELECT para a busca e a página: `where` entra depois do WHERE da consulta (já começa com ` AND `),
 * `tail` fecha a consulta depois do ORDER BY e `values` entra no `bind` depois dos que a consulta já tem.
 * `firstIndex` é o número do primeiro parâmetro livre (`?N`). Sem pedido de página, `where` e `tail` vêm vazios.
 */
export function listSqlParts(request: ListPageRequest | null, searchColumns: readonly string[], firstIndex: number): { where: string; tail: string; values: (string | number)[] } {
  if (!request) return { where: "", tail: "", values: [] };
  const values: (string | number)[] = [];
  let where = "";
  if (request.query) {
    values.push(likePattern(request.query));
    where = ` AND (${searchColumns.map((column) => `${column} LIKE ?${firstIndex} ESCAPE '\\'`).join(" OR ")})`;
  }
  const tail = pageSqlTail(request, firstIndex + values.length);
  return { where, tail: ` ${tail.sql}`, values: [...values, ...tail.values] };
}

/** Endereço da lista paginada, para o app: `page`, `pageSize` e, só quando há texto, `q`. */
export function listPageUrl(path: string, { page, pageSize, query }: ListPageRequest): string {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (query) params.set("q", query);
  return `${path}?${params.toString()}`;
}

export type PagedRows<T> = { readonly rows: readonly T[] } | { readonly rows: readonly T[]; readonly page: number; readonly pageSize: number; readonly hasMore: boolean };

/** Tira a linha extra da consulta e diz se há mais; sem pedido de página devolve as linhas como vieram. */
export function pageOf<T>(rows: readonly T[], request: ListPageRequest | null): PagedRows<T> {
  if (!request) return { rows };
  return { rows: rows.slice(0, request.pageSize), page: request.page, pageSize: request.pageSize, hasMore: rows.length > request.pageSize };
}
