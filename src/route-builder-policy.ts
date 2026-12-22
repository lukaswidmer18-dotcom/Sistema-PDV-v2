/**
 * Quem monta Rotas (ticket 05, decisão de 22/12/2026).
 *
 * O Admin da casa monta sempre. O Admin terceiro só monta, edita e apaga Rota se o Admin da casa liberou (política
 * `third_party_admin_routes`, migration 0051). Sem linha vale bloqueado. Ver Rotas e o histórico continua aberto aos dois.
 * Todo SQL é parametrizado e filtrado por `company_id`.
 */

export const THIRD_PARTY_ROUTES_POLICY = "third_party_admin_routes";
export const ROUTE_BUILDING_BLOCKED_CODE = "route_building_blocked";
export const ROUTE_BUILDING_BLOCKED_MESSAGE = "O Admin da Empresa não liberou o Admin terceiro para montar Rotas";

export type RouteBuilderActor = { role: string; company_id: string };
export type RouteBuildRefusal = { error: string; code?: typeof ROUTE_BUILDING_BLOCKED_CODE };

export async function isThirdPartyRouteBuildingOn(db: D1Database, companyId: string): Promise<boolean> {
  const row = await db.prepare("SELECT enabled FROM company_policies WHERE company_id=?1 AND policy_key=?2")
    .bind(companyId, THIRD_PARTY_ROUTES_POLICY).first<{ enabled: number }>();
  return row?.enabled === 1;
}

/** Grava a política. Só o Admin da casa chama isto. Devolve o valor anterior, para dizer se algo mudou. */
export async function setThirdPartyRouteBuilding(db: D1Database, companyId: string, enabled: boolean, updatedBy: string): Promise<{ previous: boolean }> {
  const previous = await isThirdPartyRouteBuildingOn(db, companyId);
  await db.prepare(`INSERT INTO company_policies (company_id,policy_key,enabled,updated_by,updated_at) VALUES (?1,?2,?3,?4,datetime('now'))
    ON CONFLICT(company_id,policy_key) DO UPDATE SET enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
    .bind(companyId, THIRD_PARTY_ROUTES_POLICY, enabled ? 1 : 0, updatedBy).run();
  return { previous };
}

/**
 * Porta única das chamadas que alteram Rota. Devolve `null` quando o usuário pode montar Rota, ou o corpo da recusa (403).
 * Admin da casa passa; Admin terceiro passa só com a política liberada; os demais perfis recebem o "Sem permissão" de sempre.
 */
export async function routeBuildRefusal(db: D1Database, actor: RouteBuilderActor): Promise<RouteBuildRefusal | null> {
  if (actor.role === "admin") return null;
  if (actor.role !== "admin_terceiro") return { error: "Sem permissão" };
  if (await isThirdPartyRouteBuildingOn(db, actor.company_id)) return null;
  return { error: ROUTE_BUILDING_BLOCKED_MESSAGE, code: ROUTE_BUILDING_BLOCKED_CODE };
}
