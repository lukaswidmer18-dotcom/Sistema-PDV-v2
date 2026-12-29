/**
 * Relatório de Preço da área Conteúdo (spec conteudo-do-painel, ticket 04).
 *
 * Fonte: `visit_price_checks`, um registro por Visita e Produto, contra o preço sugerido cadastrado hoje. É a única consulta
 * da área que lê o preço sugerido. Os limites da faixa vêm da regra da Nota de Execução Perfeita, calculados aqui e
 * entregues ao SQL, que só compara centavos. A Nota gravada não é lida nem alterada.
 * Entram Visitas completas e incompletas (ou só completas); anulada e em andamento nunca entram.
 * Nenhuma consulta seleciona coordenada ou posição. Tudo é parametrizado e filtrado pela Empresa da sessão (?1).
 */
import { CONTENT_PAGE_SIZE } from "./content-report-domain";
import { VISIT_DAY, VISIT_REGION, escapeLike, type ContentScope } from "./content-report-service";
import { PRICE_BAND_LABELS, priceDifferencePercent, type PriceFilters, type PriceView } from "./content-price-domain";
import { priceToleranceBounds } from "./execution-score";

export type PriceColumn = { key: string; label: string };
export type PriceRow = Record<string, string | number | null>;

const COUNT_COLUMNS: readonly PriceColumn[] = [
  { key: "within", label: PRICE_BAND_LABELS.within }, { key: "outside", label: "Fora da faixa" },
  { key: "above", label: "Acima" }, { key: "below", label: "Abaixo" }, { key: "none", label: PRICE_BAND_LABELS.none },
];

const COLUMNS: Record<PriceView, readonly PriceColumn[]> = {
  products: [{ key: "name", label: "Produto" }, ...COUNT_COLUMNS],
  pdvs: [{ key: "name", label: "PDV" }, { key: "clifor", label: "Clifor" }, ...COUNT_COLUMNS],
  records: [
    { key: "day", label: "Data da Visita" }, { key: "product", label: "Produto" }, { key: "pdv", label: "PDV" }, { key: "clifor", label: "Clifor" },
    { key: "observed", label: "Preço pesquisado" }, { key: "suggested", label: "Preço sugerido" }, { key: "difference", label: "Diferença" },
    { key: "band", label: "Situação" }, { key: "competitor", label: "Concorrente" }, { key: "competitorPrice", label: "Preço do concorrente" },
    { key: "competitorDifference", label: "Concorrente x pesquisado" }, { key: "promoter", label: "Promotor" },
  ],
};

/** Coluna SQL de cada chave de ordenação, por visão. Só chaves desta lista chegam ao ORDER BY. */
const COUNT_ORDER = { within: "within", outside: "outside", above: "above", below: "below", none: "none" };
const ORDER_COLUMNS: Record<PriceView, Record<string, string>> = {
  products: { name: "name COLLATE NOCASE", ...COUNT_ORDER },
  pdvs: { name: "name COLLATE NOCASE", clifor: "clifor", ...COUNT_ORDER },
  records: {
    day: "day", product: "product COLLATE NOCASE", pdv: "pdv COLLATE NOCASE", observed: "observed", promoter: "promoter COLLATE NOCASE",
    suggested: "suggested", difference: "(observedCents-suggestedCents)*1.0/suggestedCents",
    band: "CASE band WHEN 'below' THEN 0 WHEN 'within' THEN 1 WHEN 'above' THEN 2 ELSE 3 END",
  },
};
/** Ordenações em que o registro sem preço sugerido fica no fim, seja qual for a direção. */
const EMPTY_LAST = new Set(["suggested", "difference"]);

const COUNT = (bands: string) => `COALESCE(SUM(CASE WHEN band IN (${bands}) THEN 1 ELSE 0 END),0)`;
const COUNTS = `${COUNT("'within'")} AS within,${COUNT("'above','below'")} AS outside,${COUNT("'above'")} AS above,${COUNT("'below'")} AS below,${COUNT("'none'")} AS none`;

const AGGREGATES: Record<PriceView, string> = {
  products: `SELECT productId AS id,product AS name,${COUNTS} FROM rec %WHERE% GROUP BY productId,product`,
  pdvs: `SELECT pdvId AS id,pdv AS name,clifor,${COUNTS} FROM rec %WHERE% GROUP BY pdvId,pdv,clifor`,
  records: "SELECT id,visitId,startedAt,day,product,pdv,clifor,observed,suggested,band,competitor,competitorPrice,promoter,observedCents,suggestedCents FROM rec %WHERE%",
};

export type PriceTotals = { records: number; within: number; above: number; below: number; none: number; pdvs: number; products: number };

export type PriceReport = {
  generatedAt: string;
  from: string;
  to: string;
  situation: PriceFilters["situation"];
  price: PriceFilters["price"];
  view: PriceView;
  sort: string;
  dir: PriceFilters["dir"];
  page: number;
  pageSize: number;
  hasMore: boolean;
  totals: PriceTotals;
  columns: readonly PriceColumn[];
  rows: PriceRow[];
};

/** Limites em centavos de cada Produto com preço sugerido, inclusive os desativados, que podem ter registros antigos. */
async function loadBounds(db: D1Database, companyId: string): Promise<string> {
  const found = await db.prepare("SELECT id,suggested_price AS suggested FROM products WHERE company_id=?1 AND suggested_price>0")
    .bind(companyId).all<{ id: string; suggested: number }>();
  return JSON.stringify(found.results.map((product) => ({
    id: product.id, suggested: Math.round(product.suggested * 100), ...priceToleranceBounds(product.suggested),
  })));
}

/**
 * Abre a consulta com os registros de Preço do recorte em `rec`, com a situação calculada. `values` começa com a Empresa em ?1.
 * `bounds` é materializado: sem isso o SQLite releria o catálogo inteiro a cada registro.
 */
function recordsCte(scope: ContentScope, filters: PriceFilters, bounds: string): { sql: string; values: unknown[] } {
  const values: unknown[] = [scope.companyId, filters.from, filters.to];
  const statuses = filters.situation === "completed" ? "'COMPLETED'" : "'COMPLETED','INCOMPLETE'";
  let where = `pc.company_id=?1 AND v.annulled_at IS NULL AND v.status IN (${statuses}) AND ${VISIT_DAY} BETWEEN ?2 AND ?3`;
  const add = (clause: string, value: unknown) => { values.push(value); where += ` AND ${clause.replace("?", `?${values.length}`)}`; };
  const regionId = scope.regionId ?? filters.regionId;
  if (regionId) add(`${VISIT_REGION}=?`, regionId);
  if (filters.promoterId) add("v.promoter_id=?", filters.promoterId);
  if (filters.pdvId) add("pc.pdv_id=?", filters.pdvId);
  if (filters.productId) add("pc.product_id=?", filters.productId);
  if (filters.pdvQuery) {
    values.push(`%${escapeLike(filters.pdvQuery)}%`);
    where += ` AND (p.name LIKE ?${values.length} ESCAPE '\\' OR p.clifor LIKE ?${values.length} ESCAPE '\\')`;
  }
  values.push(bounds);
  const cents = "CAST(ROUND(pc.observed_price*100) AS INTEGER)";
  const sql = `WITH bounds AS MATERIALIZED (SELECT json_extract(value,'$.id') AS productId,json_extract(value,'$.suggested') AS suggestedCents,
      json_extract(value,'$.minCents') AS minCents,json_extract(value,'$.maxCents') AS maxCents FROM json_each(?${values.length})),
    rec AS (SELECT pc.id AS id,pc.visit_id AS visitId,pc.product_id AS productId,pr.name AS product,pc.pdv_id AS pdvId,p.name AS pdv,p.clifor AS clifor,
    u.username AS promoter,v.started_at AS startedAt,${VISIT_DAY} AS day,pc.observed_price AS observed,pc.competitor_name AS competitor,pc.competitor_price AS competitorPrice,
    ${cents} AS observedCents,b.suggestedCents AS suggestedCents,b.suggestedCents/100.0 AS suggested,
    CASE WHEN b.productId IS NULL THEN 'none' WHEN ${cents}<b.minCents THEN 'below' WHEN ${cents}>b.maxCents THEN 'above' ELSE 'within' END AS band
    FROM visit_price_checks pc
    JOIN visits v ON v.id=pc.visit_id AND v.company_id=pc.company_id
    JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
    JOIN pdvs p ON p.id=pc.pdv_id AND p.company_id=pc.company_id
    JOIN products pr ON pr.id=pc.product_id AND pr.company_id=pc.company_id
    LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
    LEFT JOIN bounds b ON b.productId=pc.product_id
    WHERE ${where})`;
  return { sql, values };
}

/** Linha da lista de registros: acrescenta as diferenças e tira os centavos, que só servem à ordenação. */
function recordRow({ observedCents: _observed, suggestedCents: _suggested, ...row }: PriceRow): PriceRow {
  return {
    ...row,
    difference: priceDifferencePercent(row.observed as number, row.suggested as number | null),
    competitorDifference: priceDifferencePercent(row.competitorPrice as number | null, row.observed as number),
  };
}

export async function loadPriceReport(db: D1Database, scope: ContentScope, filters: PriceFilters, /** A exportação pede tudo de uma vez. */
  now: Date = new Date(), pageSize: number = CONTENT_PAGE_SIZE): Promise<PriceReport> {
  const { sql: records, values } = recordsCte(scope, filters, await loadBounds(db, scope.companyId));
  let outer = "";
  if (filters.price !== "all") { values.push(filters.price); outer = `WHERE band=?${values.length}`; }
  const aggregate = AGGREGATES[filters.view].replace("%WHERE%", outer);
  const column = ORDER_COLUMNS[filters.view][filters.sort];
  const direction = filters.dir === "desc" ? "DESC" : "ASC";
  const emptyLast = EMPTY_LAST.has(filters.sort) ? "suggestedCents IS NULL," : "";
  const limitIndex = values.length + 1;
  const [totals, rows] = await Promise.all([
    db.prepare(`${records} SELECT COUNT(*) AS records,${COUNT("'within'")} AS within,${COUNT("'above'")} AS above,${COUNT("'below'")} AS below,${COUNT("'none'")} AS none,
      COUNT(DISTINCT pdvId) AS pdvs,COUNT(DISTINCT productId) AS products FROM rec ${outer}`).bind(...values).first<PriceTotals>(),
    db.prepare(`${records} SELECT * FROM (${aggregate}) ORDER BY ${emptyLast}${column} ${direction},id LIMIT ?${limitIndex} OFFSET ?${limitIndex + 1}`)
      .bind(...values, pageSize + 1, (filters.page - 1) * pageSize).all<PriceRow>(),
  ]);
  const page = rows.results.slice(0, pageSize);
  return {
    generatedAt: now.toISOString(),
    from: filters.from, to: filters.to, situation: filters.situation, price: filters.price, view: filters.view, sort: filters.sort, dir: filters.dir,
    page: filters.page, pageSize: pageSize,
    hasMore: rows.results.length > pageSize,
    totals: {
      records: Number(totals?.records ?? 0), within: Number(totals?.within ?? 0), above: Number(totals?.above ?? 0),
      below: Number(totals?.below ?? 0), none: Number(totals?.none ?? 0), pdvs: Number(totals?.pdvs ?? 0), products: Number(totals?.products ?? 0),
    },
    columns: COLUMNS[filters.view],
    rows: filters.view === "records" ? page.map(recordRow) : page,
  };
}
