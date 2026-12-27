/**
 * Admin anula Visita encerrada (spec pendencias-e-paineis, ticket 14; tickets v2/05, v2/09 e v2/12 item 18). A Visita fica guardada,
 * sai de notas, Cobertura e relatórios, e o Promotor lê o motivo. As pendências abertas são decididas e fica a linha "annulled" na
 * revisão, já decidida: é a trilha de quem anulou, inclusive numa sessão de suporte, e o banco não deixa reescrevê-la.
 */
import { Hono, type Context } from "hono";
import { readJsonObject } from "./json-body";
import { toDbTimestamp } from "./scheduled-time";

export const ANNUL_REASON_MIN = 5;
export const ANNUL_REASON_MAX = 500;
export const ANNULLED_FLAG_REASON = "annulled";

type AnnulActor = { id: string; companyId: string; supportSessionId?: string | null };

export type AnnulOutcome = { ok: true } | { ok: false; status: 404 | 409; error: string };

const NOT_ANNULLABLE = { ok: false, status: 409, error: "Só dá para anular Visita encerrada e ainda não anulada" } as const;

export async function annulVisit(db: D1Database, input: { visitId: string; actor: AnnulActor; reason: string; now: Date }): Promise<AnnulOutcome> {
  const { actor, visitId, reason } = input;
  const visit = await db.prepare("SELECT status,annulled_at FROM visits WHERE id=?1 AND company_id=?2")
    .bind(visitId, actor.companyId).first<{ status: string; annulled_at: string | null }>();
  if (!visit) return { ok: false, status: 404, error: "Visita não encontrada" };
  const annulledAt = toDbTimestamp(input.now);
  const note = `Visita anulada: ${reason}`;
  const supportSessionId = actor.supportSessionId ?? null;
  // A linha da anulação é única por Visita: num pedido repetido ela não entra de novo, e sem a desta chamada nenhuma pendência é decidida.
  const trailId = crypto.randomUUID();
  const results = await db.batch([
    db.prepare(`UPDATE visits SET annulled_at=?1,annulled_by=?2,annulment_reason=?3
      WHERE id=?4 AND company_id=?5 AND annulled_at IS NULL AND status IN ('COMPLETED','INCOMPLETE')`)
      .bind(annulledAt, actor.id, reason, visitId, actor.companyId),
    db.prepare(`INSERT OR IGNORE INTO visit_review_flags (id,company_id,visit_id,reason,audience,active,resolved_at,resolved_by,resolution_note,resolved_support_session_id)
      SELECT ?1,?2,?3,'${ANNULLED_FLAG_REASON}','ADMIN',0,?4,?5,?6,?7
      WHERE EXISTS (SELECT 1 FROM visits WHERE id=?3 AND company_id=?2 AND annulled_at=?4 AND annulled_by=?5 AND annulment_reason=?8)`)
      .bind(trailId, actor.companyId, visitId, annulledAt, actor.id, note, supportSessionId, reason),
    db.prepare(`UPDATE visit_review_flags SET active=0,resolved_at=?1,resolved_by=?2,resolution_note=?3,resolved_support_session_id=?4
      WHERE company_id=?5 AND visit_id=?6 AND active=1 AND EXISTS (SELECT 1 FROM visit_review_flags WHERE id=?7)`)
      .bind(annulledAt, actor.id, note, supportSessionId, actor.companyId, visitId, trailId),
  ]);
  return Number(results[0]?.meta?.changes ?? 0) === 1 ? { ok: true } : NOT_ANNULLABLE;
}

export type AnnulEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
type RouteActor = { id: string; company_id: string; role: string; support_session_id?: string | null };

export interface AnnulRouteDeps<E extends AnnulEnv> {
  requireUser: (c: Context<E>) => Promise<RouteActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
}

export function createVisitAnnulRoutes<E extends AnnulEnv>(deps: AnnulRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();

  routes.post("/visits/:id/annul", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!(deps.roleIsAdmin as (role: string) => boolean)(actor.role)) return c.json({ error: "Sem permissão" }, 403);
    const body = await readJsonObject<{ reason?: unknown }>(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400);
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (reason.length < ANNUL_REASON_MIN || reason.length > ANNUL_REASON_MAX) {
      return c.json({ error: `Informe um motivo de ${ANNUL_REASON_MIN} a ${ANNUL_REASON_MAX} caracteres` }, 400);
    }
    const outcome = await annulVisit(deps.operationDatabase(c), {
      visitId: c.req.param("id"),
      actor: { id: actor.id, companyId: actor.company_id, supportSessionId: actor.support_session_id },
      reason,
      now: new Date(),
    });
    return outcome.ok ? c.json({ ok: true }) : c.json({ error: outcome.error }, outcome.status);
  });

  return routes;
}
