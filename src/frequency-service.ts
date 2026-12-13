import { DEFAULT_FREQUENCY, PDV_CLASSES, evaluatePdvFrequency, normalizePdvClass, sortByOverdue, type FrequencyResult, type FrequencySettings, type PdvClass } from "./visit-frequency";
import { localDateInTimeZone } from "./visit-domain";

/** Última Visita completa e não anulada do PDV, de qualquer Promotor, dentro ou fora da Rota (ticket 13, item 2). */
const LAST_COMPLETED = `(SELECT MAX(COALESCE(v.local_date,substr(v.started_at,1,10))) FROM visits v
  WHERE v.company_id=p.company_id AND v.pdv_id=p.id AND v.status='COMPLETED' AND v.annulled_at IS NULL)`;
const LAST_COMPLETED_PROMOTER = `(SELECT v.promoter_id FROM visits v WHERE v.company_id=p.company_id AND v.pdv_id=p.id AND v.status='COMPLETED' AND v.annulled_at IS NULL
  ORDER BY COALESCE(v.local_date,substr(v.started_at,1,10)) DESC,v.started_at DESC LIMIT 1)`;

type PdvRow = { id: string; name: string; clifor: string; pdv_class: string | null; region_id: string | null; region_name: string | null; time_zone: string | null; created_at: string; activated_at: string | null; last_completed: string | null };

export type FrequencyPdv = FrequencyResult & { id: string; name: string; clifor: string; regionId: string | null; regionName: string | null };
export type FrequencyFilters = { regionId?: string; pdvClass?: PdvClass; promoterId?: string; promoterToday?: string };
export type ClassCounts = Record<PdvClass, { active: number; overdue: number }>;

export async function loadFrequencySettings(db: D1Database, companyId: string): Promise<{ settings: FrequencySettings; custom: boolean; updatedAt: string | null }> {
  const row = await db.prepare("SELECT class_a_days,class_b_days,class_c_days,updated_at FROM frequency_settings WHERE company_id=?1")
    .bind(companyId).first<{ class_a_days: number; class_b_days: number; class_c_days: number; updated_at: string }>();
  if (!row) return { settings: DEFAULT_FREQUENCY, custom: false, updatedAt: null };
  return { settings: { A: row.class_a_days, B: row.class_b_days, C: row.class_c_days }, custom: true, updatedAt: row.updated_at };
}

export async function saveFrequencySettings(db: D1Database, companyId: string, settings: FrequencySettings, actorId: string): Promise<void> {
  await db.prepare(`INSERT INTO frequency_settings(company_id,class_a_days,class_b_days,class_c_days,updated_by,updated_at) VALUES (?1,?2,?3,?4,?5,datetime('now'))
    ON CONFLICT(company_id) DO UPDATE SET class_a_days=excluded.class_a_days,class_b_days=excluded.class_b_days,class_c_days=excluded.class_c_days,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
    .bind(companyId, settings.A, settings.B, settings.C, actorId).run();
}

/** Data local (no fuso da Região do PDV; sem Região válida, a do fallback) a partir de um instante UTC do banco. */
function localDay(instant: string | null, timeZone: string | null, fallback: string | null): string | null {
  if (!instant) return null;
  return (timeZone ? localDateInTimeZone(instant, timeZone) : null) ?? fallback ?? instant.slice(0, 10);
}

/** Todos os PDVs ativos da Empresa (ou da Região) com a Frequência avaliada em `referenceDate` ou, se faltar, em "hoje" do fuso de cada Região. */
export async function evaluateActivePdvs(
  db: D1Database, companyId: string, settings: FrequencySettings, filters: FrequencyFilters = {}, options: { referenceDate?: string; now?: Date } = {},
): Promise<FrequencyPdv[]> {
  const now = options.now ?? new Date();
  const clauses = ["p.company_id=?1", "p.active=1"];
  const params: unknown[] = [companyId];
  const add = (value: unknown) => { params.push(value); return `?${params.length}`; };
  if (filters.regionId) clauses.push(`p.region_id=${add(filters.regionId)}`);
  if (filters.pdvClass) clauses.push(`p.pdv_class=${add(filters.pdvClass)}`);
  if (filters.promoterId) {
    // "PDVs do Promotor": quem fez a última Visita completa ou tem o PDV em Rota dele de hoje em diante.
    const promoter = add(filters.promoterId);
    const from = add(filters.promoterToday ?? now.toISOString().slice(0, 10));
    clauses.push(`(${LAST_COMPLETED_PROMOTER}=${promoter} OR EXISTS(SELECT 1 FROM routes ro JOIN route_stops rs ON rs.route_id=ro.id AND rs.removed_at IS NULL
      WHERE ro.company_id=p.company_id AND ro.promoter_id=${promoter} AND rs.pdv_id=p.id AND ro.route_date>=${from}))`);
  }
  const rows = await db.prepare(`SELECT p.id,p.name,p.clifor,p.pdv_class,p.region_id,r.name AS region_name,r.time_zone,p.created_at,p.activated_at,${LAST_COMPLETED} AS last_completed
    FROM pdvs p LEFT JOIN regions r ON r.id=p.region_id AND r.company_id=p.company_id WHERE ${clauses.join(" AND ")}`)
    .bind(...params).all<PdvRow>();
  const fallbackToday = now.toISOString().slice(0, 10);
  return rows.results.map((row) => {
    const today = options.referenceDate ?? localDay(now.toISOString(), row.time_zone, fallbackToday) as string;
    const result = evaluatePdvFrequency({
      pdvClass: normalizePdvClass(row.pdv_class), settings, lastCompletedDate: row.last_completed,
      createdDate: localDay(row.created_at, row.time_zone, null) as string, activatedDate: localDay(row.activated_at, row.time_zone, null), today,
    });
    return { ...result, id: row.id, name: row.name, clifor: row.clifor, regionId: row.region_id, regionName: row.region_name };
  });
}

export function countByClass(pdvs: readonly FrequencyPdv[]): ClassCounts {
  const counts = Object.fromEntries(PDV_CLASSES.map((pdvClass) => [pdvClass, { active: 0, overdue: 0 }])) as ClassCounts;
  for (const pdv of pdvs) {
    counts[pdv.pdvClass].active += 1;
    if (pdv.status === "overdue") counts[pdv.pdvClass].overdue += 1;
  }
  return counts;
}

export const rankOverdue = (pdvs: readonly FrequencyPdv[]) => sortByOverdue(pdvs);

/** PDVs que já estão em Rota de `fromDate` em diante (qualquer Promotor), com a data mais próxima. */
export async function loadScheduledDates(db: D1Database, companyId: string, fromDate: string): Promise<Map<string, string>> {
  const rows = await db.prepare(`SELECT rs.pdv_id,MIN(ro.route_date) AS route_date FROM routes ro JOIN route_stops rs ON rs.route_id=ro.id AND rs.removed_at IS NULL
    WHERE ro.company_id=?1 AND ro.route_date>=?2 GROUP BY rs.pdv_id`).bind(companyId, fromDate).all<{ pdv_id: string; route_date: string }>();
  return new Map(rows.results.map((row) => [row.pdv_id, row.route_date]));
}
