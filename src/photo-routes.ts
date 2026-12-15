/**
 * Rotas das fotos da Visita (ver ADR 0005/ticket 09 e ticket 08).
 *
 *  POST   /visits/:id/photos            Promotor dono da Visita em andamento; multipart (kind, checklistItemId, clientId, sha256?, capturedAt?, photo)
 *  GET    /visits/:id/photos            lista, checklist da versão fixada na Visita e contagem de removidas (Admin, Supervisor da Região, Promotor dono)
 *  GET    /visits/:id/photos/:photoId   bytes JPEG (mesmos perfis)
 *  DELETE /visits/:id/photos/:photoId   Promotor dono, só enquanto a Visita está em andamento
 *
 * Vive em arquivo próprio e recebe as funções de autenticação por injeção, para ficar fora do caminho de index.ts.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import {
  PHOTO_MAX_BYTES, PHOTO_REQUEST_OVERHEAD_BYTES, evaluatePhotoRules, formatMegabytes, isUuid, parsePhotoFields, sha256OfBytes, validatePhotoBytes,
  type PhotoErrorCode, type PhotoRejection,
} from "./photo-domain";
import { D1PhotoStorage, type PhotoStorage, type StoredPhoto } from "./photo-storage";
import { loadVisitChecklistAnswers } from "./checklist-answer-storage";
import { parseStoredChoices } from "./checklist-answer-domain";

export type PhotoEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type PhotoActor = { id: string; company_id: string; role: string };

export interface PhotoRouteDeps<E extends PhotoEnv> {
  requireUser: (c: Context<E>) => Promise<PhotoActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
  roleIsPromoter: (role: never) => boolean;
  /** Escolhe o armazenamento: R2 quando o bucket está ligado ao Worker, D1 caso contrário (e teto pequeno nos testes). */
  createStorage?: (db: D1Database, c: Context<E>) => PhotoStorage;
}

const PRIVATE_HEADERS = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } as const;

function fail(c: Context, status: PhotoRejection["status"], code: PhotoErrorCode, message: string) {
  return c.json({ error: message, code }, status, PRIVATE_HEADERS);
}

function failWith(c: Context, rejection: PhotoRejection) {
  return fail(c, rejection.status, rejection.code, rejection.message);
}

function publicPhoto(photo: StoredPhoto) {
  return { id: photo.id, kind: photo.kind, checklistItemId: photo.checklistItemId, byteSize: photo.byteSize, sha256: photo.sha256, capturedAt: photo.capturedAt, createdAt: photo.createdAt, clientId: photo.clientId };
}

type VisitRow = { id: string; promoter_id: string; status: string; checklist_version_id: string | null; region_id: string | null };

async function loadVisit(db: D1Database, companyId: string, visitId: string): Promise<VisitRow | null> {
  return db.prepare(`SELECT v.id AS id,v.promoter_id AS promoter_id,v.status AS status,v.checklist_version_id AS checklist_version_id,COALESCE(j.region_id,u.region_id) AS region_id
    FROM visits v JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
    LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
    WHERE v.id=?1 AND v.company_id=?2`).bind(visitId, companyId).first<VisitRow>();
}

export function createPhotoRoutes<E extends PhotoEnv>(deps: PhotoRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);
  const isPromoter = (role: string) => (deps.roleIsPromoter as (role: string) => boolean)(role);
  const storageFor = (db: D1Database, c: Context<E>) => deps.createStorage?.(db, c) ?? new D1PhotoStorage(db);

  /** Autoriza leitura da Visita: Admin da Empresa, Supervisor da própria Região, Promotor dono. Outros perfis não veem. */
  async function authorizeRead(c: Context<E>, db: D1Database, actor: PhotoActor, visitId: string) {
    if (!isAdmin(actor.role) && actor.role !== "supervisor" && !isPromoter(actor.role)) return { error: fail(c, 403, "forbidden", "Sem permissão.") };
    if (!isUuid(visitId)) return { error: fail(c, 404, "visit_not_found", "Visita não encontrada.") };
    const visit = await loadVisit(db, actor.company_id, visitId);
    if (!visit) return { error: fail(c, 404, "visit_not_found", "Visita não encontrada.") };
    if (isPromoter(actor.role) && visit.promoter_id !== actor.id) return { error: fail(c, 404, "visit_not_found", "Visita não encontrada.") };
    if (actor.role === "supervisor") {
      const region = await db.prepare("SELECT region_id FROM users WHERE id=?1 AND company_id=?2 AND active=1").bind(actor.id, actor.company_id).first<{ region_id: string | null }>();
      if (!region?.region_id || region.region_id !== visit.region_id) return { error: fail(c, 404, "visit_not_found", "Visita não encontrada.") };
    }
    return { visit };
  }

  routes.post("/visits/:id/photos", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return fail(c, 401, "unauthenticated", "Sua sessão expirou. Entre de novo; a foto continua guardada neste aparelho.");
    if (!isPromoter(actor.role)) return fail(c, 403, "forbidden", "Somente Promotores enviam fotos da Visita.");
    const declaredLength = Number(c.req.header("content-length") ?? 0);
    if (Number.isFinite(declaredLength) && declaredLength > PHOTO_MAX_BYTES + PHOTO_REQUEST_OVERHEAD_BYTES) {
      return fail(c, 413, "too_large", "A foto é grande demais para enviar. Tire a foto de novo.");
    }
    const db = deps.operationDatabase(c);
    const visitId = c.req.param("id");
    const visit = isUuid(visitId) ? await loadVisit(db, actor.company_id, visitId) : null;
    if (!visit || visit.promoter_id !== actor.id) return fail(c, 404, "visit_not_found", "Visita não encontrada.");
    if (visit.status !== "IN_PROGRESS") return fail(c, 409, "visit_closed", "Esta Visita já foi encerrada; não é possível enviar fotos.");

    let form: FormData;
    try { form = await c.req.formData(); } catch { return fail(c, 400, "invalid_request", "Envie a foto como formulário multipart."); }
    const file = form.get("photo");
    if (!file || typeof file === "string") return fail(c, 400, "invalid_request", "A foto não veio na requisição.");
    const parsed = parsePhotoFields({ kind: form.get("kind"), checklistItemId: form.get("checklistItemId"), clientId: form.get("clientId"), capturedAt: form.get("capturedAt"), sha256: form.get("sha256") });
    if (!parsed.ok) return failWith(c, parsed.rejection);
    const fields = parsed.value;
    if (file.size > PHOTO_MAX_BYTES) return fail(c, 413, "too_large", `A foto tem ${formatMegabytes(file.size)} MB e o limite é ${formatMegabytes(PHOTO_MAX_BYTES)} MB. Tire a foto de novo.`);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const invalid = validatePhotoBytes(bytes);
    if (invalid) return failWith(c, invalid);
    const sha256 = await sha256OfBytes(bytes);
    if (fields.declaredSha256 && fields.declaredSha256 !== sha256) return fail(c, 422, "hash_mismatch", "A foto chegou alterada ou corrompida. Tente enviar de novo.");

    const storage = storageFor(db, c);
    // Reenvio da mesma foto (mesmo clientId) devolve o resultado original, mesmo que o item já esteja no limite.
    const existing = await storage.findByClientId(actor.company_id, visit.id, fields.clientId);
    if (existing) {
      return existing.sha256 === sha256
        ? c.json({ photo: publicPhoto(existing), replay: true }, 200, PRIVATE_HEADERS)
        : fail(c, 409, "client_conflict", "Este identificador já foi usado por outra foto. Tire a foto de novo.");
    }

    let item: { active: boolean; maxPhotos: number; acceptsPhotos: boolean } | null = null;
    if (fields.kind === "checklist" && visit.checklist_version_id) {
      const row = await db.prepare("SELECT active,max_photos,answer_type,photo_required FROM checklist_items WHERE id=?1 AND company_id=?2 AND checklist_version_id=?3")
        .bind(fields.checklistItemId, actor.company_id, visit.checklist_version_id).first<{ active: number; max_photos: number | null; answer_type: string; photo_required: number }>();
      item = row ? { active: Boolean(row.active), maxPhotos: Number(row.max_photos ?? 1), acceptsPhotos: row.answer_type === "photo" || Boolean(row.photo_required) } : null;
    }
    const [facadeCount, itemPhotoCount, usage] = await Promise.all([
      storage.count(actor.company_id, visit.id, { kind: "facade" }),
      fields.checklistItemId ? storage.count(actor.company_id, visit.id, { kind: "checklist", checklistItemId: fields.checklistItemId }) : Promise.resolve(0),
      storage.usage(actor.company_id),
    ]);
    const rejection = evaluatePhotoRules({
      kind: fields.kind, hasChecklist: Boolean(visit.checklist_version_id), item, facadeCount, itemPhotoCount,
      usedBytes: usage.usedBytes, incomingBytes: bytes.length, capBytes: usage.capBytes,
    });
    if (rejection) return failWith(c, rejection);

    const result = await storage.save({
      companyId: actor.company_id, visitId: visit.id, kind: fields.kind, checklistItemId: fields.checklistItemId,
      maxForTarget: fields.kind === "facade" ? 1 : item?.maxPhotos ?? 1, clientId: fields.clientId, sha256, bytes, capturedAtClient: fields.capturedAtClient,
    });
    switch (result.status) {
      case "saved": return c.json({ photo: publicPhoto(result.photo), replay: false }, 201, PRIVATE_HEADERS);
      case "replay": return c.json({ photo: publicPhoto(result.photo), replay: true }, 200, PRIVATE_HEADERS);
      case "client_conflict": return fail(c, 409, "client_conflict", "Este identificador já foi usado por outra foto. Tire a foto de novo.");
      case "duplicate_content": return fail(c, 409, "duplicate_photo", "Esta mesma foto já foi enviada nesta Visita. Tire uma foto nova.");
      case "rejected":
        if (result.reason === "visit_closed") return fail(c, 409, "visit_closed", "Esta Visita já foi encerrada; não é possível enviar fotos.");
        if (result.reason === "storage_full") return fail(c, 507, "storage_full", "O armazenamento de fotos desta Empresa está cheio. Avise o Admin; a foto não foi enviada e continua neste aparelho.");
        return fail(c, 409, "max_photos", "Este item já recebeu o máximo de fotos.");
    }
  });

  routes.get("/visits/:id/photos", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return fail(c, 401, "unauthenticated", "Não autenticado.");
    const db = deps.operationDatabase(c);
    const access = await authorizeRead(c, db, actor, c.req.param("id"));
    if (access.error) return access.error;
    const visit = access.visit;
    const storage = storageFor(db, c);
    const [photos, expired, removed, version, answers] = await Promise.all([
      storage.list(actor.company_id, visit.id),
      storage.listExpired(actor.company_id, visit.id),
      db.prepare("SELECT COUNT(*) AS n FROM visit_photos WHERE company_id=?1 AND visit_id=?2 AND removed_at IS NOT NULL").bind(actor.company_id, visit.id).first<{ n: number }>(),
      visit.checklist_version_id
        ? db.prepare("SELECT id,version_number FROM checklist_versions WHERE id=?1 AND company_id=?2").bind(visit.checklist_version_id, actor.company_id).first<{ id: string; version_number: number }>()
        : Promise.resolve(null),
      loadVisitChecklistAnswers(db, actor.company_id, visit.id),
    ]);
    const items = version
      ? (await db.prepare(`SELECT id,position,label,answer_type,required,min_photos,max_photos,choices_json,photo_required,active FROM checklist_items
          WHERE company_id=?1 AND checklist_version_id=?2 ORDER BY position`).bind(actor.company_id, version.id).all<{ choices_json: string | null } & Record<string, unknown>>()).results
        .map(({ choices_json: choicesJson, ...item }) => ({ ...item, choices: parseStoredChoices(choicesJson) ?? null }))
      : [];
    return c.json({
      visit: { id: visit.id, status: visit.status },
      checklist: version ? { id: version.id, version: version.version_number, items } : null,
      photos: photos.map(publicPhoto),
      answers,
      expiredPhotos: expired,
      removedCount: Number(removed?.n ?? 0),
    }, 200, PRIVATE_HEADERS);
  });

  routes.get("/visits/:id/photos/:photoId", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return fail(c, 401, "unauthenticated", "Não autenticado.");
    const db = deps.operationDatabase(c);
    const access = await authorizeRead(c, db, actor, c.req.param("id"));
    if (access.error) return access.error;
    const photoId = c.req.param("photoId");
    const result = isUuid(photoId) ? await storageFor(db, c).read(actor.company_id, access.visit.id, photoId) : ({ status: "missing" } as const);
    if (result.status === "missing") return fail(c, 404, "photo_not_found", "Foto não encontrada.");
    if (result.status === "expired") return fail(c, 410, "photo_expired", "Foto expirada: as fotos são guardadas por 12 meses.");
    if (result.status === "corrupt") {
      console.error(JSON.stringify({ error: "visit_photo_corrupt", visit: access.visit.id, photo: photoId }));
      return fail(c, 500, "photo_corrupt", "A foto está corrompida no armazenamento.");
    }
    return new Response(result.bytes, {
      headers: {
        "content-type": "image/jpeg", "content-disposition": `inline; filename="foto-${result.photo.id}.jpg"`, "content-length": String(result.bytes.length),
        "content-security-policy": "default-src 'none'; sandbox", ...PRIVATE_HEADERS,
      },
    });
  });

  routes.delete("/visits/:id/photos/:photoId", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return fail(c, 401, "unauthenticated", "Sua sessão expirou. Entre de novo.");
    if (!isPromoter(actor.role)) return fail(c, 403, "forbidden", "Somente o Promotor da Visita remove as próprias fotos.");
    const db = deps.operationDatabase(c);
    const visitId = c.req.param("id");
    const photoId = c.req.param("photoId");
    const visit = isUuid(visitId) ? await loadVisit(db, actor.company_id, visitId) : null;
    if (!visit || visit.promoter_id !== actor.id || !isUuid(photoId)) return fail(c, 404, "photo_not_found", "Foto não encontrada.");
    if (visit.status !== "IN_PROGRESS") return fail(c, 409, "visit_closed", "A Visita já foi encerrada; as fotos não podem mais ser removidas.");
    const removed = await storageFor(db, c).remove(actor.company_id, visit.id, photoId);
    return removed ? c.json({ ok: true }, 200, PRIVATE_HEADERS) : fail(c, 404, "photo_not_found", "Foto não encontrada ou já removida.");
  });

  return routes;
}
