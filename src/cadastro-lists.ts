/**
 * Consultas das listas de cadastro (Usuários, PDVs, Produtos), divididas entre a tela e a exportação para as duas
 * buscarem e ordenarem do mesmo jeito. A Empresa vem sempre da sessão; quem pode ler é decidido por quem chama.
 */
import type { Role } from "./app-types";
import { CADASTRO_SCAN_MAX, hasColumnView, viewPage, type Column, type ColumnViewState } from "./column-view";
import { LIST_PAGE_DEFAULT_SIZE, listSqlParts, pageOf, type ListPageRequest, type PagedRows } from "./list-page";

export type UserListRow = {
  id: string; username: string; email: string | null; role: Role; region_id: string | null; region_name: string | null;
  active: number; created_at: string; company_name: string;
};
export type PdvListRow = {
  id: string; name: string; clifor: string; address: string | null; city: string | null; state: string | null; active: number; pdv_class: string | null;
  latitude: number | null; longitude: number | null; region_id: string | null; region_name: string | null; region_time_zone: string | null;
};
export type ProductListRow = { id: string; name: string; brand: string | null; sku: string | null; suggested_price: number | null; active: number };

export async function loadUsers(db: D1Database, companyId: string, request: ListPageRequest | null) {
  const parts = listSqlParts(request, ["u.username", "u.email"], 2);
  const rows = await db.prepare(`SELECT u.id,u.username,u.email,u.role,u.region_id,r.name AS region_name,u.active,u.created_at,c.name AS company_name FROM users u JOIN companies c ON c.id=u.company_id LEFT JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id WHERE u.company_id=?1${parts.where} ORDER BY u.username,u.id${parts.tail}`)
    .bind(companyId, ...parts.values).all<UserListRow>();
  return pageOf(rows.results, request);
}

export async function loadPdvs(db: D1Database, companyId: string, request: ListPageRequest | null) {
  const parts = listSqlParts(request, ["p.name", "p.clifor", "p.city", "p.address"], 2);
  const rows = await db.prepare(`SELECT p.id,p.name,p.clifor,p.address,p.city,p.state,p.active,p.pdv_class,p.latitude,p.longitude,p.region_id,r.name AS region_name,r.time_zone AS region_time_zone FROM pdvs p LEFT JOIN regions r ON r.id=p.region_id AND r.company_id=p.company_id WHERE p.company_id=?1${parts.where} ORDER BY p.name,p.id${parts.tail}`)
    .bind(companyId, ...parts.values).all<PdvListRow>();
  return pageOf(rows.results, request);
}

export async function loadProducts(db: D1Database, companyId: string, request: ListPageRequest | null) {
  const parts = listSqlParts(request, ["name", "brand", "sku"], 2);
  const rows = await db.prepare(`SELECT id,name,brand,sku,suggested_price,active FROM products WHERE company_id=?1${parts.where} ORDER BY name,id${parts.tail}`)
    .bind(companyId, ...parts.values).all<ProductListRow>();
  return pageOf(rows.results, request);
}

/**
 * Filtro por coluna e ordem pelo título (ticket 30): valem para a lista inteira, então ela é lida toda (até o teto),
 * filtrada e só então cortada na página. Sem filtro a consulta continua paginada no banco.
 */
export async function columnViewOfList<Row>(
  load: (request: ListPageRequest | null) => Promise<PagedRows<Row>>, columns: readonly Column<Row>[], view: ColumnViewState, request: ListPageRequest | null,
): Promise<PagedRows<Row>> {
  if (!hasColumnView(view)) return load(request);
  const wanted = request ?? { page: 1, pageSize: LIST_PAGE_DEFAULT_SIZE, query: "" };
  const all = await load({ page: 1, pageSize: CADASTRO_SCAN_MAX, query: wanted.query });
  return viewPage(all.rows, columns, view, wanted.page, wanted.pageSize, "hasMore" in all && all.hasMore);
}
