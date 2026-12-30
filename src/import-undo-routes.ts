/**
 * Desfazer um lote de Rotas: a lista volta ao que era, só de hoje em diante (dia local da Região do Promotor). Dia fechado nunca é
 * tocado, Rota mexida depois não volta e Visita nunca é apagada. Cada mudança vira uma revisão nova.
 */
import type { ImportChange } from "./import-changes";
import { GONE, inList, jsonList, type UndoContext, type UndoPlan } from "./import-undo-plan";
import { deletionStatements } from "./route-deletion";
import { activePdvOrder, editStatements, isRouteDayEditable, type EditableStop } from "./route-revisions";

type RouteChange = Extract<ImportChange, { entity: "route" }>;
type RouteRow = { id: string; route_date: string; deleted_at: string | null; promoter_name: string; region_id: string | null; time_zone: string | null };
type StopRow = EditableStop & { route_id: string };
type Facts = {
  routes: ReadonlyMap<string, RouteRow>;
  stops: ReadonlyMap<string, StopRow[]>;
  visited: ReadonlySet<string>;
  /** PDVs ativos, com a Região de cada um. */
  activePdvs: ReadonlyMap<string, string | null>;
};

const DELETION_REASON = "Importação desfeita";

const sameList = (left: readonly string[], right: readonly string[]) => left.length === right.length && left.every((value, index) => value === right[index]);

async function loadFacts(context: UndoContext, changes: readonly RouteChange[]): Promise<Facts> {
  const { db, companyId } = context;
  const routeIds = jsonList(changes.map((change) => change.id));
  const routes = await db.prepare(`SELECT r.id,r.route_date,r.deleted_at,u.username AS promoter_name,u.region_id,region.time_zone FROM routes r
    JOIN users u ON u.id=r.promoter_id LEFT JOIN regions region ON region.id=u.region_id AND region.company_id=u.company_id
    WHERE r.company_id=?1 AND r.id IN ${inList(2)}`).bind(companyId, routeIds).all<RouteRow>();
  const stopRows = await db.prepare(`SELECT id,route_id,pdv_id,order_index,removed_at FROM route_stops WHERE route_id IN ${inList(1)}`).bind(routeIds).all<StopRow>();
  const stops = new Map<string, StopRow[]>();
  for (const stop of stopRows.results) stops.set(stop.route_id, [...(stops.get(stop.route_id) ?? []), stop]);
  const visits = await db.prepare(`SELECT DISTINCT v.route_stop_id AS id FROM visits v JOIN route_stops rs ON rs.id=v.route_stop_id WHERE rs.route_id IN ${inList(1)}`)
    .bind(routeIds).all<{ id: string }>();
  const pdvs = await db.prepare(`SELECT id,region_id FROM pdvs WHERE company_id=?1 AND active=1 AND id IN ${inList(2)}`)
    .bind(companyId, jsonList(changes.flatMap((change) => change.before))).all<{ id: string; region_id: string | null }>();
  return {
    routes: new Map(routes.results.map((route) => [route.id, route])),
    stops,
    visited: new Set(visits.results.map((visit) => visit.id)),
    activePdvs: new Map(pdvs.results.map((pdv) => [pdv.id, pdv.region_id])),
  };
}

function undoRoute(context: UndoContext, plan: UndoPlan, change: RouteChange, facts: Facts): void {
  const { db, actorId, now } = context;
  const route = facts.routes.get(change.id);
  if (!route) { plan.skipped.push({ name: change.id, reason: GONE }); return; }
  const name = `Rota de ${route.promoter_name} em ${route.route_date.split("-").reverse().join("/")}`;
  const skip = (reason: string) => { plan.skipped.push({ name, reason }); };
  if (!route.time_zone || !isRouteDayEditable(route.route_date, route.time_zone, now)) return skip("dia já fechado");
  const stops = facts.stops.get(route.id) ?? [];
  if (route.deleted_at || !sameList(activePdvOrder(stops), change.after)) return skip("editada depois");

  const target = change.op === "create" ? [] : change.before;
  if (stops.some((stop) => !stop.removed_at && !target.includes(stop.pdv_id) && facts.visited.has(stop.id))) return skip("já tem Visita");
  if (change.op === "create") {
    plan.statements.push(...deletionStatements(db, route.id, actorId, DELETION_REASON));
    plan.deleted += 1;
    return;
  }
  // Cada PDV que volta precisa estar ativo e na Região do Promotor.
  const returning = target.filter((pdvId) => !change.after.includes(pdvId));
  if (returning.some((pdvId) => !facts.activePdvs.has(pdvId) || facts.activePdvs.get(pdvId) !== route.region_id)) return skip("um PDV da lista anterior está inativo ou fora da Região");
  plan.statements.push(...editStatements(db, route.id, actorId, stops, target, "import_undo"));
  if (change.wasDeleted) plan.statements.push(...deletionStatements(db, route.id, actorId, DELETION_REASON));
  plan.restored += 1;
}

export async function undoRoutes(context: UndoContext, plan: UndoPlan, changes: readonly RouteChange[]): Promise<void> {
  if (!changes.length) return;
  const facts = await loadFacts(context, changes);
  for (const change of changes) undoRoute(context, plan, change, facts);
}
