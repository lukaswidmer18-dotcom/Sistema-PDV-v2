import type { GpsFilters } from "./gps-filters";
import type { HistoryRow, LiveRow } from "./gps-points";

/** Consultas de GPS do painel. Toda consulta é restrita à Empresa (company_id) e só devolve o que o filtro pede, até `limit` linhas. */

export type GpsPage<Row> = { rows: Row[]; truncated: boolean };

const LIVE_SQL = `SELECT l.user_id,u.username,l.latitude,l.longitude,l.accuracy,l.received_at,
    j.started_at AS journey_started_at,j.region_id,rg.name AS region_name,rg.time_zone AS region_time_zone,
    v.id AS visit_id,v.started_at AS visit_started_at,
    p.id AS pdv_id,p.name AS pdv_name,p.clifor AS pdv_clifor,p.latitude AS pdv_latitude,p.longitude AS pdv_longitude
  FROM live_locations l
  JOIN users u ON u.id=l.user_id AND u.company_id=l.company_id
  JOIN journeys j ON j.id=l.journey_id AND j.company_id=l.company_id
  LEFT JOIN regions rg ON rg.id=j.region_id AND rg.company_id=j.company_id
  LEFT JOIN visits v ON v.id=(SELECT id FROM visits WHERE company_id=l.company_id AND promoter_id=l.user_id
    AND status='IN_PROGRESS' AND annulled_at IS NULL ORDER BY started_at DESC LIMIT 1)
  LEFT JOIN pdvs p ON p.id=v.pdv_id AND p.company_id=l.company_id
  WHERE l.company_id=?1 AND u.active=1 AND j.ended_at IS NULL
    AND (?2 IS NULL OR l.user_id=?2) AND (?3 IS NULL OR j.region_id=?3)
  ORDER BY u.username,l.user_id LIMIT ?4`;

const JOURNEY_COLUMNS = `NULL AS visit_id,NULL AS visit_status,NULL AS pdv_id,NULL AS pdv_name,NULL AS pdv_clifor,NULL AS pdv_latitude,NULL AS pdv_longitude`;
const JOURNEY_FILTER = `j.company_id=?1 AND j.local_date BETWEEN ?2 AND ?3 AND (?4 IS NULL OR j.promoter_id=?4) AND (?5 IS NULL OR j.region_id=?5)`;

const HISTORY_SQL = `SELECT * FROM (
    SELECT j.id || ':start' AS id,j.promoter_id AS user_id,u.username,'journey_start' AS event_type,'Início da Jornada' AS event,
      j.started_at AS captured_at,j.started_latitude AS latitude,j.started_longitude AS longitude,j.started_accuracy AS accuracy,
      j.region_id AS region_id,rg.name AS region_name,rg.time_zone AS region_time_zone,${JOURNEY_COLUMNS}
    FROM journeys j JOIN users u ON u.id=j.promoter_id AND u.company_id=j.company_id
    LEFT JOIN regions rg ON rg.id=j.region_id AND rg.company_id=j.company_id
    WHERE ${JOURNEY_FILTER} AND j.started_latitude IS NOT NULL
    UNION ALL
    SELECT j.id || ':end',j.promoter_id,u.username,'journey_end','Fim da Jornada',
      j.ended_at,j.ended_latitude,j.ended_longitude,j.ended_accuracy,
      j.region_id,rg.name,rg.time_zone,${JOURNEY_COLUMNS}
    FROM journeys j JOIN users u ON u.id=j.promoter_id AND u.company_id=j.company_id
    LEFT JOIN regions rg ON rg.id=j.region_id AND rg.company_id=j.company_id
    WHERE ${JOURNEY_FILTER} AND j.ended_at IS NOT NULL AND j.ended_latitude IS NOT NULL
    UNION ALL
    SELECT v.id || ':end',v.promoter_id,u.username,'visit_end','Fim da Visita',
      v.completed_at,v.end_latitude,v.end_longitude,v.end_accuracy,
      COALESCE(j.region_id,u.region_id),rg.name,COALESCE(v.time_zone,rg.time_zone),
      v.id,v.status,p.id,p.name,p.clifor,p.latitude,p.longitude
    FROM visits v JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
    JOIN pdvs p ON p.id=v.pdv_id AND p.company_id=v.company_id
    LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
    LEFT JOIN regions rg ON rg.id=COALESCE(j.region_id,u.region_id) AND rg.company_id=v.company_id
    WHERE v.company_id=?1 AND v.completed_at IS NOT NULL AND v.end_latitude IS NOT NULL
      AND (v.local_date BETWEEN ?2 AND ?3 OR (v.local_date IS NULL AND substr(v.started_at,1,10) BETWEEN ?2 AND ?3))
      AND (?4 IS NULL OR v.promoter_id=?4) AND (?5 IS NULL OR COALESCE(j.region_id,u.region_id)=?5)
  ) ORDER BY captured_at DESC,id LIMIT ?6`;

function page<Row>(results: Row[], limit: number): GpsPage<Row> {
  return { rows: results.slice(0, limit), truncated: results.length > limit };
}

/** Última posição de cada Jornada aberta, com a Visita em andamento (e o PDV dela), se houver. */
export async function queryLiveLocations(db: D1Database, companyId: string, filters: GpsFilters): Promise<GpsPage<LiveRow>> {
  const result = await db.prepare(LIVE_SQL).bind(companyId, filters.promoterId, filters.regionId, filters.limit + 1).all<LiveRow>();
  return page(result.results, filters.limit);
}

/** Evidências do período: início e fim da Jornada e fim da Visita, da mais nova para a mais antiga. O dia é o dia local da Região. */
export async function queryGpsHistory(db: D1Database, companyId: string, filters: GpsFilters): Promise<GpsPage<HistoryRow>> {
  const result = await db.prepare(HISTORY_SQL)
    .bind(companyId, filters.from, filters.to, filters.promoterId, filters.regionId, filters.limit + 1).all<HistoryRow>();
  return page(result.results, filters.limit);
}
