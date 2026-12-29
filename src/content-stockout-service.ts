/**
 * Relatório de Ruptura da área Conteúdo (spec conteudo-do-painel, ticket 03).
 *
 * Fonte: `visit_stockouts`, um registro por Visita e Produto. A lista junta os Produtos numa linha por Visita.
 * As visões entram com Visitas completas e incompletas (ou só completas); a proporção só com as completas, e não muda com o
 * filtro de Produto, para os três grupos sempre somarem 100%. Visita anulada e em andamento nunca entram.
 * Nenhuma consulta seleciona quantidade, coordenada ou posição. Tudo é parametrizado e filtrado pela Empresa da sessão (?1).
 */
import { CONTENT_PAGE_SIZE } from "./content-report-domain";
import { VISIT_DAY, VISIT_REGION, escapeLike, type ContentScope } from "./content-report-service";
import { observationSummary, stockoutShares, type StockoutFilters, type StockoutGroups, type StockoutView } from "./content-stockout-domain";

export type StockoutColumn = { key: string; label: string };
export type StockoutRow = Record<string, string | number | null>;

const VISITS_COLUMN = { key: "visits", label: "Visitas com Ruptura" };
const PRODUCTS_COLUMN = { key: "products", label: "Produtos em Ruptura" };

const COLUMNS: Record<StockoutView, readonly StockoutColumn[]> = {
  products: [{ key: "name", label: "Produto" }, VISITS_COLUMN, { key: "pdvs", label: "PDVs" }],
  pdvs: [{ key: "name", label: "PDV" }, { key: "clifor", label: "Clifor" }, VISITS_COLUMN, PRODUCTS_COLUMN],
  regions: [{ key: "name", label: "Região" }, VISITS_COLUMN, { key: "pdvs", label: "PDVs" }, PRODUCTS_COLUMN],
  records: [
    { key: "day", label: "Data da Visita" }, { key: "pdv", label: "PDV" }, { key: "clifor", label: "Clifor" }, { key: "region", label: "Região" },
    PRODUCTS_COLUMN, { key: "observation", label: "Observação" }, { key: "promoter", label: "Promotor" },
  ],
};

/** Coluna SQL de cada chave de ordenação, por visão. Só chaves desta lista chegam ao ORDER BY. */
const ORDER_COLUMNS: Record<StockoutView, Record<string, string>> = {
  products: { name: "name COLLATE NOCASE", visits: "visits", pdvs: "pdvs" },
  pdvs: { name: "name COLLATE NOCASE", clifor: "clifor", visits: "visits", products: "products" },
  regions: { name: "name COLLATE NOCASE", visits: "visits", pdvs: "pdvs", products: "products" },
  records: { day: "day", pdv: "pdv COLLATE NOCASE", region: "region COLLATE NOCASE", promoter: "promoter COLLATE NOCASE" },
};

const AGGREGATES: Record<StockoutView, string> = {
  products: "SELECT productId AS id,product AS name,COUNT(DISTINCT visitId) AS visits,COUNT(DISTINCT pdvId) AS pdvs FROM rec GROUP BY productId,product",
  pdvs: "SELECT pdvId AS id,pdv AS name,clifor,COUNT(DISTINCT visitId) AS visits,COUNT(DISTINCT productId) AS products FROM rec GROUP BY pdvId,pdv,clifor",
  regions: `SELECT COALESCE(regionId,'') AS id,COALESCE(region,'Sem Região') AS name,COUNT(DISTINCT visitId) AS visits,COUNT(DISTINCT pdvId) AS pdvs,
    COUNT(DISTINCT productId) AS products FROM rec GROUP BY regionId,region`,
  records: "SELECT visitId AS id,visitId,startedAt,day,pdv,clifor,region,promoter FROM rec GROUP BY visitId,startedAt,day,pdv,clifor,region,promoter",
};

export type StockoutTotals = { records: number; visits: number; pdvs: number; products: number };
export type StockoutProportion = StockoutGroups & { completed: number; shares: StockoutGroups };

export type StockoutReport = {
  generatedAt: string;
  from: string;
  to: string;
  situation: StockoutFilters["situation"];
  view: StockoutView;
  sort: string;
  dir: StockoutFilters["dir"];
  page: number;
  pageSize: number;
  hasMore: boolean;
  totals: StockoutTotals;
  proportion: StockoutProportion;
  columns: readonly StockoutColumn[];
  rows: StockoutRow[];
};

const VISIT_JOINS = `JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
  JOIN pdvs p ON p.id=v.pdv_id AND p.company_id=v.company_id
  LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id`;

/** Recorte de Visitas comum à lista e à proporção. `values` começa com a Empresa em ?1; o filtro de Produto não entra aqui. */
function visitsClause(scope: ContentScope, filters: StockoutFilters, statuses: string): { where: string; values: unknown[] } {
  const values: unknown[] = [scope.companyId, filters.from, filters.to];
  let where = `v.company_id=?1 AND v.annulled_at IS NULL AND v.status IN (${statuses}) AND ${VISIT_DAY} BETWEEN ?2 AND ?3`;
  const add = (clause: string, value: unknown) => { values.push(value); where += ` AND ${clause.replace("?", `?${values.length}`)}`; };
  const regionId = scope.regionId ?? filters.regionId;
  if (regionId) add(`${VISIT_REGION}=?`, regionId);
  if (filters.promoterId) add("v.promoter_id=?", filters.promoterId);
  if (filters.pdvId) add("v.pdv_id=?", filters.pdvId);
  if (filters.pdvQuery) {
    values.push(`%${escapeLike(filters.pdvQuery)}%`);
    where += ` AND (p.name LIKE ?${values.length} ESCAPE '\\' OR p.clifor LIKE ?${values.length} ESCAPE '\\')`;
  }
  return { where, values };
}

/** Os registros de Ruptura do recorte, um por Visita e Produto. */
function recordsSql(scope: ContentScope, filters: StockoutFilters): { sql: string; values: unknown[] } {
  const statuses = filters.situation === "completed" ? "'COMPLETED'" : "'COMPLETED','INCOMPLETE'";
  const clause = visitsClause(scope, filters, statuses);
  const values = filters.productId ? [...clause.values, filters.productId] : clause.values;
  const where = filters.productId ? `${clause.where} AND s.product_id=?${values.length}` : clause.where;
  const sql = `SELECT s.visit_id AS visitId,s.product_id AS productId,pr.name AS product,s.observation AS observation,v.pdv_id AS pdvId,p.name AS pdv,p.clifor AS clifor,
    rg.id AS regionId,rg.name AS region,u.username AS promoter,v.started_at AS startedAt,${VISIT_DAY} AS day
    FROM visit_stockouts s
    JOIN visits v ON v.id=s.visit_id AND v.company_id=s.company_id
    ${VISIT_JOINS}
    JOIN products pr ON pr.id=s.product_id AND pr.company_id=s.company_id
    LEFT JOIN regions rg ON rg.id=${VISIT_REGION} AND rg.company_id=v.company_id
    WHERE ${where}`;
  return { sql, values };
}

/** Visitas completas do recorte nos três grupos. Ruptura registrada vale mais que a marca "Todos disponíveis". */
async function loadProportion(db: D1Database, scope: ContentScope, filters: StockoutFilters): Promise<StockoutProportion> {
  const { where, values } = visitsClause(scope, filters, "'COMPLETED'");
  const found = await db.prepare(`SELECT COUNT(*) AS completed,COALESCE(SUM(listed),0) AS withStockout,
      COALESCE(SUM(CASE WHEN listed=0 AND marked=1 THEN 1 ELSE 0 END),0) AS allAvailable
    FROM (SELECT EXISTS(SELECT 1 FROM visit_stockouts s WHERE s.company_id=v.company_id AND s.visit_id=v.id) AS listed,v.all_available AS marked
      FROM visits v ${VISIT_JOINS} WHERE ${where})`)
    .bind(...values).first<{ completed: number; withStockout: number; allAvailable: number }>();
  const completed = Number(found?.completed ?? 0);
  const withStockout = Number(found?.withStockout ?? 0);
  const allAvailable = Number(found?.allAvailable ?? 0);
  const groups: StockoutGroups = { withStockout, allAvailable, noRecord: completed - withStockout - allAvailable };
  return { completed, ...groups, shares: stockoutShares(groups) };
}

/** Junta, em cada linha da lista, os Produtos e a observação da Visita (no máximo uma página de Visitas por consulta). */
async function attachProducts(db: D1Database, records: { sql: string; values: unknown[] }, rows: readonly StockoutRow[]): Promise<StockoutRow[]> {
  if (!rows.length) return [];
  const found = await db.prepare(`WITH rec AS (${records.sql}) SELECT visitId,product,observation FROM rec WHERE visitId IN (SELECT value FROM json_each(?${records.values.length + 1})) ORDER BY product COLLATE NOCASE`)
    // Os ids vão num JSON só: o D1 limita os parâmetros por consulta, e a exportação traz milhares de linhas.
    .bind(...records.values, JSON.stringify(rows.map((row) => row.visitId))).all<{ visitId: string; product: string; observation: string }>();
  const byVisit = new Map<string, Array<{ product: string; observation: string }>>();
  for (const entry of found.results) byVisit.set(entry.visitId, [...(byVisit.get(entry.visitId) ?? []), entry]);
  return rows.map((row) => {
    const entries = byVisit.get(String(row.visitId)) ?? [];
    return { ...row, products: entries.map((entry) => entry.product).join(", "), observation: observationSummary(entries) };
  });
}

export async function loadStockoutReport(db: D1Database, scope: ContentScope, filters: StockoutFilters, /** A exportação pede tudo de uma vez. */
  now: Date = new Date(), pageSize: number = CONTENT_PAGE_SIZE): Promise<StockoutReport> {
  const records = recordsSql(scope, filters);
  const direction = filters.dir === "desc" ? "DESC" : "ASC";
  const order = `${ORDER_COLUMNS[filters.view][filters.sort]} ${direction},id`;
  const limitIndex = records.values.length + 1;
  const [totals, rows, proportion] = await Promise.all([
    db.prepare(`WITH rec AS (${records.sql}) SELECT COUNT(*) AS records,COUNT(DISTINCT visitId) AS visits,COUNT(DISTINCT pdvId) AS pdvs,COUNT(DISTINCT productId) AS products FROM rec`)
      .bind(...records.values).first<StockoutTotals>(),
    db.prepare(`WITH rec AS (${records.sql}) SELECT * FROM (${AGGREGATES[filters.view]}) ORDER BY ${order} LIMIT ?${limitIndex} OFFSET ?${limitIndex + 1}`)
      .bind(...records.values, pageSize + 1, (filters.page - 1) * pageSize).all<StockoutRow>(),
    loadProportion(db, scope, filters),
  ]);
  const page = rows.results.slice(0, pageSize);
  return {
    generatedAt: now.toISOString(),
    from: filters.from, to: filters.to, situation: filters.situation, view: filters.view, sort: filters.sort, dir: filters.dir,
    page: filters.page, pageSize: pageSize,
    hasMore: rows.results.length > pageSize,
    totals: {
      records: Number(totals?.records ?? 0), visits: Number(totals?.visits ?? 0),
      pdvs: Number(totals?.pdvs ?? 0), products: Number(totals?.products ?? 0),
    },
    proportion,
    columns: COLUMNS[filters.view],
    rows: filters.view === "records" ? await attachProducts(db, records, page) : page,
  };
}
