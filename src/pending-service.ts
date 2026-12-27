/**
 * Consultas das Pendências. Cada tipo tem uma fonte com contagem e lista saindo da mesma regra, para o contador bater com a lista.
 * Tudo é parametrizado e filtrado pela Empresa da sessão; `regionId` preenchido é o recorte do Supervisor.
 * Nenhuma consulta devolve coordenada.
 */
import { shiftDay } from "./content-report-domain";
import { pendingPromoterIds } from "./consent-term";
import { DEVICE_BOUND_ROLES } from "./device-binding";
import { PENDING_RECENT_DAYS, type PendingItem, type PendingType } from "./pending-domain";
import { companyLocalDate } from "./performance-service";
import { marksCover, type DayOffMarkRange } from "./route-day-off-domain";
import { SUSPENSION_LABELS, suspensionOf } from "./route-repetition-domain";
import { localDateInTimeZone } from "./visit-domain";

export type PendingScope = { companyId: string; regionId: string | null };
export type PendingSource = { count: () => Promise<number>; list: (offset: number, limit: number) => Promise<PendingItem[]> };
/** `companyToday` é lido uma vez por pedido: vários tipos precisam dele. */
type Context = { db: D1Database; scope: PendingScope; now: Date; companyToday: () => Promise<string> };

const PROMOTER_ROLES_SQL = DEVICE_BOUND_ROLES.map((role) => `'${role}'`).join(",");

type Query = { select: string; from: string; order: string; values: unknown[] };

/** Fonte que só se monta depois de ler algo do banco. */
function deferred(build: () => Promise<PendingSource>): PendingSource {
  return { count: async () => (await build()).count(), list: async (offset, limit) => (await build()).list(offset, limit) };
}

type StampedItem = PendingItem & { timeZone: string | null };

/** O banco grava o instante em UTC; a lista mostra o dia no fuso da Região do Promotor. */
function localDays(source: PendingSource): PendingSource {
  return {
    count: source.count,
    list: async (offset, limit) => (await source.list(offset, limit) as StampedItem[]).map(({ timeZone, ...item }) => ({
      ...item, date: item.date && (localDateInTimeZone(item.date, timeZone ?? "") ?? item.date.slice(0, 10)),
    })),
  };
}

function sqlSource(db: D1Database, query: Query): PendingSource {
  const limitIndex = query.values.length + 1;
  return {
    count: async () => Number((await db.prepare(`SELECT COUNT(*) AS n ${query.from}`).bind(...query.values).first<{ n: number }>())?.n ?? 0),
    list: async (offset, limit) => (await db.prepare(`SELECT ${query.select} ${query.from} ORDER BY ${query.order} LIMIT ?${limitIndex} OFFSET ?${limitIndex + 1}`)
      .bind(...query.values, limit, offset).all<PendingItem>()).results,
  };
}

/** Fonte calculada no código: a regra depende de fuso, Dia sem Rota ou suspensão, que já vivem em funções puras. */
function computedSource(load: () => Promise<PendingItem[]>): PendingSource {
  return { count: async () => (await load()).length, list: async (offset, limit) => (await load()).slice(offset, offset + limit) };
}

function review({ db, scope }: Context): PendingSource {
  const audience = scope.regionId ? "'SUPERVISOR','BOTH'" : "'ADMIN','BOTH'";
  const region = scope.regionId ? " AND COALESCE(j.region_id,u.region_id)=?2" : "";
  return sqlSource(db, {
    select: "f.id AS id,u.username || ' · ' || p.name AS title,NULL AS detail,COALESCE(v.local_date,substr(v.started_at,1,10)) AS date",
    from: `FROM visit_review_flags f JOIN visits v ON v.id=f.visit_id AND v.company_id=f.company_id
      JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
      JOIN pdvs p ON p.id=v.pdv_id AND p.company_id=v.company_id
      LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
      WHERE f.company_id=?1 AND f.active=1 AND f.audience IN (${audience})${region}`,
    order: "f.created_at DESC,f.id",
    values: scope.regionId ? [scope.companyId, scope.regionId] : [scope.companyId],
  });
}

function justification({ db, scope }: Context): PendingSource {
  // O Admin só conta o que ninguém mais decide: Região sem Supervisor ativo.
  const region = scope.regionId
    ? " AND s.region_id=?2"
    : " AND (s.region_id IS NULL OR s.region_id NOT IN (SELECT su.region_id FROM users su WHERE su.company_id=?1 AND su.role='supervisor' AND su.active=1 AND su.region_id IS NOT NULL))";
  return sqlSource(db, {
    select: "s.id AS id,u.username || ' · ' || p.name AS title,NULL AS detail,s.route_date AS date",
    from: `FROM stop_justifications s JOIN users u ON u.id=s.promoter_id AND u.company_id=s.company_id
      JOIN pdvs p ON p.id=s.pdv_id AND p.company_id=s.company_id
      WHERE s.company_id=?1 AND s.state='PENDING'${region}`,
    order: "s.route_date DESC,s.created_at DESC,s.id",
    values: scope.regionId ? [scope.companyId, scope.regionId] : [scope.companyId],
  });
}

function deviceRelease({ db, scope }: Context): PendingSource {
  const region = scope.regionId ? " AND u.region_id=?2" : "";
  return localDays(sqlSource(db, {
    select: "d.id AS id,u.username AS title,d.label AS detail,d.requested_at AS date,rg.time_zone AS timeZone",
    from: `FROM device_release_requests d JOIN users u ON u.id=d.user_id AND u.company_id=d.company_id
      LEFT JOIN regions rg ON rg.id=u.region_id AND rg.company_id=u.company_id
      WHERE d.company_id=?1 AND d.status='pending' AND u.active=1 AND u.role IN (${PROMOTER_ROLES_SQL})${region}`,
    order: "d.requested_at,d.id",
    values: scope.regionId ? [scope.companyId, scope.regionId] : [scope.companyId],
  }));
}

function degustation({ db, scope, companyToday }: Context, overdue: boolean): PendingSource {
  return deferred(async () => sqlSource(db, {
    select: "id,store_name AS title,product_event || ' · ' || city AS detail,event_date AS date",
    from: `FROM degustation_requests WHERE company_id=?1 AND status='PENDING' AND event_date ${overdue ? "<" : ">="} ?2`,
    order: "event_date,id",
    values: [scope.companyId, await companyToday()],
  }));
}

function journeySystem({ db, scope, companyToday }: Context): PendingSource {
  return deferred(async () => sqlSource(db, {
    select: "j.id AS id,u.username AS title,NULL AS detail,j.local_date AS date",
    from: `FROM journeys j JOIN users u ON u.id=j.promoter_id AND u.company_id=j.company_id
      WHERE j.company_id=?1 AND j.ended_by_system=1 AND j.local_date>=?2`,
    order: "j.local_date DESC,j.id",
    values: [scope.companyId, shiftDay(await companyToday(), 1 - PENDING_RECENT_DAYS)],
  }));
}

function refusals({ db, scope }: Context): PendingSource {
  return localDays(sqlSource(db, {
    select: "r.promoter_id || ':' || r.id AS id,COALESCE(u.username,'Usuário removido') AS title,r.reason AS detail,r.received_at AS date,rg.time_zone AS timeZone",
    from: `FROM queue_refusals r LEFT JOIN users u ON u.id=r.promoter_id AND u.company_id=r.company_id
      LEFT JOIN regions rg ON rg.id=u.region_id AND rg.company_id=u.company_id
      WHERE r.company_id=?1 AND r.received_at>=datetime('now',?2)`,
    order: "r.received_at DESC,r.id",
    values: [scope.companyId, `-${PENDING_RECENT_DAYS} days`],
  }));
}

function pdvNoCoordinates({ db, scope }: Context): PendingSource {
  return sqlSource(db, {
    select: "id,name AS title,clifor || COALESCE(' · ' || NULLIF(city,''),'') AS detail,NULL AS date",
    from: "FROM pdvs WHERE company_id=?1 AND active=1 AND (latitude IS NULL OR longitude IS NULL)",
    order: "name,id",
    values: [scope.companyId],
  });
}

function consent({ db, scope }: Context): PendingSource {
  return computedSource(async () => {
    const ids = [...(await pendingPromoterIds(db, scope.companyId, DEVICE_BOUND_ROLES))];
    if (!ids.length) return [];
    return (await db.prepare(`SELECT id,username AS title,NULL AS detail,NULL AS date FROM users
        WHERE company_id=?1 AND id IN (SELECT value FROM json_each(?2)) ORDER BY username,id`)
      .bind(scope.companyId, JSON.stringify(ids)).all<PendingItem>()).results;
  });
}

type SuspendedRow = { promoterId: string; promoter: string; promoterRegion: string | null; pdvId: string; pdv: string; active: number; pdvRegion: string | null };

function repetitionSuspended({ db, scope }: Context): PendingSource {
  return computedSource(async () => {
    const rows = await db.prepare(`SELECT DISTINCT u.id AS promoterId,u.username AS promoter,u.region_id AS promoterRegion,p.id AS pdvId,p.name AS pdv,p.active AS active,p.region_id AS pdvRegion
        FROM route_repetitions rep JOIN users u ON u.id=rep.promoter_id AND u.company_id=rep.company_id
        JOIN route_repetition_entries e ON e.repetition_id=rep.id
        JOIN pdvs p ON p.id=e.pdv_id AND p.company_id=rep.company_id
        WHERE rep.company_id=?1 AND u.active=1 AND u.role IN (${PROMOTER_ROLES_SQL})
          AND (u.region_id IS NULL OR p.active=0 OR p.region_id IS NOT u.region_id)
        ORDER BY u.username,p.name,p.id`)
      .bind(scope.companyId).all<SuspendedRow>();
    return rows.results.flatMap((row) => {
      const reason = suspensionOf({ active: row.active, region_id: row.pdvRegion }, row.promoterRegion);
      return reason ? [{ id: `${row.promoterId}:${row.pdvId}`, title: `${row.promoter} · ${row.pdv}`, detail: SUSPENSION_LABELS[reason], date: null }] : [];
    });
  });
}

type PromoterRow = { id: string; username: string; region_id: string | null; region: string | null; timeZone: string | null };

/** "Amanhã" é o dia seguinte no fuso da Região de cada Promotor, como a geração de Rotas; Dia sem Rota não é falta. */
function noRouteTomorrow({ db, scope, now, companyToday: readToday }: Context): PendingSource {
  return computedSource(async () => {
    const promoters = (await db.prepare(`SELECT u.id,u.username,u.region_id,rg.name AS region,rg.time_zone AS timeZone
        FROM users u LEFT JOIN regions rg ON rg.id=u.region_id AND rg.company_id=u.company_id
        WHERE u.company_id=?1 AND u.active=1 AND u.role IN (${PROMOTER_ROLES_SQL}) ORDER BY u.username,u.id`)
      .bind(scope.companyId).all<PromoterRow>()).results;
    if (!promoters.length) return [];
    const companyToday = await readToday();
    const planned = promoters.map((promoter) => ({
      ...promoter, tomorrow: shiftDay((promoter.timeZone ? localDateInTimeZone(now, promoter.timeZone) : null) ?? companyToday, 1),
    }));
    const days = planned.map((promoter) => promoter.tomorrow).sort();
    const range = [scope.companyId, days[0], days[days.length - 1]];
    const [routes, marks] = await Promise.all([
      db.prepare(`SELECT r.promoter_id,r.route_date FROM routes r WHERE r.company_id=?1 AND r.route_date BETWEEN ?2 AND ?3 AND r.deleted_at IS NULL
          AND EXISTS (SELECT 1 FROM route_stops s WHERE s.route_id=r.id AND s.removed_at IS NULL)`)
        .bind(...range).all<{ promoter_id: string; route_date: string }>(),
      db.prepare("SELECT scope,promoter_id,region_id,start_date,end_date,removed_from FROM route_day_offs WHERE company_id=?1 AND start_date<=?3 AND end_date>=?2")
        .bind(...range).all<DayOffMarkRange>(),
    ]);
    const withRoute = new Set(routes.results.map((row) => `${row.promoter_id}|${row.route_date}`));
    return planned
      .filter((promoter) => !withRoute.has(`${promoter.id}|${promoter.tomorrow}`) && !marksCover(marks.results, promoter, promoter.tomorrow))
      .map((promoter) => ({ id: promoter.id, title: promoter.username, detail: promoter.region ?? "Sem Região", date: promoter.tomorrow }));
  });
}

const SOURCES: Readonly<Record<PendingType, (context: Context) => PendingSource>> = {
  review,
  justification,
  device_release: deviceRelease,
  degustation_overdue: (context) => degustation(context, true),
  degustation: (context) => degustation(context, false),
  no_route_tomorrow: noRouteTomorrow,
  journey_system: journeySystem,
  repetition_suspended: repetitionSuspended,
  consent,
  refusals,
  pdv_no_coordinates: pdvNoCoordinates,
};

/** Fontes de um mesmo pedido, que dividem a leitura do dia da Empresa. */
export function pendingSources(db: D1Database, scope: PendingScope, now: Date = new Date()): (type: PendingType) => PendingSource {
  let today: Promise<string> | null = null;
  const context: Context = { db, scope, now, companyToday: () => (today ??= companyLocalDate(db, scope.companyId)) };
  return (type) => SOURCES[type](context);
}
