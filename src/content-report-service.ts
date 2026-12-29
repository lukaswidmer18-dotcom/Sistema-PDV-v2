/**
 * Relatório "Caixas abertas" da área Conteúdo (spec conteudo-do-painel, ticket 01).
 *
 * Fonte: `visits.boxes_generated` (a mesma que o Desempenho soma). Só contagem: nada de média por hora, produtividade
 * entre Promotores nem duração da Visita (ADR 0007). Nenhuma consulta seleciona coordenada ou posição.
 * Entram Visitas completas e incompletas (ou só completas) com a quantidade preenchida; Visita anulada, em andamento
 * e não atendida nunca entram. Tudo é parametrizado e filtrado pela Empresa da sessão (?1).
 */
import { CONTENT_PAGE_SIZE, type ContentFilters, type ContentView } from "./content-report-domain";

export const VISIT_DAY = "COALESCE(v.local_date,substr(v.started_at,1,10))";
export const VISIT_REGION = "COALESCE(j.region_id,u.region_id)";

export type ContentScope = { companyId: string; /** Região do Supervisor; null para o Admin (Empresa inteira). */ regionId: string | null };

export type BoxesColumn = { key: string; label: string };
export type BoxesRow = Record<string, string | number | null>;

export const BOXES_COLUMNS: Record<ContentView, readonly BoxesColumn[]> = {
  promoters: [{ key: "name", label: "Promotor" }, { key: "visits", label: "Visitas com caixas" }, { key: "boxes", label: "Caixas abertas" }],
  pdvs: [{ key: "name", label: "PDV" }, { key: "clifor", label: "Clifor" }, { key: "visits", label: "Visitas com caixas" }, { key: "boxes", label: "Caixas abertas" }],
  visits: [
    { key: "day", label: "Data" }, { key: "promoter", label: "Promotor" }, { key: "pdv", label: "PDV" },
    { key: "clifor", label: "Clifor" }, { key: "situation", label: "Situação" }, { key: "boxes", label: "Caixas abertas" },
  ],
};

/** Coluna SQL de cada chave de ordenação, por visão. Só chaves desta lista chegam ao ORDER BY. */
const ORDER_COLUMNS: Record<ContentView, Record<string, string>> = {
  promoters: { name: "name COLLATE NOCASE", boxes: "boxes", visits: "visits" },
  pdvs: { name: "name COLLATE NOCASE", clifor: "clifor", boxes: "boxes", visits: "visits" },
  visits: { day: "day", promoter: "promoter COLLATE NOCASE", pdv: "pdv COLLATE NOCASE", situation: "situation", boxes: "boxes" },
};

const TIE_BREAK: Record<ContentView, string> = { promoters: "id", pdvs: "id", visits: "id" };

export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Cláusula comum a todas as visões. `values` já começa com a Empresa em ?1. */
function visitsClause(scope: ContentScope, filters: ContentFilters): { where: string; values: unknown[] } {
  const values: unknown[] = [scope.companyId, filters.from, filters.to];
  const statuses = filters.situation === "completed" ? "'COMPLETED'" : "'COMPLETED','INCOMPLETE'";
  let where = `v.company_id=?1 AND v.annulled_at IS NULL AND v.status IN (${statuses}) AND v.boxes_generated IS NOT NULL AND ${VISIT_DAY} BETWEEN ?2 AND ?3`;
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

const FROM = `FROM visits v JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
  JOIN pdvs p ON p.id=v.pdv_id AND p.company_id=v.company_id
  LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id`;

const SELECTS: Record<ContentView, { columns: string; group: string }> = {
  promoters: { columns: "u.id AS id,u.username AS name,COUNT(*) AS visits,SUM(v.boxes_generated) AS boxes", group: "GROUP BY u.id,u.username" },
  pdvs: { columns: "p.id AS id,p.name AS name,p.clifor AS clifor,COUNT(*) AS visits,SUM(v.boxes_generated) AS boxes", group: "GROUP BY p.id,p.name,p.clifor" },
  visits: {
    columns: `v.id AS id,${VISIT_DAY} AS day,v.started_at AS startedAt,u.username AS promoter,p.name AS pdv,p.clifor AS clifor,v.status AS situation,v.boxes_generated AS boxes`,
    group: "",
  },
};

export type BoxesTotals = { boxes: number; visits: number; promoters: number; pdvs: number };

export type BoxesReport = {
  generatedAt: string;
  from: string;
  to: string;
  situation: ContentFilters["situation"];
  view: ContentView;
  sort: string;
  dir: ContentFilters["dir"];
  page: number;
  pageSize: number;
  hasMore: boolean;
  totals: BoxesTotals;
  columns: readonly BoxesColumn[];
  rows: BoxesRow[];
};

export async function loadBoxesReport(db: D1Database, scope: ContentScope, filters: ContentFilters, /** A exportação pede tudo de uma vez. */
  now: Date = new Date(), pageSize: number = CONTENT_PAGE_SIZE): Promise<BoxesReport> {
  const { where, values } = visitsClause(scope, filters);
  const select = SELECTS[filters.view];
  const direction = filters.dir === "desc" ? "DESC" : "ASC";
  const order = `${ORDER_COLUMNS[filters.view][filters.sort]} ${direction},${TIE_BREAK[filters.view]}`;
  const limitIndex = values.length + 1;
  const [totals, rows] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS visits,COALESCE(SUM(v.boxes_generated),0) AS boxes,COUNT(DISTINCT v.promoter_id) AS promoters,COUNT(DISTINCT v.pdv_id) AS pdvs ${FROM} WHERE ${where}`)
      .bind(...values).first<BoxesTotals>(),
    db.prepare(`SELECT * FROM (SELECT ${select.columns} ${FROM} WHERE ${where} ${select.group}) ORDER BY ${order} LIMIT ?${limitIndex} OFFSET ?${limitIndex + 1}`)
      .bind(...values, pageSize + 1, (filters.page - 1) * pageSize).all<BoxesRow>(),
  ]);
  return {
    generatedAt: now.toISOString(),
    from: filters.from, to: filters.to, situation: filters.situation, view: filters.view, sort: filters.sort, dir: filters.dir,
    page: filters.page, pageSize: pageSize,
    hasMore: rows.results.length > pageSize,
    totals: { boxes: Number(totals?.boxes ?? 0), visits: Number(totals?.visits ?? 0), promoters: Number(totals?.promoters ?? 0), pdvs: Number(totals?.pdvs ?? 0) },
    columns: BOXES_COLUMNS[filters.view],
    rows: rows.results.slice(0, pageSize),
  };
}

export type FilterOptions = {
  regions: Array<{ id: string; name: string }>;
  promoters: Array<{ id: string; name: string; regionId: string | null }>;
  /** Catálogo da Empresa (não depende de Região), para o filtro de Produto. */
  products: Array<{ id: string; name: string; sku: string }>;
  /** Textos de item do Checklist que pedem foto, uma vez cada, somando as versões publicadas (busca de Fotos). */
  questions: string[];
};

/** Regiões e Promotores que o perfil pode escolher nos filtros: o Supervisor só recebe a Região dele e os Promotores dela. */
export async function loadFilterOptions(db: D1Database, scope: ContentScope): Promise<FilterOptions> {
  const regionFilter = scope.regionId ? "AND id=?2" : "";
  const promoterFilter = scope.regionId ? "AND region_id=?2" : "";
  const bind = scope.regionId ? [scope.companyId, scope.regionId] : [scope.companyId];
  const [regions, promoters, products, questions] = await Promise.all([
    db.prepare(`SELECT id,name FROM regions WHERE company_id=?1 AND active=1 ${regionFilter} ORDER BY name COLLATE NOCASE`).bind(...bind).all<{ id: string; name: string }>(),
    db.prepare(`SELECT id,username AS name,region_id AS regionId FROM users WHERE company_id=?1 AND active=1 AND role IN ('promotor','promotor_terceiro') ${promoterFilter} ORDER BY username COLLATE NOCASE`)
      .bind(...bind).all<{ id: string; name: string; regionId: string | null }>(),
    db.prepare("SELECT id,name,sku FROM products WHERE company_id=?1 AND active=1 ORDER BY name COLLATE NOCASE").bind(scope.companyId).all<{ id: string; name: string; sku: string }>(),
    db.prepare(`SELECT DISTINCT trim(i.label) AS label FROM checklist_items i
      JOIN checklist_versions cv ON cv.id=i.checklist_version_id AND cv.company_id=i.company_id
      WHERE i.company_id=?1 AND cv.state='PUBLISHED' AND (i.answer_type='photo' OR i.photo_required=1) ORDER BY label COLLATE NOCASE`)
      .bind(scope.companyId).all<{ label: string }>(),
  ]);
  return { regions: regions.results, promoters: promoters.results, products: products.results, questions: questions.results.map((row) => row.label) };
}

/** Confere se a Região, o Promotor e o PDV pedidos existem na Empresa da sessão (e, no Supervisor, se a Região é a dele). */
export async function missingFilterTarget(db: D1Database, scope: ContentScope, filters: Pick<ContentFilters<string>, "regionId" | "promoterId" | "pdvId" | "productId">): Promise<string | null> {
  const exists = async (sql: string, id: string) => Boolean(await db.prepare(sql).bind(id, scope.companyId).first());
  if (filters.regionId && ((scope.regionId && scope.regionId !== filters.regionId) || !(await exists("SELECT 1 FROM regions WHERE id=?1 AND company_id=?2", filters.regionId)))) return "Região não encontrada";
  if (filters.promoterId && !(await exists("SELECT 1 FROM users WHERE id=?1 AND company_id=?2 AND role IN ('promotor','promotor_terceiro')", filters.promoterId))) return "Promotor não encontrado";
  if (filters.pdvId && !(await exists("SELECT 1 FROM pdvs WHERE id=?1 AND company_id=?2", filters.pdvId))) return "PDV não encontrado";
  if (filters.productId && !(await exists("SELECT 1 FROM products WHERE id=?1 AND company_id=?2", filters.productId))) return "Produto não encontrado";
  return null;
}
