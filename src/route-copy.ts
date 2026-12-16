/**
 * Copiar Rota (spec rotas-nota-e-importacao, ticket 04): copia as entradas e a ordem da Rota de um dia ou de uma semana de um Promotor para
 * outras datas e/ou outro Promotor, numa operação só no servidor, e devolve o que criou, o que pulou e por quê.
 *
 * Regras: só de hoje em diante no dia local da Região do Promotor de destino; PDV desativado ou de outra Região fica de fora com aviso;
 * Rota que ficaria vazia não nasce; destino que já tem entradas ativas é pulado, nunca sobrescrito; Dia sem Rota é pulado. Cada Rota criada
 * nasce com revisão de origem `copy` (intenção do Admin: vira exceção da Repetição) e é uma `batch()` própria, então uma falha no meio
 * não desfaz as anteriores, mas o resumo diz quais foram.
 */
import { selectIn } from "./import-plan";
import { undeleteStatement } from "./route-deletion";
import { dayOffDatesFor } from "./route-day-off";
import { editStatements, isRouteDayEditable, revisionStatement, MAX_ROUTE_STOPS, type EditableStop } from "./route-revisions";
import { addDays } from "./route-repetition-domain";
import { localDateInTimeZone } from "./visit-domain";
import { COPY_MAX_AHEAD_DAYS, shiftedDate, sourceDays, type CopyInput } from "./route-copy-domain";

export type CopySkipCode = "route_day_closed" | "too_far_ahead" | "day_off" | "source_empty" | "destination_busy" | "duplicate_target" | "no_valid_pdv" | "failed";
export type CopyWarningCode = "pdv_inactive" | "pdv_other_region" | "pdv_in_other_route" | "pdv_over_limit";

export type CopyCreated = { routeId: string; routeDate: string; sourceDate: string; pdvCount: number };
export type CopySkip = { code: CopySkipCode; message: string; sourceDate: string; routeDate: string | null };
export type CopyWarning = { code: CopyWarningCode; message: string; sourceDate: string; routeDate: string; pdvName: string };
export type CopySummary = { sourcePromoterName: string; targetPromoterName: string; created: CopyCreated[]; skipped: CopySkip[]; warnings: CopyWarning[] };
export type CopyRefusal = { ok: false; status: 404 | 409; code: string; error: string };

type PromoterRow = { id: string; username: string; region_id: string | null; active: number; time_zone: string | null; region_active: number | null };
type SourceStop = { route_id: string; pdv_id: string; pdv_name: string; pdv_active: number; pdv_region_id: string | null };
type DestinationRoute = { id: string; route_date: string; deleted_at: string | null; stop_count: number };

const formatDay = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;

async function loadPromoter(db: D1Database, companyId: string, promoterId: string): Promise<PromoterRow | null> {
  return db.prepare(`SELECT u.id,u.username,u.region_id,u.active,region.time_zone,region.active AS region_active FROM users u
    LEFT JOIN regions region ON region.id=u.region_id AND region.company_id=u.company_id
    WHERE u.id=?1 AND u.company_id=?2 AND u.role IN ('promotor','promotor_terceiro')`).bind(promoterId, companyId).first<PromoterRow>();
}

/** Copia e devolve o resumo. Recusa só o que impede o pedido todo (Promotor inexistente, sem Região); o resto vira "pulada" no resumo. */
export async function copyRoutes(db: D1Database, companyId: string, actorId: string, input: CopyInput, now: Date): Promise<{ ok: true; summary: CopySummary } | CopyRefusal> {
  const source = await loadPromoter(db, companyId, input.promoterId);
  if (!source) return { ok: false, status: 404, code: "not_found", error: "Promotor de origem não encontrado" };
  const target = await loadPromoter(db, companyId, input.targetPromoterId);
  if (!target || !target.active) return { ok: false, status: 404, code: "not_found", error: "Promotor de destino não encontrado" };
  if (!target.region_id || !target.time_zone || !target.region_active) return { ok: false, status: 409, code: "promoter_without_region", error: "O Promotor de destino está sem Região ativa: sem Região não há dia local nem PDVs válidos" };

  const days = sourceDays(input.startDate, input.endDate);
  const sourceRoutes = (await db.prepare("SELECT id,route_date FROM routes WHERE company_id=?1 AND promoter_id=?2 AND deleted_at IS NULL AND route_date BETWEEN ?3 AND ?4")
    .bind(companyId, source.id, input.startDate, input.endDate).all<{ id: string; route_date: string }>()).results;
  const stops = await selectIn<SourceStop>(db, (marks) => `SELECT rs.route_id,rs.pdv_id,p.name AS pdv_name,p.active AS pdv_active,p.region_id AS pdv_region_id
    FROM route_stops rs JOIN pdvs p ON p.id=rs.pdv_id AND p.company_id=?1 WHERE rs.removed_at IS NULL AND rs.route_id IN (${marks}) ORDER BY rs.route_id,rs.order_index`, [companyId], sourceRoutes.map((route) => route.id));
  const stopsByRoute = new Map<string, SourceStop[]>();
  for (const stop of stops) stopsByRoute.set(stop.route_id, [...(stopsByRoute.get(stop.route_id) ?? []), stop]);
  const routeOfDay = new Map(sourceRoutes.map((route) => [route.route_date, route.id]));

  const today = localDateInTimeZone(now, target.time_zone) ?? now.toISOString().slice(0, 10);
  const farthest = addDays(today, COPY_MAX_AHEAD_DAYS);
  const destinationDates = input.targetStartDates.flatMap((start) => days.map((day) => shiftedDate(day, input.startDate, start))).sort();
  // Só se lê o que cai de hoje a um ano à frente: o que está fora é pulado antes de olhar o banco, e datas absurdas não viram varredura enorme.
  const lo = destinationDates[0] > today ? destinationDates[0] : today;
  const hi = (destinationDates.at(-1) as string) < farthest ? (destinationDates.at(-1) as string) : farthest;
  const readable = lo <= hi;
  // "Entradas ativas" são as que o app e a revisão enxergam: parada de PDV desativado não torna o destino ocupado.
  const existing = readable ? (await db.prepare(`SELECT r.id,r.route_date,r.deleted_at,
      (SELECT COUNT(*) FROM route_stops rs JOIN pdvs p ON p.id=rs.pdv_id WHERE rs.route_id=r.id AND rs.removed_at IS NULL AND p.active=1) AS stop_count
    FROM routes r WHERE r.company_id=?1 AND r.promoter_id=?2 AND r.route_date BETWEEN ?3 AND ?4`).bind(companyId, target.id, lo, hi).all<DestinationRoute>()).results : [];
  const existingByDate = new Map(existing.map((route) => [route.route_date, route]));
  const daysOff = readable ? await dayOffDatesFor(db, companyId, { id: target.id, region_id: target.region_id }, lo, hi) : new Set<string>();

  const keptPdvIds = [...new Set(stops.filter((stop) => stop.pdv_active === 1 && stop.pdv_region_id === target.region_id).map((stop) => stop.pdv_id))];
  const elsewhere = await selectIn<{ route_date: string; pdv_id: string; username: string }>(db, (marks) => `SELECT r.route_date,rs.pdv_id,u.username FROM route_stops rs
      JOIN routes r ON r.id=rs.route_id JOIN users u ON u.id=r.promoter_id AND u.company_id=r.company_id
      WHERE r.company_id=?1 AND r.promoter_id<>?2 AND r.deleted_at IS NULL AND rs.removed_at IS NULL AND r.route_date BETWEEN ?3 AND ?4 AND rs.pdv_id IN (${marks})`,
    [companyId, target.id, lo, hi], readable ? keptPdvIds : []);
  const elsewhereKey = new Map(elsewhere.map((row) => [`${row.route_date}|${row.pdv_id}`, row.username]));

  const summary: CopySummary = { sourcePromoterName: source.username, targetPromoterName: target.username, created: [], skipped: [], warnings: [] };
  const claimed = new Set<string>();
  const skip = (code: CopySkipCode, message: string, sourceDate: string, routeDate: string | null) => { summary.skipped.push({ code, message, sourceDate, routeDate }); };

  // Dia da origem sem Rota é dito uma vez só, não uma vez por destino. Depois, cada data de destino é um bloco: a primeira a tentar uma data a ocupa, deu certo ou não.
  const stopsOfDay = new Map(days.map((day) => [day, stopsByRoute.get(routeOfDay.get(day) ?? "") ?? []]));
  for (const day of days) if (!stopsOfDay.get(day)?.length) skip("source_empty", `${formatDay(day)}: ${source.username} não tem Rota com PDVs nesse dia`, day, null);
  for (const start of input.targetStartDates) {
    for (const day of days) {
      const sourceStops = stopsOfDay.get(day) ?? [];
      if (!sourceStops.length) continue;
      const routeDate = shiftedDate(day, input.startDate, start);
      const label = formatDay(routeDate);
      if (claimed.has(routeDate)) { skip("duplicate_target", `${label}: outra cópia deste mesmo pedido já tratou esta data`, day, routeDate); continue; }
      claimed.add(routeDate);
      if (!isRouteDayEditable(routeDate, target.time_zone, now)) { skip("route_day_closed", `${label}: dia fechado, só se copia de hoje em diante`, day, routeDate); continue; }
      if (routeDate > farthest) { skip("too_far_ahead", `${label}: mais de um ano à frente`, day, routeDate); continue; }
      if (daysOff.has(routeDate)) { skip("day_off", `${label}: ${target.username} está em Dia sem Rota`, day, routeDate); continue; }
      const current = existingByDate.get(routeDate);
      if (current && Number(current.stop_count) > 0) { skip("destination_busy", `${label}: ${target.username} já tem Rota com PDVs nesse dia, nada foi sobrescrito`, day, routeDate); continue; }
      const kept: SourceStop[] = [];
      // Avisos desta Rota só entram no resumo se ela for criada: uma Rota que falhou não deve deixar aviso de PDV "que ficou de fora".
      const warnings: CopyWarning[] = [];
      for (const stop of sourceStops) {
        if (stop.pdv_active !== 1) warnings.push({ code: "pdv_inactive", message: `${label}: ${stop.pdv_name} está desativado e ficou de fora`, sourceDate: day, routeDate, pdvName: stop.pdv_name });
        else if (stop.pdv_region_id !== target.region_id) warnings.push({ code: "pdv_other_region", message: `${label}: ${stop.pdv_name} não é da Região de ${target.username} e ficou de fora`, sourceDate: day, routeDate, pdvName: stop.pdv_name });
        else kept.push(stop);
      }
      if (!kept.length) { summary.warnings.push(...warnings); skip("no_valid_pdv", `${label}: nenhum PDV da origem vale para ${target.username}, a Rota não foi criada`, day, routeDate); continue; }
      const pdvIds = kept.slice(0, MAX_ROUTE_STOPS).map((stop) => stop.pdv_id);
      if (kept.length > MAX_ROUTE_STOPS) warnings.push({ code: "pdv_over_limit", message: `${label}: a Rota aceita no máximo ${MAX_ROUTE_STOPS} PDVs, ${kept.length - MAX_ROUTE_STOPS} ficaram de fora`, sourceDate: day, routeDate, pdvName: "" });
      const note = `Copiada da Rota de ${source.username} de ${formatDay(day)}`;
      try {
        let routeId: string;
        if (current) {
          // Rota que já existiu e ficou sem entradas (apagada ou esvaziada): volta pela mesma linha, e a trilha de revisões continua.
          routeId = current.id;
          const parked = (await db.prepare("SELECT rs.id,rs.pdv_id,rs.order_index,rs.removed_at,p.active AS pdv_active FROM route_stops rs JOIN pdvs p ON p.id=rs.pdv_id WHERE rs.route_id=?1").bind(routeId).all<EditableStop & { pdv_active: number }>()).results;
          // Relido agora, logo antes de gravar: se outra aba montou a Rota desde a leitura do início, nada é sobrescrito.
          if (parked.some((stop) => !stop.removed_at && stop.pdv_active === 1)) { skip("destination_busy", `${label}: ${target.username} já tem Rota com PDVs nesse dia, nada foi sobrescrito`, day, routeDate); continue; }
          await db.batch([...(current.deleted_at ? [undeleteStatement(db, routeId)] : []), ...editStatements(db, routeId, actorId, parked, pdvIds, "copy", actorId, note)]);
        } else {
          routeId = crypto.randomUUID();
          await db.batch([
            db.prepare("INSERT INTO routes (id,company_id,promoter_id,route_date,created_by) VALUES (?1,?2,?3,?4,?5)").bind(routeId, companyId, target.id, routeDate, actorId),
            ...pdvIds.map((pdvId, index) => db.prepare("INSERT INTO route_stops (id,route_id,pdv_id,order_index) VALUES (?1,?2,?3,?4)").bind(crypto.randomUUID(), routeId, pdvId, index + 1)),
            revisionStatement(db, routeId, "copy", actorId, note),
          ]);
        }
        summary.warnings.push(...warnings);
        summary.created.push({ routeId, routeDate, sourceDate: day, pdvCount: pdvIds.length });
        for (const stop of kept) {
          const other = elsewhereKey.get(`${routeDate}|${stop.pdv_id}`);
          if (other) summary.warnings.push({ code: "pdv_in_other_route", message: `${label}: ${stop.pdv_name} também está na Rota de ${other} nesse dia`, sourceDate: day, routeDate, pdvName: stop.pdv_name });
        }
      } catch (error) {
        // Disputa com outra gravação na mesma data (UNIQUE do Promotor e dia) ou falha do banco: esta Rota não foi criada e o resumo diz qual.
        console.error("Falha ao copiar Rota", error instanceof Error ? error.message : "erro desconhecido");
        skip("failed", `${label}: não foi possível criar esta Rota, confira o dia`, day, routeDate);
      }
    }
  }
  return { ok: true, summary };
}
