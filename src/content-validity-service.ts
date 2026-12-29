/**
 * Relatório de Validade da área Conteúdo (spec conteudo-do-painel, ticket 02).
 *
 * Cada registro é o par Produto e PDV com a data de vencimento e a quantidade vistas numa Visita (`visit_validities`).
 * O recorte de período filtra o dia da Visita em que o registro foi colhido, não o vencimento. A situação de vencimento
 * é calculada na consulta contra o dia de hoje no fuso da Região do PDV, por isso muda sozinha à meia-noite local, sem
 * reprocessar nada. Entram Visitas completas e incompletas (ou só completas); anulada e em andamento nunca entram.
 * Nenhuma consulta seleciona coordenada ou posição. Tudo é parametrizado e filtrado pela Empresa da sessão (?1).
 */
import { CONTENT_PAGE_SIZE } from "./content-report-domain";
import { VISIT_DAY, VISIT_REGION, escapeLike, type ContentScope } from "./content-report-service";
import { VALIDITY_EXPIRY_LABELS, validityBounds, type ValidityFilters, type ValidityView } from "./content-validity-domain";
import { coreFields } from "./form-fields-model";
import { companyLocalDate } from "./performance-service";
import { localDateInTimeZone } from "./visit-domain";

export type ValidityColumn = { key: string; label: string };
export type ValidityRow = Record<string, string | number | null>;

const EXPIRED_LABEL = VALIDITY_EXPIRY_LABELS.expired;
const SOON_LABEL = VALIDITY_EXPIRY_LABELS.soon;
const LATER_LABEL = VALIDITY_EXPIRY_LABELS.later;

const BASE_COLUMNS: Record<ValidityView, readonly ValidityColumn[]> = {
  products: [
    { key: "name", label: "Produto" }, { key: "expired", label: `${EXPIRED_LABEL} (un.)` }, { key: "soon", label: `${SOON_LABEL} (un.)` },
    { key: "later", label: `${LATER_LABEL} (un.)` }, { key: "pdvs", label: "PDVs afetados" },
  ],
  pdvs: [
    { key: "name", label: "PDV" }, { key: "clifor", label: "Clifor" }, { key: "expired", label: `${EXPIRED_LABEL} (un.)` },
    { key: "soon", label: `${SOON_LABEL} (un.)` }, { key: "later", label: `${LATER_LABEL} (un.)` }, { key: "products", label: "Produtos afetados" },
  ],
  records: [
    { key: "product", label: "Produto" }, { key: "pdv", label: "PDV" }, { key: "clifor", label: "Clifor" },
    { key: "expiration", label: "Vencimento" }, { key: "quantity", label: "Quantidade" }, { key: "expiry", label: "Situação" },
    { key: "day", label: "Data da Visita" }, { key: "promoter", label: "Promotor" },
  ],
};

/** Coluna SQL de cada chave de ordenação, por visão. Só chaves desta lista chegam ao ORDER BY. */
const ORDER_COLUMNS: Record<ValidityView, Record<string, string>> = {
  products: { name: "name COLLATE NOCASE", expired: "expired", soon: "soon", later: "later", pdvs: "pdvs" },
  pdvs: { name: "name COLLATE NOCASE", clifor: "clifor", expired: "expired", soon: "soon", later: "later", products: "products" },
  records: {
    expiration: "expiration", day: "day", product: "product COLLATE NOCASE", pdv: "pdv COLLATE NOCASE", quantity: "quantity",
    expiry: "CASE expiry WHEN 'expired' THEN 0 WHEN 'soon' THEN 1 ELSE 2 END",
  },
};

const QUANTITY = (situation: string) => `SUM(CASE WHEN expiry='${situation}' THEN quantity ELSE 0 END)`;
const AFFECTED = (column: string) => `COUNT(DISTINCT CASE WHEN expiry IN ('expired','soon') THEN ${column} END)`;

const AGGREGATES: Record<ValidityView, string> = {
  products: `SELECT productId AS id,product AS name,${QUANTITY("expired")} AS expired,${QUANTITY("soon")} AS soon,${QUANTITY("later")} AS later,${AFFECTED("pdvId")} AS pdvs
    FROM rec %WHERE% GROUP BY productId,product`,
  pdvs: `SELECT pdvId AS id,pdv AS name,clifor,${QUANTITY("expired")} AS expired,${QUANTITY("soon")} AS soon,${QUANTITY("later")} AS later,${AFFECTED("productId")} AS products
    FROM rec %WHERE% GROUP BY pdvId,pdv,clifor`,
  records: "SELECT id,visitId,eventId,startedAt,day,product,pdv,clifor,promoter,expiration,quantity,expiry FROM rec %WHERE%",
};

export type ValidityTotals = { records: number; expired: number; soon: number; later: number; pdvs: number; products: number };

export type ValidityReport = {
  generatedAt: string;
  from: string;
  to: string;
  situation: ValidityFilters["situation"];
  expiry: ValidityFilters["expiry"];
  view: ValidityView;
  sort: string;
  dir: ValidityFilters["dir"];
  page: number;
  pageSize: number;
  hasMore: boolean;
  totals: ValidityTotals;
  columns: readonly ValidityColumn[];
  rows: ValidityRow[];
};

type Zone = { timeZone: string; today: string; soonLimit: string };

/** "Hoje" de cada fuso em uso pelas Regiões da Empresa, mais o "hoje" da Empresa para o PDV sem Região. */
async function localToday(db: D1Database, companyId: string, now: Date): Promise<{ zones: Zone[]; fallback: ReturnType<typeof validityBounds> }> {
  const found = await db.prepare("SELECT DISTINCT time_zone FROM regions WHERE company_id=?1").bind(companyId).all<{ time_zone: string }>();
  const zones: Zone[] = [];
  for (const row of found.results) {
    const today = localDateInTimeZone(now, row.time_zone);
    if (today) zones.push({ timeZone: row.time_zone, ...validityBounds(today) });
  }
  return { zones, fallback: validityBounds(await companyLocalDate(db, companyId, now)) };
}

/** Expressão SQL da situação de um registro: compara o vencimento com o hoje do fuso da Região do PDV (alias `rg`). */
function situationSql(values: unknown[], zones: readonly Zone[], fallback: { today: string; soonLimit: string }): string {
  const push = (value: unknown) => { values.push(value); return `?${values.length}`; };
  const fallbackToday = push(fallback.today);
  const fallbackLimit = push(fallback.soonLimit);
  const refs = zones.map((zone) => ({ zone: push(zone.timeZone), today: push(zone.today), limit: push(zone.soonLimit) }));
  const pick = (field: "today" | "limit", otherwise: string) =>
    refs.length ? `CASE rg.time_zone ${refs.map((ref) => `WHEN ${ref.zone} THEN ${ref[field]}`).join(" ")} ELSE ${otherwise} END` : otherwise;
  return `CASE WHEN vv.expiration_date < ${pick("today", fallbackToday)} THEN 'expired' WHEN vv.expiration_date <= ${pick("limit", fallbackLimit)} THEN 'soon' ELSE 'later' END`;
}

const FROM = `FROM visit_validities vv
  JOIN visits v ON v.id=vv.visit_id AND v.company_id=vv.company_id
  JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
  JOIN pdvs p ON p.id=vv.pdv_id AND p.company_id=vv.company_id
  JOIN products pr ON pr.id=vv.product_id AND pr.company_id=vv.company_id
  LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
  LEFT JOIN regions rg ON rg.id=p.region_id AND rg.company_id=p.company_id`;

/** Os registros do recorte, com a situação de vencimento calculada. `values` já começa com a Empresa em ?1. */
function recordsSql(scope: ContentScope, filters: ValidityFilters, situation: (values: unknown[]) => string): { sql: string; values: unknown[] } {
  const values: unknown[] = [scope.companyId, filters.from, filters.to];
  const statuses = filters.situation === "completed" ? "'COMPLETED'" : "'COMPLETED','INCOMPLETE'";
  let where = `vv.company_id=?1 AND v.annulled_at IS NULL AND v.status IN (${statuses}) AND ${VISIT_DAY} BETWEEN ?2 AND ?3`;
  const add = (clause: string, value: unknown) => { values.push(value); where += ` AND ${clause.replace("?", `?${values.length}`)}`; };
  const regionId = scope.regionId ?? filters.regionId;
  if (regionId) add(`${VISIT_REGION}=?`, regionId);
  if (filters.promoterId) add("v.promoter_id=?", filters.promoterId);
  if (filters.pdvId) add("vv.pdv_id=?", filters.pdvId);
  if (filters.productId) add("vv.product_id=?", filters.productId);
  if (filters.pdvQuery) {
    values.push(`%${escapeLike(filters.pdvQuery)}%`);
    where += ` AND (p.name LIKE ?${values.length} ESCAPE '\\' OR p.clifor LIKE ?${values.length} ESCAPE '\\')`;
  }
  const situationExpression = situation(values);
  const sql = `SELECT vv.id AS id,vv.visit_id AS visitId,vv.event_id AS eventId,vv.product_id AS productId,pr.name AS product,vv.pdv_id AS pdvId,p.name AS pdv,p.clifor AS clifor,
    u.username AS promoter,v.started_at AS startedAt,${VISIT_DAY} AS day,vv.expiration_date AS expiration,vv.quantity AS quantity,${situationExpression} AS expiry
    ${FROM} WHERE ${where}`;
  return { sql, values };
}

const CORE_KEYS = new Set(coreFields.validity.map((field) => field.key));

/** Campos extras de Validade que a Empresa configurou (ativos), na ordem do formulário. */
async function loadExtraColumns(db: D1Database, companyId: string): Promise<Array<{ key: string; label: string }>> {
  const fields = await db.prepare("SELECT field_key AS key,label FROM form_field_configs WHERE company_id=?1 AND form_kind='validity' AND active=1 ORDER BY position")
    .bind(companyId).all<{ key: string; label: string }>();
  return fields.results.filter((field) => !CORE_KEYS.has(field.key));
}

function extraText(json: string): string | number | null {
  let value: unknown;
  try { value = JSON.parse(json); } catch { return null; }
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  return typeof value === "string" || typeof value === "number" ? value : null;
}

async function attachExtras(db: D1Database, companyId: string, rows: readonly ValidityRow[], extras: ReadonlyArray<{ key: string }>): Promise<ValidityRow[]> {
  if (!extras.length || !rows.length) return [...rows];
  const eventIds = rows.map((row) => String(row.eventId));
  const answers = await db.prepare(`SELECT event_id AS eventId,field_key AS key,answer_json AS json FROM visit_form_extra_answers
    WHERE company_id=?1 AND form_kind='validity' AND event_id IN (SELECT value FROM json_each(?2))`).bind(companyId, JSON.stringify(eventIds)).all<{ eventId: string; key: string; json: string }>();
  const byEvent = new Map<string, Map<string, string | number | null>>();
  for (const answer of answers.results) {
    const current = byEvent.get(answer.eventId) ?? new Map<string, string | number | null>();
    current.set(answer.key, extraText(answer.json));
    byEvent.set(answer.eventId, current);
  }
  return rows.map((row) => ({
    ...row,
    ...Object.fromEntries(extras.map((extra) => [`extra:${extra.key}`, byEvent.get(String(row.eventId))?.get(extra.key) ?? null])),
  }));
}

export async function loadValidityReport(db: D1Database, scope: ContentScope, filters: ValidityFilters, /** A exportação pede tudo de uma vez. */
  now: Date = new Date(), pageSize: number = CONTENT_PAGE_SIZE): Promise<ValidityReport> {
  const { zones, fallback } = await localToday(db, scope.companyId, now);
  const { sql: records, values } = recordsSql(scope, filters, (bind) => situationSql(bind, zones, fallback));
  let outer = "";
  if (filters.expiry !== "all") { values.push(filters.expiry); outer = `WHERE expiry=?${values.length}`; }
  const aggregate = AGGREGATES[filters.view].replace("%WHERE%", outer);
  const direction = filters.dir === "desc" ? "DESC" : "ASC";
  const order = `${ORDER_COLUMNS[filters.view][filters.sort]} ${direction},id`;
  const limitIndex = values.length + 1;
  const [totals, rows, extras] = await Promise.all([
    db.prepare(`WITH rec AS (${records}) SELECT COUNT(*) AS records,COALESCE(${QUANTITY("expired")},0) AS expired,COALESCE(${QUANTITY("soon")},0) AS soon,COALESCE(${QUANTITY("later")},0) AS later,
      ${AFFECTED("pdvId")} AS pdvs,${AFFECTED("productId")} AS products FROM rec ${outer}`).bind(...values).first<ValidityTotals>(),
    db.prepare(`WITH rec AS (${records}) SELECT * FROM (${aggregate}) ORDER BY ${order} LIMIT ?${limitIndex} OFFSET ?${limitIndex + 1}`)
      .bind(...values, pageSize + 1, (filters.page - 1) * pageSize).all<ValidityRow>(),
    filters.view === "records" ? loadExtraColumns(db, scope.companyId) : Promise.resolve([]),
  ]);
  const page = rows.results.slice(0, pageSize);
  const withExtras = filters.view === "records" ? await attachExtras(db, scope.companyId, page, extras) : page;
  // O identificador do evento só serve para juntar os campos extras; não sai na resposta.
  const output = withExtras.map(({ eventId: _eventId, ...row }) => row);
  return {
    generatedAt: now.toISOString(),
    from: filters.from, to: filters.to, situation: filters.situation, expiry: filters.expiry, view: filters.view, sort: filters.sort, dir: filters.dir,
    page: filters.page, pageSize: pageSize,
    hasMore: rows.results.length > pageSize,
    totals: {
      records: Number(totals?.records ?? 0), expired: Number(totals?.expired ?? 0), soon: Number(totals?.soon ?? 0), later: Number(totals?.later ?? 0),
      pdvs: Number(totals?.pdvs ?? 0), products: Number(totals?.products ?? 0),
    },
    columns: [...BASE_COLUMNS[filters.view], ...extras.map((extra) => ({ key: `extra:${extra.key}`, label: extra.label }))],
    rows: output,
  };
}
