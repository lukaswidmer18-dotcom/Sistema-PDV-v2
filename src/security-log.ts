/**
 * Registro de segurança da Empresa (spec acesso-e-termo, ticket 06; migration 0037, banco de controle).
 *
 * Guarda só o que o Admin precisa para conferir a conta de alguém: quem, o quê, por quem e quando. Nunca IP, senha, código ou
 * segredo (as tabelas nem têm essas colunas). Eventos valem por 12 meses; a rotina diária apaga os mais antigos, e a leitura já
 * ignora os vencidos mesmo que a rotina atrase. O primeiro e o último acesso de cada usuário ficam em `user_access`.
 */
import { monthsBefore, RETENTION_MONTHS, toDbTimestamp } from "./scheduled-time";

export const SECURITY_EVENT_TYPES = ["account_locked", "password_reset", "authenticator_reset", "user_deactivated", "temporary_password_login", "email_changed", "password_recovered"] as const;
export type SecurityEventType = (typeof SECURITY_EVENT_TYPES)[number];
/** Tipos que o CHECK de `security_events` (migration 0037) não conhece: vão para `security_account_events` (migration 0058). */
const ACCOUNT_EVENT_TYPES: readonly SecurityEventType[] = ["email_changed", "password_recovered"];

export const SECURITY_LOG_RETENTION_MONTHS = RETENTION_MONTHS;
/** Nome mostrado ao Admin quando quem agiu é da equipe da Central: o nome da pessoa do Master não sai do banco. */
export const SUPPORT_ACTOR_LABEL = "Suporte Primor";
export const SECURITY_LOG_DEFAULT_PAGE_SIZE = 25;
export const SECURITY_LOG_MAX_PAGE_SIZE = 100;

export type SecurityActor = { kind: "user" | "master"; id: string; name: string };
export type AccessSurface = "app" | "painel";

/** Promotor usa o app; os demais perfis usam o painel. */
export function accessSurface(role: string): AccessSurface {
  return role === "promotor" || role === "promotor_terceiro" ? "app" : "painel";
}

export type SecurityEventInput = { companyId: string; userId: string; userName: string; type: SecurityEventType; actor?: SecurityActor | null; now?: Date };

export async function recordSecurityEvent(db: D1Database, input: SecurityEventInput): Promise<void> {
  const actor = input.actor ?? null;
  const table = ACCOUNT_EVENT_TYPES.includes(input.type) ? "security_account_events" : "security_events";
  await db.prepare(`INSERT INTO ${table} (id,company_id,user_id,user_name,event_type,actor_kind,actor_id,actor_name,occurred_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)`)
    .bind(crypto.randomUUID(), input.companyId, input.userId, input.userName, input.type, actor?.kind ?? null, actor?.id ?? null, actor ? (actor.kind === "master" ? SUPPORT_ACTOR_LABEL : actor.name) : null, toDbTimestamp(input.now ?? new Date())).run();
}

/** Login que abriu sessão: grava o primeiro acesso uma vez e atualiza o último a cada entrada. */
export async function touchUserAccess(db: D1Database, input: { userId: string; companyId: string; role: string; now?: Date }): Promise<void> {
  const stamp = toDbTimestamp(input.now ?? new Date());
  const surface = accessSurface(input.role);
  await db.prepare(`INSERT INTO user_access (user_id,company_id,first_access_at,first_access_surface,last_access_at,last_access_surface) VALUES (?1,?2,?3,?4,?3,?4)
    ON CONFLICT(user_id) DO UPDATE SET company_id=excluded.company_id,last_access_at=excluded.last_access_at,last_access_surface=excluded.last_access_surface`)
    .bind(input.userId, input.companyId, stamp, surface).run();
}

export type PageRequest = { page: number; pageSize: number };

/** Página e tamanho vindos da URL: valores ruins caem no padrão, e o tamanho nunca passa do limite. */
export function parsePage(rawPage: string | undefined, rawSize: string | undefined): PageRequest {
  const page = Number.parseInt(rawPage ?? "", 10);
  const size = Number.parseInt(rawSize ?? "", 10);
  return {
    page: Number.isFinite(page) && page >= 1 ? page : 1,
    pageSize: Number.isFinite(size) && size >= 1 ? Math.min(size, SECURITY_LOG_MAX_PAGE_SIZE) : SECURITY_LOG_DEFAULT_PAGE_SIZE,
  };
}

export type SecurityEventView = { id: string; type: SecurityEventType; userId: string; userName: string; actorName: string | null; occurredAt: string };
export type EventPage = { events: SecurityEventView[]; total: number; page: number; pageSize: number };

const EVENT_COLUMNS = "id,company_id,user_id,user_name,event_type,actor_name,occurred_at";
const ALL_EVENTS = `(SELECT ${EVENT_COLUMNS} FROM security_events UNION ALL SELECT ${EVENT_COLUMNS} FROM security_account_events)`;

type EventRow = { id: string; event_type: SecurityEventType; user_id: string; user_name: string; actor_name: string | null; occurred_at: string };

/** Eventos da Empresa, do mais novo ao mais antigo, só dentro dos 12 meses de guarda. */
export async function listSecurityEvents(db: D1Database, companyId: string, request: PageRequest & { type?: string; now?: Date }): Promise<EventPage> {
  const now = request.now ?? new Date();
  const cutoff = toDbTimestamp(monthsBefore(now, SECURITY_LOG_RETENTION_MONTHS));
  const type = (SECURITY_EVENT_TYPES as readonly string[]).includes(request.type ?? "") ? (request.type as SecurityEventType) : null;
  const where = "company_id=?1 AND occurred_at>=?2 AND (?3 IS NULL OR event_type=?3)";
  const total = await db.prepare(`SELECT COUNT(*) AS n FROM ${ALL_EVENTS} WHERE ${where}`).bind(companyId, cutoff, type).first<{ n: number }>();
  const rows = await db.prepare(`SELECT id,event_type,user_id,user_name,actor_name,occurred_at FROM ${ALL_EVENTS} WHERE ${where} ORDER BY occurred_at DESC, id DESC LIMIT ?4 OFFSET ?5`)
    .bind(companyId, cutoff, type, request.pageSize, (request.page - 1) * request.pageSize).all<EventRow>();
  return {
    events: rows.results.map((row) => ({ id: row.id, type: row.event_type, userId: row.user_id, userName: row.user_name, actorName: row.actor_name, occurredAt: row.occurred_at })),
    total: Number(total?.n ?? 0),
    page: request.page,
    pageSize: request.pageSize,
  };
}

export type UserAccessView = { userId: string; userName: string; role: string; active: boolean; firstAccessAt: string | null; firstAccessSurface: AccessSurface | null; lastAccessAt: string | null; lastAccessSurface: AccessSurface | null };
export type AccessPage = { users: UserAccessView[]; total: number; page: number; pageSize: number };

type AccessRow = { id: string; username: string; role: string; active: number; first_access_at: string | null; first_access_surface: AccessSurface | null; last_access_at: string | null; last_access_surface: AccessSurface | null };

/** Todos os usuários da Empresa com o primeiro e o último acesso; quem nunca entrou aparece com as datas vazias. */
export async function listUserAccess(db: D1Database, companyId: string, request: PageRequest): Promise<AccessPage> {
  const total = await db.prepare("SELECT COUNT(*) AS n FROM auth_users WHERE company_id=?1").bind(companyId).first<{ n: number }>();
  const rows = await db.prepare(`SELECT u.id,u.username,u.role,u.active,a.first_access_at,a.first_access_surface,a.last_access_at,a.last_access_surface
    FROM auth_users u LEFT JOIN user_access a ON a.user_id=u.id WHERE u.company_id=?1 ORDER BY u.username LIMIT ?2 OFFSET ?3`)
    .bind(companyId, request.pageSize, (request.page - 1) * request.pageSize).all<AccessRow>();
  return {
    users: rows.results.map((row) => ({
      userId: row.id, userName: row.username, role: row.role, active: Boolean(row.active),
      firstAccessAt: row.first_access_at, firstAccessSurface: row.first_access_surface, lastAccessAt: row.last_access_at, lastAccessSurface: row.last_access_surface,
    })),
    total: Number(total?.n ?? 0),
    page: request.page,
    pageSize: request.pageSize,
  };
}

/** Rotina diária: apaga eventos com mais de 12 meses e os acessos de usuários que já não existem. */
export async function purgeSecurityLog(db: D1Database, now: Date = new Date()): Promise<{ events: number; orphanAccess: number }> {
  const cutoff = toDbTimestamp(monthsBefore(now, SECURITY_LOG_RETENTION_MONTHS));
  const events = await db.prepare("DELETE FROM security_events WHERE occurred_at<?1").bind(cutoff).run();
  const accountEvents = await db.prepare("DELETE FROM security_account_events WHERE occurred_at<?1").bind(cutoff).run();
  const orphans = await db.prepare("DELETE FROM user_access WHERE user_id NOT IN (SELECT id FROM auth_users)").run();
  return { events: Number(events.meta.changes ?? 0) + Number(accountEvents.meta.changes ?? 0), orphanAccess: Number(orphans.meta.changes ?? 0) };
}
