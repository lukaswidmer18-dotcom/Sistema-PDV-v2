/**
 * Dados do dossiê de uma Visita (spec pendencias-e-paineis, ticket 09), para o Admin e para o Supervisor na Região dele.
 * Fotos e nota vêm das rotas próprias (`/photos` e `/score`). Gerar o dossiê é ver a posição individual: o registro de
 * acesso é gravado antes de a posição sair.
 */
import { Hono, type Context } from "hono";
import { isCompanySwitchOn } from "./company-switches";
import { accessContext, recordLocationAccess } from "./gps-access";
import { haversineMeters } from "./gps-points";
import { SUPPORT_RESOLVER_NAME, supervisorRegion } from "./review-queue";
import type { DossierPoint, DossierReading, DossierTrailEntry, VisitDossier } from "./visit-dossier-model";
import { ANNULLED_BY_SQL, SEQUENCE_MARK_SQL } from "./visit-detail-routes";

export type VisitDossierEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
type VisitDossierActor = { id: string; company_id: string; company_name: string; username: string; role: string; support_master_id?: string | null };

export interface VisitDossierRouteDeps<E extends VisitDossierEnv> {
  requireUser: (c: Context<E>) => Promise<VisitDossierActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
}

type Row = Omit<VisitDossier["visit"], "sequenceMark" | "annulledByName"> & {
  promoterId: string;
  regionId: string | null;
  regionName: string | null;
  expired: number;
  pdvLatitude: number | null;
  pdvLongitude: number | null;
  startLatitude: number | null;
  startLongitude: number | null;
  startAccuracy: number | null;
  endLatitude: number | null;
  endLongitude: number | null;
  endAccuracy: number | null;
};

const PRIVATE = { "cache-control": "private, no-store" } as const;

const point = (latitude: number | null, longitude: number | null): DossierPoint | null =>
  latitude === null || longitude === null ? null : { latitude, longitude };

const reading = (latitude: number | null, longitude: number | null, accuracy: number | null): DossierReading | null =>
  latitude === null || longitude === null ? null : { latitude, longitude, accuracy };

const distance = (from: DossierPoint | null, to: DossierPoint | null): number | null =>
  from && to ? haversineMeters([from.latitude, from.longitude], [to.latitude, to.longitude]) : null;

/** O Supervisor não recebe as marcas que são só do Admin. */
async function loadTrail(db: D1Database, companyId: string, visitId: string, admin: boolean): Promise<DossierTrailEntry[]> {
  const audience = admin ? "" : "AND f.audience IN ('SUPERVISOR','BOTH')";
  const rows = await db.prepare(`SELECT f.reason,f.created_at AS createdAt,f.resolved_at AS resolvedAt,f.resolution_note AS note,
      CASE WHEN f.resolved_support_session_id IS NOT NULL THEN '${SUPPORT_RESOLVER_NAME}' ELSE a.username END AS resolvedByName
    FROM visit_review_flags f LEFT JOIN users a ON a.id=f.resolved_by AND a.company_id=f.company_id
    WHERE f.company_id=?1 AND f.visit_id=?2 ${audience}
    ORDER BY f.created_at,f.reason`).bind(companyId, visitId).all<DossierTrailEntry>();
  return rows.results;
}

export function createVisitDossierRoutes<E extends VisitDossierEnv>(deps: VisitDossierRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);

  routes.get("/visits/:id/dossier", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const admin = isAdmin(actor.role);
    if (!admin && actor.role !== "supervisor") return c.json({ error: "Sem permissão" }, 403);
    const db = deps.operationDatabase(c);
    const row = await db.prepare(`SELECT v.id,v.status,v.promoter_id AS promoterId,v.started_at AS startedAt,v.completed_at AS completedAt,
        v.boxes_generated AS boxesGenerated,v.incomplete_reason AS incompleteReason,v.sequence_justification AS sequenceJustification,
        v.annulled_at AS annulledAt,v.annulment_reason AS annulmentReason,${ANNULLED_BY_SQL},
        COALESCE(julianday(v.started_at) < julianday('now','-12 months'),0) AS expired,
        v.start_latitude AS startLatitude,v.start_longitude AS startLongitude,v.start_accuracy AS startAccuracy,
        v.end_latitude AS endLatitude,v.end_longitude AS endLongitude,v.end_accuracy AS endAccuracy,
        u.username AS promoterName,p.name AS pdvName,p.clifor,p.address,p.city,p.state,p.latitude AS pdvLatitude,p.longitude AS pdvLongitude,
        COALESCE(j.region_id,u.region_id) AS regionId,r.name AS regionName,
        ${SEQUENCE_MARK_SQL}
      FROM visits v JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id JOIN pdvs p ON p.id=v.pdv_id AND p.company_id=v.company_id
      LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
      LEFT JOIN regions r ON r.id=COALESCE(j.region_id,u.region_id) AND r.company_id=v.company_id
      WHERE v.id=?1 AND v.company_id=?2`).bind(c.req.param("id"), actor.company_id)
      .first<Row & { sequence_mark: VisitDossier["visit"]["sequenceMark"]; annulled_by_name: string | null }>();
    if (!row) return c.json({ error: "Visita não encontrada" }, 404);
    if (!admin) {
      const regionId = await supervisorRegion(db, actor.id, actor.company_id);
      if (!regionId || regionId !== row.regionId) return c.json({ error: "Sem permissão" }, 403);
    }
    const {
      promoterId, regionId: _regionId, regionName, expired, pdvLatitude, pdvLongitude,
      startLatitude, startLongitude, startAccuracy, endLatitude, endLongitude, endAccuracy,
      sequence_mark: sequenceMark, annulled_by_name: annulledByName, ...visit
    } = row;

    const start = reading(startLatitude, startLongitude, startAccuracy);
    const end = reading(endLatitude, endLongitude, endAccuracy);
    const locationNote: VisitDossier["locationNote"] = expired
      ? "expired"
      : !(await isCompanySwitchOn(db, actor.company_id, "location"))
        ? "disabled"
        : start || end ? null : "none";
    let location: VisitDossier["location"] = null;
    if (locationNote === null) {
      // O registro vem antes da resposta: se ele falhar, a posição não sai.
      await recordLocationAccess(db, { companyId: actor.company_id, viewerId: actor.id, subjectIds: [promoterId], context: accessContext(actor.support_master_id) });
      const pdv = point(pdvLatitude, pdvLongitude);
      location = { pdv, start, end, startDistanceMeters: distance(pdv, start), endDistanceMeters: distance(pdv, end) };
    }

    const dossier: VisitDossier = {
      companyName: actor.company_name,
      regionName,
      generatedAt: new Date().toISOString(),
      generatedBy: actor.username,
      expired: Boolean(expired),
      visit: { ...visit, sequenceMark, annulledByName },
      location,
      locationNote,
      trail: await loadTrail(db, actor.company_id, visit.id, admin),
    };
    return c.json({ dossier }, 200, PRIVATE);
  });

  return routes;
}
