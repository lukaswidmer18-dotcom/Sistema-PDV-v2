/**
 * Versão do pacote de campo (spec fila-offline, tarefa 06, parte 2).
 *
 * Cada download do pacote grava o que o servidor entregou: a revisão de cada Rota de hoje em diante, o Checklist vigente e os dias sem Rota.
 * A Visita guarda o id desse pacote, e "fora da rota" é decidido pela revisão que o aparelho tinha, não pela mais nova baixada depois
 * (o Promotor que passou o dia sem sinal não vira "fora da rota" porque o Admin mexeu na Rota no meio do dia).
 */
import type { RouteStopForOrder } from "./route-order";

export type PackageRoute = { routeId: string; routeDate: string; revisionId: string };

export type FieldPackageRecord = {
  id: string;
  localDate: string;
  routes: PackageRoute[];
  dayOffDates: string[];
  checklistVersionId: string | null;
};

/** Registros de pacote sem Visita que os cite e mais velhos que isto são apagados a cada novo download do mesmo Promotor. */
export const PACKAGE_RECORD_RETENTION_DAYS = 14;

type DeliveredRouteRow = { route_id: string; route_date: string; revision_id: string };

/**
 * Revisão mais nova de cada Rota de hoje em diante entregue a este Aparelho. Rode DEPOIS de `deliveryStatement` e leia só o que ele registrou:
 * o filtro pelo Aparelho impede que a entrega de outro aparelho, mais nova, entre no registro deste pacote.
 */
export async function latestDeliveredRoutes(db: D1Database, companyId: string, promoterId: string, fromDate: string, throughDate: string, deviceHash: string | null): Promise<PackageRoute[]> {
  const rows = await db.prepare(`SELECT r.id AS route_id,r.route_date,d.revision_id
    FROM route_revision_deliveries d JOIN routes r ON r.id=d.route_id JOIN route_revisions x ON x.id=d.revision_id
    WHERE r.company_id=?1 AND r.promoter_id=?2 AND r.route_date BETWEEN ?3 AND ?4 AND r.deleted_at IS NULL
      AND d.promoter_id=?2 AND COALESCE(d.device_hash,'')=COALESCE(?5,'')
      AND x.revision_number=(SELECT MAX(y.revision_number) FROM route_revision_deliveries e JOIN route_revisions y ON y.id=e.revision_id
        WHERE e.route_id=r.id AND e.promoter_id=?2 AND COALESCE(e.device_hash,'')=COALESCE(?5,''))
    ORDER BY r.route_date`).bind(companyId, promoterId, fromDate, throughDate, deviceHash).all<DeliveredRouteRow>();
  return rows.results.map((row) => ({ routeId: row.route_id, routeDate: row.route_date, revisionId: row.revision_id }));
}

type RecordInput = {
  companyId: string; promoterId: string; deviceHash: string | null; localDate: string;
  routes: readonly PackageRoute[]; dayOffDates: readonly string[]; checklistVersionId: string | null;
};

/** Grava a versão do pacote entregue e apaga as antigas, sem Visita, deste Promotor. Devolve o id que o aparelho guarda. */
export async function recordFieldPackage(db: D1Database, input: RecordInput): Promise<string> {
  const id = crypto.randomUUID();
  await db.batch([
    db.prepare(`INSERT INTO field_packages (id,company_id,promoter_id,device_hash,local_date,routes_json,day_off_dates_json,checklist_version_id)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8)`)
      .bind(id, input.companyId, input.promoterId, input.deviceHash, input.localDate, JSON.stringify(input.routes), JSON.stringify(input.dayOffDates), input.checklistVersionId),
    db.prepare(`DELETE FROM field_packages WHERE company_id=?1 AND promoter_id=?2 AND id<>?3
      AND generated_at<datetime('now','-' || ?4 || ' days')
      AND NOT EXISTS (SELECT 1 FROM visits v WHERE v.package_id=field_packages.id)`)
      .bind(input.companyId, input.promoterId, id, PACKAGE_RECORD_RETENTION_DAYS),
  ]);
  return id;
}

type PackageRow = { id: string; local_date: string; routes_json: string; day_off_dates_json: string; checklist_version_id: string | null };

function parseList<T>(text: string): T[] {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
}

/** O pacote que este Promotor baixou; `null` quando o id não existe ou é de outro Promotor ou Empresa (nunca devolve o de outro). */
export async function loadFieldPackage(db: D1Database, companyId: string, promoterId: string, packageId: string): Promise<FieldPackageRecord | null> {
  const row = await db.prepare("SELECT id,local_date,routes_json,day_off_dates_json,checklist_version_id FROM field_packages WHERE id=?1 AND company_id=?2 AND promoter_id=?3")
    .bind(packageId, companyId, promoterId).first<PackageRow>();
  if (!row) return null;
  return { id: row.id, localDate: row.local_date, routes: parseList<PackageRoute>(row.routes_json), dayOffDates: parseList<string>(row.day_off_dates_json), checklistVersionId: row.checklist_version_id };
}

type StopRow = { route_stop_id: string; pdv_id: string; pdv_name: string; completed: number };

export type PackageStops = { routeId: string | null; revisionId: string | null; stops: RouteStopForOrder[] };

/** O pacote leva as Rotas do dia do download e do seguinte; fora disso ele não diz nada sobre a Rota (um pacote velho não vira "tudo fora da rota"). */
export function packageCoversDate(pack: Pick<FieldPackageRecord, "localDate">, routeDate: string): boolean {
  const next = new Date(Date.parse(`${pack.localDate}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return routeDate >= pack.localDate && routeDate <= next;
}

/**
 * Paradas da Rota do dia como o pacote as levou: a lista da revisão que ele registrou, na ordem dela. Inclui PDV que o Admin retirou depois e a Rota
 * apagada depois (a parada segue existindo). Pacote sem Rota naquele dia (ou dia sem Rota) dá lista vazia: qualquer PDV é "fora da rota".
 * `null` quando o pacote é de um dia que não cobre `routeDate`: quem chama cai na regra sem pacote.
 */
export async function loadPackageStops(db: D1Database, companyId: string, pack: FieldPackageRecord, routeDate: string): Promise<PackageStops | null> {
  if (!packageCoversDate(pack, routeDate)) return null;
  const route = pack.routes.find((entry) => entry.routeDate === routeDate);
  if (!route) return { routeId: null, revisionId: null, stops: [] };
  const rows = await db.prepare(`SELECT rs.id AS route_stop_id,rs.pdv_id,p.name AS pdv_name,
      EXISTS (SELECT 1 FROM visits v WHERE v.route_stop_id=rs.id AND v.status='COMPLETED' AND v.annulled_at IS NULL) AS completed
    FROM route_revisions rv JOIN json_each(rv.stops_json) je
    JOIN route_stops rs ON rs.route_id=rv.route_id AND rs.pdv_id=je.value
    JOIN pdvs p ON p.id=rs.pdv_id AND p.company_id=?1
    WHERE rv.id=?2 AND rv.route_id=?3 ORDER BY je.key`).bind(companyId, route.revisionId, route.routeId).all<StopRow>();
  return {
    routeId: route.routeId,
    revisionId: route.revisionId,
    stops: rows.results.map((row) => ({ routeStopId: row.route_stop_id, pdvId: row.pdv_id, pdvName: row.pdv_name, completed: row.completed === 1 })),
  };
}
