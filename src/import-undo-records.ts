/**
 * Desfazer cadastros criados e atualizados por um lote. Criado e sem uso é excluído; com uso é desativado, nunca apagado.
 * Atualizado volta ao valor anterior só nos campos que continuam como o lote deixou.
 */
import type { CellValue, ImportChange } from "./import-changes";
import { EDITED_LATER, GONE, inList, jsonList, type UndoContext, type UndoPlan } from "./import-undo-plan";
import { isRouteDayEditable, revisionStatements } from "./route-revisions";

type Row = Record<string, CellValue>;
type Created = Extract<ImportChange, { entity: "region" | "product" | "pdv" | "user"; op: "create" }>;
type Updated = Extract<ImportChange, { entity: "region" | "product" | "pdv"; op: "update" }>;
type LinkChange = Extract<ImportChange, { entity: "link" }>;

const TABLES = { region: "regions", product: "products", pdv: "pdvs", user: "users" } as const;
type Entity = keyof typeof TABLES;

/** Onde cada cadastro pode estar em uso: tabela e coluna que apontam para ele. */
const USES: Readonly<Record<Entity, ReadonlyArray<readonly [string, string]>>> = {
  region: [["pdvs", "region_id"], ["users", "region_id"], ["journeys", "region_id"], ["route_day_offs", "region_id"]],
  product: [["product_pdvs", "product_id"], ["visit_products", "product_id"], ["visit_validities", "product_id"], ["visit_stockouts", "product_id"], ["visit_price_checks", "product_id"]],
  pdv: [["route_stops", "pdv_id"], ["visits", "pdv_id"], ["route_repetition_entries", "pdv_id"], ["product_pdvs", "pdv_id"], ["visit_validities", "pdv_id"], ["visit_stockouts", "pdv_id"], ["visit_price_checks", "pdv_id"]],
  user: [["journeys", "promoter_id"], ["visits", "promoter_id"], ["routes", "promoter_id"], ["route_repetitions", "promoter_id"], ["route_day_offs", "promoter_id"], ["field_packages", "promoter_id"], ["user_devices", "user_id"], ["consent_acceptances", "user_id"], ["location_access_log", "subject_id"], ["promoter_transport", "user_id"]],
};

async function column(db: D1Database, sql: string, ...values: unknown[]): Promise<Set<string>> {
  const rows = await db.prepare(sql).bind(...values).all<{ id: string }>();
  return new Set(rows.results.map((row) => row.id));
}

async function loadRows(context: UndoContext, entity: Entity, ids: Iterable<string>): Promise<Map<string, Row>> {
  const rows = await context.db.prepare(`SELECT * FROM ${TABLES[entity]} WHERE company_id=?1 AND id IN ${inList(2)}`)
    .bind(context.companyId, jsonList(ids)).all<Row>();
  return new Map(rows.results.map((row) => [String(row.id), row]));
}

async function usedIds(context: UndoContext, entity: Entity, ids: readonly string[]): Promise<Set<string>> {
  const used = new Set<string>();
  for (const [table, key] of USES[entity]) {
    for (const id of await column(context.db, `SELECT DISTINCT ${key} AS id FROM ${table} WHERE ${key} IN ${inList(1)}`, jsonList(ids))) used.add(id);
  }
  // Quem já abriu sessão tem histórico, mesmo sem ter trocado a senha provisória (e a sessão prende a linha de acesso).
  if (entity === "user") {
    for (const id of await column(context.control, `SELECT DISTINCT user_id AS id FROM sessions WHERE user_id IN ${inList(1)}`, jsonList(ids))) used.add(id);
  }
  return used;
}

const nameOf = (row: Row | undefined, id: string) => String(row?.name ?? row?.username ?? id);

/** Registros em uso que continuam ativos, com o motivo. */
async function keptActive(context: UndoContext, entity: Entity, ids: readonly string[]): Promise<{ ids: Set<string>; reason: string }> {
  if (entity === "region") {
    const attached = await column(context.db, `SELECT region_id AS id FROM users WHERE company_id=?1 AND active=1 AND region_id IN ${inList(2)}
      UNION SELECT region_id FROM pdvs WHERE company_id=?1 AND active=1 AND region_id IN ${inList(2)}`, context.companyId, jsonList(ids));
    return { ids: attached, reason: "tem PDVs ou usuários ativos" };
  }
  if (entity === "user") {
    const open = await column(context.db, `SELECT DISTINCT promoter_id AS id FROM journeys WHERE company_id=?1 AND ended_at IS NULL AND promoter_id IN ${inList(2)}`, context.companyId, jsonList(ids));
    return { ids: open, reason: "tem Jornada aberta" };
  }
  return { ids: new Set(), reason: "" };
}

type FutureRoute = { pdv_id: string; route_id: string; route_date: string; time_zone: string };

/** Rotas de hoje em diante em que cada PDV é parada ativa. */
async function futureRoutesOf(context: UndoContext, pdvIds: readonly string[]): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  if (!pdvIds.length) return found;
  const rows = await context.db.prepare(`SELECT rs.pdv_id,r.id AS route_id,r.route_date,region.time_zone FROM route_stops rs JOIN routes r ON r.id=rs.route_id
    JOIN users u ON u.id=r.promoter_id JOIN regions region ON region.id=u.region_id AND region.company_id=u.company_id
    WHERE r.company_id=?1 AND rs.removed_at IS NULL AND rs.pdv_id IN ${inList(2)}`).bind(context.companyId, jsonList(pdvIds)).all<FutureRoute>();
  for (const row of rows.results) {
    if (isRouteDayEditable(row.route_date, row.time_zone, context.now)) found.set(row.pdv_id, [...(found.get(row.pdv_id) ?? []), row.route_id]);
  }
  return found;
}

/** PDVs que entram ou saem de uso: as Rotas de hoje em diante ganham revisão, depois da mudança, e a Repetição é conferida. */
async function pdvActiveRevisions(context: UndoContext, plan: UndoPlan, pdvIds: readonly string[], source: "pdv_deactivated" | "pdv_reactivated"): Promise<void> {
  if (!pdvIds.length) return;
  const routes = await futureRoutesOf(context, pdvIds);
  plan.statements.push(...revisionStatements(context.db, [...routes.values()].flat(), source, context.actorId));
  const promoters = await column(context.db, `SELECT DISTINCT rep.promoter_id AS id FROM route_repetition_entries e JOIN route_repetitions rep ON rep.id=e.repetition_id
    WHERE rep.company_id=?1 AND e.pdv_id IN ${inList(2)}`, context.companyId, jsonList(pdvIds));
  for (const id of promoters) plan.refreshPromoters.add(id);
}

async function undoCreatedOf(context: UndoContext, plan: UndoPlan, entity: Entity, ids: readonly string[]): Promise<void> {
  const rows = await loadRows(context, entity, ids);
  const used = await usedIds(context, entity, ids);
  // Promotor que já entrou tem histórico, mesmo sem nenhum registro de campo.
  const hasHistory = (row: Row) => used.has(String(row.id)) || (entity === "user" && row.first_access_at !== null);
  const found = [...rows.values()];
  const unused = found.filter((row) => !hasHistory(row)).map((row) => String(row.id));
  const inUse = found.filter((row) => hasHistory(row) && row.active).map((row) => String(row.id));
  const kept = await keptActive(context, entity, inUse);
  for (const id of inUse.filter((item) => kept.ids.has(item))) plan.skipped.push({ name: nameOf(rows.get(id), id), reason: kept.reason });
  const off = inUse.filter((id) => !kept.ids.has(id));

  if (unused.length) {
    plan.statements.push(context.db.prepare(`DELETE FROM ${TABLES[entity]} WHERE company_id=?1 AND id IN ${inList(2)}`).bind(context.companyId, jsonList(unused)));
    plan.deleted += unused.length;
    if (entity === "user") plan.removedUsers.push(...unused);
  }
  if (!off.length) return;
  const extra = entity === "user" ? ",deactivated_at=COALESCE(deactivated_at,datetime('now'))" : "";
  plan.statements.push(context.db.prepare(`UPDATE ${TABLES[entity]} SET active=0${extra} WHERE company_id=?1 AND id IN ${inList(2)}`).bind(context.companyId, jsonList(off)));
  plan.deactivated += off.length;
  if (entity === "user") {
    plan.deactivatedUsers.push(...off.map((id) => ({ id, name: nameOf(rows.get(id), id) })));
    for (const id of off) plan.refreshPromoters.add(id);
  }
  if (entity === "pdv") await pdvActiveRevisions(context, plan, off, "pdv_deactivated");
}

export async function undoCreated(context: UndoContext, plan: UndoPlan, changes: readonly Created[]): Promise<void> {
  for (const entity of Object.keys(TABLES) as Entity[]) {
    const ids = changes.filter((change) => change.entity === entity).map((change) => change.id);
    if (ids.length) await undoCreatedOf(context, plan, entity, ids);
  }
}

/** Latitude e longitude só voltam juntas. */
const PAIRS: ReadonlyArray<readonly string[]> = [["latitude", "longitude"]];

function groupsOf(fields: readonly string[]): string[][] {
  const together = PAIRS.filter((pair) => pair.some((field) => fields.includes(field)));
  const alone = fields.filter((field) => !together.some((pair) => pair.includes(field)));
  return [...alone.map((field) => [field]), ...together.map((pair) => pair.filter((field) => fields.includes(field)))];
}

type PdvFacts = { inRoutes: ReadonlyMap<string, string[]>; activeRegions: ReadonlySet<string> };

/** Motivo para um grupo de campos não voltar, além de ter sido editado. */
function refusalFor(change: Updated, group: readonly string[], row: Row, facts: PdvFacts): string | null {
  if (change.entity !== "pdv") return null;
  if (group[0] === "region_id") {
    // Voltar a Região não pode retirar paradas que alguém montou depois.
    if (facts.inRoutes.has(change.id)) return "está em Rotas de hoje em diante na Região atual";
    const previous = change.before.region_id;
    return previous === null || facts.activeRegions.has(String(previous)) ? null : "a Região anterior não está mais ativa";
  }
  if (group[0] === "active" && change.before.active === 1) {
    const region = "region_id" in change.before ? change.before.region_id : row.region_id;
    return region === null || facts.activeRegions.has(String(region)) ? null : "a Região dele está inativa";
  }
  return null;
}

async function undoUpdatedOf(context: UndoContext, plan: UndoPlan, entity: Updated["entity"], changes: readonly Updated[]): Promise<void> {
  const ids = changes.map((change) => change.id);
  const rows = await loadRows(context, entity, ids);
  const facts: PdvFacts = entity === "pdv"
    ? { inRoutes: await futureRoutesOf(context, ids), activeRegions: await column(context.db, "SELECT id FROM regions WHERE company_id=?1 AND active=1", context.companyId) }
    : { inRoutes: new Map(), activeRegions: new Set() };
  const reactivated: string[] = [];
  const deactivated: string[] = [];
  for (const change of changes) {
    const row = rows.get(change.id);
    if (!row) { plan.skipped.push({ name: change.id, reason: GONE }); continue; }
    const restore: string[] = [];
    const reasons = new Set<string>();
    for (const group of groupsOf(Object.keys(change.before))) {
      const refusal = group.some((field) => row[field] !== change.after[field]) ? EDITED_LATER : refusalFor(change, group, row, facts);
      if (refusal) reasons.add(refusal);
      else restore.push(...group);
    }
    if (change.removedStops) reasons.add(`${change.removedStops} parada(s) de Rota retiradas pela troca de Região não voltam`);
    for (const reason of reasons) plan.skipped.push({ name: nameOf(row, change.id), reason });
    if (!restore.length) continue;
    const toggles = restore.includes("active");
    if (toggles) (change.before.active === 1 ? reactivated : deactivated).push(change.id);
    const assignments = restore.map((field, index) => `${field}=?${index + 1}`);
    if (entity === "pdv" && toggles && change.before.active === 1) assignments.push("activated_at=datetime('now')");
    // `IS` confere de novo na gravação: quem salvou depois da leitura não é atropelado.
    const guards = restore.map((field, index) => `${field} IS ?${restore.length + index + 1}`);
    const next = restore.length * 2;
    plan.statements.push(context.db.prepare(`UPDATE ${TABLES[entity]} SET ${assignments.join(",")} WHERE id=?${next + 1} AND company_id=?${next + 2} AND ${guards.join(" AND ")}`)
      .bind(...restore.map((field) => change.before[field]), ...restore.map((field) => change.after[field]), change.id, context.companyId));
    plan.restored += 1;
  }
  if (entity === "pdv") {
    await pdvActiveRevisions(context, plan, reactivated, "pdv_reactivated");
    await pdvActiveRevisions(context, plan, deactivated, "pdv_deactivated");
  }
}

export async function undoUpdated(context: UndoContext, plan: UndoPlan, changes: readonly Updated[]): Promise<void> {
  for (const entity of ["region", "product", "pdv"] as const) {
    const own = changes.filter((change) => change.entity === entity);
    if (own.length) await undoUpdatedOf(context, plan, entity, own);
  }
}

const pairKey = (pdvId: string, productId: string) => `${pdvId}\u0000${productId}`;
const PAIR_COLUMNS = "json_extract(value,'$[0]'),json_extract(value,'$[1]')";

async function pairs(db: D1Database, sql: string, values: string): Promise<Set<string>> {
  const rows = await db.prepare(sql).bind(values).all<{ pdv_id: string; product_id: string }>();
  return new Set(rows.results.map((row) => pairKey(row.pdv_id, row.product_id)));
}

export async function undoLinks(context: UndoContext, plan: UndoPlan, changes: readonly LinkChange[]): Promise<void> {
  if (!changes.length) return;
  const { db } = context;
  const pdvs = await loadRows(context, "pdv", changes.map((change) => change.pdvId));
  const products = await loadRows(context, "product", changes.map((change) => change.productId));
  const pdvList = jsonList(pdvs.keys());
  const linked = await pairs(db, `SELECT pdv_id,product_id FROM product_pdvs WHERE pdv_id IN ${inList(1)}`, pdvList);
  const history = await pairs(db, `SELECT pdv_id,product_id FROM visit_validities WHERE pdv_id IN ${inList(1)}
    UNION SELECT pdv_id,product_id FROM visit_stockouts WHERE pdv_id IN ${inList(1)}
    UNION SELECT pdv_id,product_id FROM visit_price_checks WHERE pdv_id IN ${inList(1)}`, pdvList);

  const restore: string[][] = [];
  const remove: string[][] = [];
  for (const { op, pdvId, productId } of changes) {
    const pdv = pdvs.get(pdvId);
    const product = products.get(productId);
    if (!pdv || !product) continue;
    const key = pairKey(pdvId, productId);
    if (op === "remove") {
      if (!linked.has(key)) restore.push([productId, pdvId]);
      continue;
    }
    if (!linked.has(key)) continue;
    if (history.has(key)) { plan.skipped.push({ name: `${nameOf(pdv, pdvId)} e ${nameOf(product, productId)}`, reason: "o vínculo já tem registros em Visitas" }); continue; }
    remove.push([productId, pdvId]);
  }
  if (restore.length) plan.statements.push(db.prepare(`INSERT INTO product_pdvs (product_id,pdv_id) SELECT ${PAIR_COLUMNS} FROM json_each(?1)`).bind(JSON.stringify(restore)));
  if (remove.length) plan.statements.push(db.prepare(`DELETE FROM product_pdvs WHERE (product_id,pdv_id) IN (SELECT ${PAIR_COLUMNS} FROM json_each(?1))`).bind(JSON.stringify(remove)));
  plan.restored += restore.length;
  plan.deleted += remove.length;
}
