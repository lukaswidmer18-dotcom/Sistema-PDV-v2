/**
 * Admin encerra Visita esquecida (spec pendencias-e-paineis, ticket 13; tickets v2/08 item 5 e v2/09 item 1). A Visita fica incompleta,
 * entra na revisão só do Admin e guarda no histórico quem encerrou. O que o Promotor fez antes deste instante continua valendo (late-closure).
 */
import { Hono, type Context } from "hono";
import { ADMIN_CLOSED_FLAG_REASON, ADMIN_FORCE_CLOSE_SOURCE } from "./late-closure";
import { readJsonObject } from "./json-body";
import { toDbTimestamp } from "./scheduled-time";
import { localDateInTimeZone } from "./visit-domain";

export const FORCE_CLOSE_REASON_MIN = 5;
export const FORCE_CLOSE_REASON_MAX = 500;
export const FORCE_CLOSE_REASON_PREFIX = "Encerrada pelo Admin: ";

type ForceCloseActor = { id: string; companyId: string; supportMasterId?: string | null };
type OpenVisit = { status: string; started_at: string; local_date: string | null; zone: string | null };

export type ForceCloseOutcome = { ok: true } | { ok: false; status: 404 | 409; error: string };

const NOT_OPEN = { ok: false, status: 409, error: "Esta Visita não está mais em andamento" } as const;

export async function forceCloseVisit(db: D1Database, input: { visitId: string; actor: ForceCloseActor; reason: string; now: Date }): Promise<ForceCloseOutcome> {
  const { actor, visitId } = input;
  const visit = await db.prepare(`SELECT v.status,v.started_at,v.local_date,COALESCE(v.time_zone,j.time_zone,rg.time_zone) AS zone
      FROM visits v
      LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
      LEFT JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
      LEFT JOIN regions rg ON rg.id=u.region_id AND rg.company_id=v.company_id
      WHERE v.id=?1 AND v.company_id=?2`).bind(visitId, actor.companyId).first<OpenVisit>();
  if (!visit) return { ok: false, status: 404, error: "Visita não encontrada" };
  if (visit.status !== "IN_PROGRESS") return NOT_OPEN;
  const closedAt = toDbTimestamp(input.now);
  const localDate = visit.local_date ?? (visit.zone ? localDateInTimeZone(visit.started_at, visit.zone) : null);
  const reason = `${FORCE_CLOSE_REASON_PREFIX}${input.reason}`;
  const payload = JSON.stringify({
    source: ADMIN_FORCE_CLOSE_SOURCE,
    actorId: actor.id,
    reason: input.reason,
    ...(actor.supportMasterId ? { supportMasterId: actor.supportMasterId } : {}),
  });
  // O lote vale por inteiro ou não vale. O evento depende da marca desta chamada: num pedido repetido no mesmo segundo, a marca
  // já existe (uma por Visita e motivo), a desta chamada não entra e o evento também não.
  const flagId = crypto.randomUUID();
  const closedByThisCall = "EXISTS (SELECT 1 FROM visits WHERE id=?3 AND company_id=?2 AND status='INCOMPLETE' AND completed_at=?4 AND incomplete_reason=?5)";
  const results = await db.batch([
    db.prepare(`UPDATE visits SET status='INCOMPLETE',completed_at=?1,incomplete_reason=?2,local_date=COALESCE(local_date,?3)
      WHERE id=?4 AND company_id=?5 AND status='IN_PROGRESS'`).bind(closedAt, reason, localDate, visitId, actor.companyId),
    db.prepare(`INSERT OR IGNORE INTO visit_review_flags (id,company_id,visit_id,reason,audience)
      SELECT ?1,?2,?3,'${ADMIN_CLOSED_FLAG_REASON}','ADMIN' WHERE ${closedByThisCall}`)
      .bind(flagId, actor.companyId, visitId, closedAt, reason),
    db.prepare(`INSERT INTO visit_events (id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json)
      SELECT ?1,?2,?3,COALESCE((SELECT MAX(sequence_number)+1 FROM visit_events WHERE company_id=?2 AND visit_id=?3),1),'visit_incomplete',?4,1,?5
      WHERE EXISTS (SELECT 1 FROM visit_review_flags WHERE id=?6 AND company_id=?2 AND visit_id=?3)`)
      .bind(crypto.randomUUID(), actor.companyId, visitId, input.now.toISOString(), payload, flagId),
  ]);
  return Number(results[0]?.meta?.changes ?? 0) === 1 ? { ok: true } : NOT_OPEN;
}

export type ForceCloseEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
type RouteActor = { id: string; company_id: string; role: string; support_master_id?: string | null };

export interface ForceCloseRouteDeps<E extends ForceCloseEnv> {
  requireUser: (c: Context<E>) => Promise<RouteActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
}

export function createVisitForceCloseRoutes<E extends ForceCloseEnv>(deps: ForceCloseRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();

  routes.post("/visits/:id/force-close", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!(deps.roleIsAdmin as (role: string) => boolean)(actor.role)) return c.json({ error: "Sem permissão" }, 403);
    const body = await readJsonObject<{ reason?: unknown }>(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400);
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (reason.length < FORCE_CLOSE_REASON_MIN || reason.length > FORCE_CLOSE_REASON_MAX) {
      return c.json({ error: `Informe um motivo de ${FORCE_CLOSE_REASON_MIN} a ${FORCE_CLOSE_REASON_MAX} caracteres` }, 400);
    }
    const outcome = await forceCloseVisit(deps.operationDatabase(c), {
      visitId: c.req.param("id"),
      actor: { id: actor.id, companyId: actor.company_id, supportMasterId: actor.support_master_id },
      reason,
      now: new Date(),
    });
    return outcome.ok ? c.json({ ok: true, status: "INCOMPLETE" }) : c.json({ error: outcome.error }, outcome.status);
  });

  return routes;
}
