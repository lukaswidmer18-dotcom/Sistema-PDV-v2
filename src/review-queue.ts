export type ReviewState = "pending" | "resolved";
export type ReviewViewer = "ADMIN" | "SUPERVISOR";
export const REVIEW_PAGE_SIZE = 20;
export const SUPPORT_RESOLVER_NAME = "Suporte Primor";

type ReviewActor = { id: string; role: string; companyId: string; supportSessionId?: string | null };

/** Região atual do Supervisor ativo. `null` quando ele não tem Região (nada a revisar). */
export async function supervisorRegion(db: D1Database, userId: string, companyId: string): Promise<string | null> {
  const row = await db.prepare("SELECT region_id FROM users WHERE id=?1 AND company_id=?2 AND active=1").bind(userId, companyId).first<{ region_id: string | null }>();
  return row?.region_id ?? null;
}

/**
 * Fila de revisão. O Admin vê as pendências ADMIN e BOTH; o Supervisor, SUPERVISOR e BOTH da Região dele.
 * Pendência BOTH decidida pelo Supervisor continua na lista "Revisadas" do Admin, com quem decidiu (`reviewer_role`).
 * Decisão feita numa sessão de suporte aparece como "Suporte Primor", não como o primeiro Admin.
 */
export async function listReviewFlags(db: D1Database, options: { companyId: string; viewer: ReviewViewer; state: ReviewState; page: number; regionId?: string; pageSize?: number }) {
  const size = options.pageSize ?? REVIEW_PAGE_SIZE;
  const resolved = options.state === "resolved";
  const values: unknown[] = [options.companyId, resolved ? 0 : 1];
  const audience = options.viewer === "SUPERVISOR" ? "AND f.audience IN ('SUPERVISOR','BOTH')" : "AND f.audience IN ('ADMIN','BOTH')";
  let region = "";
  if (options.regionId) { values.push(options.regionId); region = `AND COALESCE(j.region_id,u.region_id)=?${values.length}`; }
  values.push((options.page - 1) * size);
  const order = resolved ? "f.resolved_at DESC,f.id DESC" : "f.created_at DESC,f.id DESC";
  const rows = await db.prepare(`SELECT f.id,f.reason,f.audience,f.created_at,f.active,f.resolved_at,f.resolution_note,
    v.id AS visit_id,v.status AS visit_status,v.incomplete_reason,v.sequence_justification,
    u.username AS promoter_name,p.name AS pdv_name,p.clifor,
    CASE WHEN f.resolved_support_session_id IS NOT NULL THEN '${SUPPORT_RESOLVER_NAME}' ELSE reviewer.username END AS reviewer_name,
    CASE WHEN f.resolved_support_session_id IS NOT NULL THEN 'support' ELSE reviewer.role END AS reviewer_role
    FROM visit_review_flags f JOIN visits v ON v.id=f.visit_id AND v.company_id=f.company_id
    JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
    JOIN pdvs p ON p.id=v.pdv_id AND p.company_id=v.company_id
    LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
    LEFT JOIN users reviewer ON reviewer.id=f.resolved_by AND reviewer.company_id=f.company_id
    WHERE f.company_id=?1 AND f.active=?2 ${audience} ${region}
    ORDER BY ${order} LIMIT ${Math.trunc(size) + 1} OFFSET ?${values.length}`).bind(...values).all();
  return { items: rows.results.slice(0, size), page: options.page, hasMore: rows.results.length > size };
}

export type ResolveOutcome = { ok: true } | { ok: false; status: 403 | 404 | 409; error: string };

/** Registra a decisão. Valida a audiência e, para o Supervisor, a Região da Visita; só grava pendência ainda aberta. */
export async function resolveReviewFlag(db: D1Database, input: { flagId: string; actor: ReviewActor; note: string }): Promise<ResolveOutcome> {
  const { actor } = input;
  const flag = await db.prepare(`SELECT f.id,f.audience,COALESCE(j.region_id,u.region_id) AS region_id
    FROM visit_review_flags f JOIN visits v ON v.id=f.visit_id AND v.company_id=f.company_id
    JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
    LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
    WHERE f.id=?1 AND f.company_id=?2 AND f.active=1`).bind(input.flagId, actor.companyId).first<{ id: string; audience: string; region_id: string | null }>();
  if (!flag) return { ok: false, status: 404, error: "Pendência não encontrada ou já resolvida" };
  if (actor.role === "supervisor") {
    const region = await supervisorRegion(db, actor.id, actor.companyId);
    if (!region || region !== flag.region_id || !["SUPERVISOR", "BOTH"].includes(flag.audience)) return { ok: false, status: 403, error: "Sem permissão" };
  } else if (!["ADMIN", "BOTH"].includes(flag.audience)) return { ok: false, status: 403, error: "Sem permissão" };
  const result = await db.prepare(`UPDATE visit_review_flags SET active=0,resolved_at=datetime('now'),resolved_by=?1,resolution_note=?2,resolved_support_session_id=?3
    WHERE id=?4 AND company_id=?5 AND active=1`).bind(actor.id, input.note, actor.supportSessionId ?? null, flag.id, actor.companyId).run();
  if (Number(result.meta.changes ?? 0) !== 1) return { ok: false, status: 409, error: "A pendência mudou durante a revisão" };
  return { ok: true };
}
