/**
 * Detalhe de uma Visita no painel (spec pendencias-e-paineis, ticket 12): informações gerais, marca de sequência e, para o Admin, a posição.
 * A posição só sai aqui, com a localização ligada na Empresa, e depois de gravado o registro de acesso ao Promotor daquela Visita.
 */
import { Hono, type Context } from "hono";
import { isCompanySwitchOn } from "./company-switches";
import { accessContext, recordLocationAccess } from "./gps-access";
import { SUPPORT_RESOLVER_NAME, supervisorRegion } from "./review-queue";
import { ANNULLED_FLAG_REASON } from "./visit-annul";
import { START_REVIEW_REASONS, type StartJustificationKind } from "./route-order";

export type VisitPosition = { latitude: number; longitude: number; accuracy: number | null };

export type VisitDetail = {
  id: string;
  status: string;
  promoter_name: string;
  pdv_name: string;
  clifor: string | null;
  started_at: string | null;
  completed_at: string | null;
  annulled_at: string | null;
  boxes_generated: number | null;
  incomplete_reason: string | null;
  sequence_justification: string | null;
  sequence_mark: StartJustificationKind | null;
  location: { start: VisitPosition | null; end: VisitPosition | null } | null;
  /** Só o Admin encerra, e só Visita em andamento (ticket 13). */
  can_force_close: boolean;
  /** Só o Admin anula, e só Visita encerrada e não anulada (ticket 14). */
  can_annul: boolean;
  annulment_reason: string | null;
  annulled_by_name: string | null;
};

/**
 * Coluna `sequence_mark` para consultas sobre `visits v`: a marca vem da pendência de revisão criada no início da Visita,
 * e continua depois de revisada.
 */
export const SEQUENCE_MARK_SQL = `(SELECT CASE f.reason WHEN '${START_REVIEW_REASONS.off_route}' THEN 'off_route' ELSE 'out_of_order' END
  FROM visit_review_flags f WHERE f.company_id=v.company_id AND f.visit_id=v.id
    AND f.reason IN ('${START_REVIEW_REASONS.out_of_order}','${START_REVIEW_REASONS.off_route}') LIMIT 1) AS sequence_mark`;

/** Coluna `annulled_by_name` para consultas sobre `visits v`: quem anulou, lido da marca de anulação. */
export const ANNULLED_BY_SQL = `(SELECT CASE WHEN f.resolved_support_session_id IS NOT NULL THEN '${SUPPORT_RESOLVER_NAME}' ELSE a.username END
  FROM visit_review_flags f LEFT JOIN users a ON a.id=f.resolved_by AND a.company_id=f.company_id
  WHERE f.company_id=v.company_id AND f.visit_id=v.id AND f.reason='${ANNULLED_FLAG_REASON}') AS annulled_by_name`;

export type VisitDetailEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
type VisitDetailActor = { id: string; company_id: string; role: string; support_master_id?: string | null };

export interface VisitDetailRouteDeps<E extends VisitDetailEnv> {
  requireUser: (c: Context<E>) => Promise<VisitDetailActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
}

type Row = Omit<VisitDetail, "location" | "can_force_close" | "can_annul"> & {
  promoter_id: string;
  region_id: string | null;
  start_latitude: number | null;
  start_longitude: number | null;
  start_accuracy: number | null;
  end_latitude: number | null;
  end_longitude: number | null;
  end_accuracy: number | null;
};

const PRIVATE = { "cache-control": "private, no-store" } as const;

const position = (latitude: number | null, longitude: number | null, accuracy: number | null): VisitPosition | null =>
  latitude === null || longitude === null ? null : { latitude, longitude, accuracy };

export function createVisitDetailRoutes<E extends VisitDetailEnv>(deps: VisitDetailRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);

  routes.get("/visits/:id", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const admin = isAdmin(actor.role);
    if (!admin && actor.role !== "supervisor") return c.json({ error: "Sem permissão" }, 403);
    const db = deps.operationDatabase(c);
    const row = await db.prepare(`SELECT v.id,v.status,v.promoter_id,v.started_at,v.completed_at,v.annulled_at,v.annulment_reason,v.boxes_generated,v.incomplete_reason,v.sequence_justification,
        ${ANNULLED_BY_SQL},
        v.start_latitude,v.start_longitude,v.start_accuracy,v.end_latitude,v.end_longitude,v.end_accuracy,
        u.username AS promoter_name,p.name AS pdv_name,p.clifor,COALESCE(j.region_id,u.region_id) AS region_id,
        ${SEQUENCE_MARK_SQL}
      FROM visits v JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id JOIN pdvs p ON p.id=v.pdv_id AND p.company_id=v.company_id
      LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
      WHERE v.id=?1 AND v.company_id=?2`).bind(c.req.param("id"), actor.company_id).first<Row>();
    if (!row) return c.json({ error: "Visita não encontrada" }, 404);
    if (!admin) {
      const regionId = await supervisorRegion(db, actor.id, actor.company_id);
      if (!regionId || regionId !== row.region_id) return c.json({ error: "Sem permissão" }, 403);
    }
    const {
      promoter_id: promoterId, region_id: _regionId,
      start_latitude, start_longitude, start_accuracy, end_latitude, end_longitude, end_accuracy,
      ...visit
    } = row;
    const start = position(start_latitude, start_longitude, start_accuracy);
    const end = position(end_latitude, end_longitude, end_accuracy);
    const showLocation = admin && (start !== null || end !== null) && await isCompanySwitchOn(db, actor.company_id, "location");
    // O registro vem antes da resposta: se ele falhar, a posição não sai.
    if (showLocation) {
      await recordLocationAccess(db, { companyId: actor.company_id, viewerId: actor.id, subjectIds: [promoterId], context: accessContext(actor.support_master_id) });
    }
    const canForceClose = admin && visit.status === "IN_PROGRESS" && !visit.annulled_at;
    const canAnnul = admin && (visit.status === "COMPLETED" || visit.status === "INCOMPLETE") && !visit.annulled_at;
    const detail: VisitDetail = { ...visit, location: showLocation ? { start, end } : null, can_force_close: canForceClose, can_annul: canAnnul };
    return c.json({ visit: detail }, 200, PRIVATE);
  });

  return routes;
}
