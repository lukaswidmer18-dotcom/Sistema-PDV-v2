/**
 * Plano de Rotas (ticket 27, item 9): cada par Promotor + data do arquivo substitui a lista inteira daquela Rota.
 * Rota com erro em qualquer linha não é gravada (gravar só parte das linhas trocaria a Rota por uma lista incompleta).
 * A substituição nunca apaga: a parada que sai é marcada como removida (mesmo mecanismo da edição à mão) e Visita nunca é tocada.
 */
import { codeKey, parseCalendarDate } from "./import-domain";
import { emptyPlan, insertStatements, selectIn, type Plan, type PlanLog, type PlanInput } from "./import-plan";
import { personNameKey, normalizePersonName } from "./import-plan-promoters";
import { localDateInTimeZone } from "./visit-domain";
import { revisionStatement } from "./route-revisions";
import { undeleteStatement } from "./route-deletion";

const PARK_OFFSET = 1_000_000;
const MAX_ORDER = 9999;

type PromoterRef = { id: string; username_key: string; active: number; region_id: string | null; time_zone: string | null; region_active: number | null };
type PdvRef = { id: string; clifor: string; name: string; active: number; region_id: string | null };
type RouteRef = { id: string; promoter_id: string; route_date: string; deleted_at: string | null };
type StopRef = { id: string; route_id: string; pdv_id: string; order_index: number; removed_at: string | null };
type Candidate = { line: number; promoter: PromoterRef; date: string; pdv: PdvRef; order: number | null };
type Group = { promoter: PromoterRef; date: string; items: Candidate[] };

export async function planRoutes({ db, companyId, actor, rows, now, log }: PlanInput): Promise<Plan> {
  const plan = emptyPlan();
  const promoterRows = await db.prepare(`SELECT u.id AS id,u.username_key AS username_key,u.active AS active,u.region_id AS region_id,r.time_zone AS time_zone,r.active AS region_active
    FROM users u LEFT JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id WHERE u.company_id=?1 AND u.role IN ('promotor','promotor_terceiro')`).bind(companyId).all<PromoterRef>();
  const promoters = new Map(promoterRows.results.map((promoter) => [promoter.username_key, promoter]));
  const pdvRows = await db.prepare("SELECT id,clifor,name,active,region_id FROM pdvs WHERE company_id=?1 ORDER BY created_at,id").bind(companyId).all<PdvRef>();
  const pdvs = new Map<string, PdvRef>();
  for (const pdv of pdvRows.results) if (!pdvs.has(codeKey(pdv.clifor))) pdvs.set(codeKey(pdv.clifor), pdv);

  const groups = new Map<string, Group>();
  const failedGroups = new Set<string>();
  const groupOfLine = new Map<number, string>();
  for (const row of rows) {
    const { promotor, data, clifor, ordem } = row.cells;
    const fail = (column: string, message: string, value?: string) => log.error(row.line, column, message, value);
    const promoter = promotor ? promoters.get(personNameKey(normalizePersonName(promotor))) : undefined;
    const date = parseCalendarDate(data);
    // Erros de forma são conferidos antes; o grupo só nasce se a linha tem Promotor e data legíveis.
    if (!promotor) { fail("Promotor", "Informe o Promotor (login)"); continue; }
    if (!promoter || !promoter.active) { fail("Promotor", `Promotor "${promotor}" não existe ou está inativo: importe os Promotores antes ou corrija o login`, promotor); continue; }
    if (!date) { fail("Data", "Data inválida: use dd/mm/aaaa ou aaaa-mm-dd", data); continue; }
    const key = `${promoter.id}\u0000${date}`;
    groupOfLine.set(row.line, key);
    let problem = false;
    const mark = (column: string, message: string, value?: string) => { fail(column, message, value); problem = true; };
    if (!promoter.region_id || !promoter.region_active || !promoter.time_zone) mark("Promotor", `Promotor "${promotor}" não tem Região ativa`, promotor);
    else if (date < (localDateInTimeZone(now, promoter.time_zone) ?? "0000-00-00")) mark("Data", "Dia fechado: a Rota só vale de hoje em diante, no dia local da Região do Promotor", data);
    let order: number | null = null;
    if (ordem) {
      if (!/^\d+$/.test(ordem) || Number(ordem) < 1 || Number(ordem) > MAX_ORDER) mark("Ordem", `Ordem inválida: use um número inteiro de 1 a ${MAX_ORDER}`, ordem);
      else order = Number(ordem);
    }
    const pdv = clifor ? pdvs.get(codeKey(clifor)) : undefined;
    if (!clifor) mark("Clifor", "Informe o Clifor do PDV");
    else if (!pdv) mark("Clifor", `PDV com Clifor "${clifor}" não existe: importe os PDVs antes ou corrija o Clifor`, clifor);
    else if (!pdv.active) mark("Clifor", `PDV "${clifor}" está inativo`, clifor);
    else if (!pdv.region_id || pdv.region_id !== promoter.region_id) mark("Clifor", `PDV "${clifor}" está fora da Região do Promotor`, clifor);
    const group = groups.get(key) ?? { promoter, date, items: [] };
    if (!problem && pdv) group.items.push({ line: row.line, promoter, date, pdv, order });
    groups.set(key, group);
    if (problem) failedGroups.add(key);
  }

  validateGroups(groups, failedGroups, log);
  const valid = [...groups.entries()].filter(([key]) => !failedGroups.has(key)).map(([, group]) => group);
  if (valid.length) await applyGroups(db, companyId, actor.id, valid, plan, log, failedGroups, new Map(pdvRows.results.map((pdv) => [pdv.id, pdv])));
  // Uma linha com erro derruba a Rota inteira: as outras linhas dela ficam de fora, com o motivo.
  for (const [line, key] of groupOfLine) if (failedGroups.has(key) && !log.hasError(line)) log.error(line, null, "Rota não gravada porque outra linha da mesma Rota (Promotor e data) tem erro: corrija e reenvie");
  return plan;
}

function validateGroups(groups: Map<string, Group>, failed: Set<string>, log: PlanLog): void {
  for (const [key, group] of groups) {
    const byPdv = new Map<string, number[]>();
    for (const item of group.items) byPdv.set(item.pdv.id, [...(byPdv.get(item.pdv.id) ?? []), item.line]);
    for (const lines of byPdv.values()) {
      if (lines.length < 2) continue;
      failed.add(key);
      for (const line of lines) log.error(line, "Clifor", `PDV repetido na mesma Rota (linhas ${lines.join(", ")})`);
    }
    const withOrder = group.items.filter((item) => item.order !== null);
    if (withOrder.length && withOrder.length !== group.items.length) {
      failed.add(key);
      for (const item of group.items) log.error(item.line, "Ordem", "Preencha a Ordem em todas as linhas desta Rota ou em nenhuma");
    } else if (withOrder.length) {
      const seen = new Map<number, number[]>();
      for (const item of withOrder) seen.set(item.order as number, [...(seen.get(item.order as number) ?? []), item.line]);
      for (const lines of seen.values()) {
        if (lines.length < 2) continue;
        failed.add(key);
        for (const line of lines) log.error(line, "Ordem", `Ordem repetida na mesma Rota (linhas ${lines.join(", ")})`);
      }
    }
  }
}

async function applyGroups(db: D1Database, companyId: string, actorId: string, valid: Group[], plan: Plan, log: PlanLog, failed: Set<string>, pdvById: ReadonlyMap<string, PdvRef>): Promise<void> {
  const promoterIds = valid.map((group) => group.promoter.id);
  const dates = new Set(valid.map((group) => group.date));
  const routes = (await selectIn<RouteRef>(db, (marks) => `SELECT id,promoter_id,route_date,deleted_at FROM routes WHERE company_id=? AND promoter_id IN (${marks})`, [companyId], promoterIds)).filter((route) => dates.has(route.route_date));
  const routeByKey = new Map(routes.map((route) => [`${route.promoter_id}\u0000${route.route_date}`, route]));
  const stops = await selectIn<StopRef>(db, (marks) => `SELECT id,route_id,pdv_id,order_index,removed_at FROM route_stops WHERE route_id IN (${marks})`, [], routes.map((route) => route.id));
  const stopsByRoute = new Map<string, StopRef[]>();
  for (const stop of stops) stopsByRoute.set(stop.route_id, [...(stopsByRoute.get(stop.route_id) ?? []), stop]);
  const ordered = (group: Group) => [...group.items].sort((left, right) => (left.order ?? 0) - (right.order ?? 0) || left.line - right.line);

  // Quem sairia da Rota e já tem Visita não pode sair.
  const leaving = valid.flatMap((group) => {
    const route = routeByKey.get(`${group.promoter.id}\u0000${group.date}`);
    const wanted = new Set(group.items.map((item) => item.pdv.id));
    return (route ? stopsByRoute.get(route.id) ?? [] : []).filter((stop) => !stop.removed_at && !wanted.has(stop.pdv_id)).map((stop) => stop.id);
  });
  const visited = new Set((await selectIn<{ route_stop_id: string }>(db, (marks) => `SELECT DISTINCT route_stop_id FROM visits WHERE route_stop_id IN (${marks})`, [], leaving)).map((visit) => visit.route_stop_id));

  const otherRoutes = await selectIn<{ pdv_id: string; route_date: string; promoter_id: string }>(db, (marks) => `SELECT rs.pdv_id AS pdv_id,r.route_date AS route_date,r.promoter_id AS promoter_id
    FROM route_stops rs JOIN routes r ON r.id=rs.route_id WHERE r.company_id=? AND rs.removed_at IS NULL AND rs.pdv_id IN (${marks})`, [companyId], valid.flatMap((group) => group.items.map((item) => item.pdv.id)));

  let created = 0; let replaced = 0; let unchanged = 0;
  for (const group of valid) {
    const key = `${group.promoter.id}\u0000${group.date}`;
    const route = routeByKey.get(key);
    const items = ordered(group);
    const own = route ? stopsByRoute.get(route.id) ?? [] : [];
    const active = own.filter((stop) => !stop.removed_at).sort((left, right) => left.order_index - right.order_index);
    const removedByPdv = new Map(own.filter((stop) => stop.removed_at).map((stop) => [stop.pdv_id, stop]));
    const wanted = new Set(items.map((item) => item.pdv.id));
    let blocked = false;
    for (const stop of active) {
      if (!wanted.has(stop.pdv_id) && visited.has(stop.id)) {
        const clifor = pdvById.get(stop.pdv_id)?.clifor ?? "";
        for (const item of items) log.error(item.line, null, `A Rota já tem Visita no PDV ${clifor}, que não pode sair dela: mantenha esse PDV na lista`);
        blocked = true;
        break;
      }
    }
    if (blocked) { failed.add(key); continue; }
    for (const item of items) {
      const elsewhere = otherRoutes.some((other) => other.pdv_id === item.pdv.id && other.route_date === group.date && other.promoter_id !== group.promoter.id);
      if (elsewhere) log.warn(item.line, "Clifor", `PDV "${item.pdv.clifor}" já está na Rota de outro Promotor neste dia: grava mesmo assim`);
    }
    if (!route) {
      const routeId = crypto.randomUUID();
      plan.statements.push(db.prepare("INSERT INTO routes (id,company_id,promoter_id,route_date,created_by) VALUES (?1,?2,?3,?4,?5)").bind(routeId, companyId, group.promoter.id, group.date, actorId));
      plan.statements.push(...insertStatements(db, "route_stops", ["id", "route_id", "pdv_id", "order_index"], items.map((item, index) => [crypto.randomUUID(), routeId, item.pdv.id, index + 1])));
      plan.statements.push(revisionStatement(db, routeId, "import", actorId));
      plan.changes.push({ entity: "route", op: "create", id: routeId, before: [], after: items.map((item) => item.pdv.id), wasDeleted: false });
      items.forEach((item) => log.mark(item.line, "create"));
      created += 1;
      continue;
    }
    if (active.length === items.length && active.every((stop, index) => stop.pdv_id === items[index].pdv.id)) {
      items.forEach((item) => log.mark(item.line, "unchanged"));
      unchanged += 1;
      continue;
    }
    // A Rota apagada volta a existir quando a planilha a traz de novo: a mesma linha, com a trilha de revisões que já tinha.
    if (route.deleted_at) plan.statements.push(undeleteStatement(db, route.id));
    plan.statements.push(db.prepare("UPDATE route_stops SET order_index=order_index+?2 WHERE route_id=?1 AND removed_at IS NULL").bind(route.id, PARK_OFFSET));
    for (const stop of active.filter((candidate) => !wanted.has(candidate.pdv_id))) {
      plan.statements.push(db.prepare(`UPDATE route_stops SET removed_at=datetime('now'),removed_by=?2,removal_reason='import_replace',removed_order_index=order_index-?3,order_index=-(rowid+?3)
        WHERE id=?1 AND removed_at IS NULL`).bind(stop.id, actorId, PARK_OFFSET));
    }
    const keptByPdv = new Map(active.map((stop) => [stop.pdv_id, stop]));
    const fresh: unknown[][] = [];
    items.forEach((item, index) => {
      const kept = keptByPdv.get(item.pdv.id);
      const returning = removedByPdv.get(item.pdv.id);
      if (kept) plan.statements.push(db.prepare("UPDATE route_stops SET order_index=?1 WHERE id=?2").bind(index + 1, kept.id));
      // O PDV que já saiu desta Rota volta pela mesma linha (reativada), com as Visitas que ela já tinha.
      else if (returning) plan.statements.push(db.prepare("UPDATE route_stops SET removed_at=NULL,removed_by=NULL,removal_reason=NULL,removed_order_index=NULL,order_index=?1 WHERE id=?2 AND removed_at IS NOT NULL").bind(index + 1, returning.id));
      else fresh.push([crypto.randomUUID(), route.id, item.pdv.id, index + 1]);
    });
    plan.statements.push(...insertStatements(db, "route_stops", ["id", "route_id", "pdv_id", "order_index"], fresh));
    plan.statements.push(revisionStatement(db, route.id, "import", actorId));
    plan.changes.push({ entity: "route", op: "update", id: route.id, before: active.map((stop) => stop.pdv_id), after: items.map((item) => item.pdv.id), wasDeleted: Boolean(route.deleted_at) });
    items.forEach((item) => log.mark(item.line, "update"));
    replaced += 1;
  }
  plan.extra = { routesCreated: created, routesReplaced: replaced, routesUnchanged: unchanged };
}
