/**
 * Acesso ao banco operacional da Empresa para o vínculo do Aparelho (migration 0031).
 * Todo SQL é parametrizado e filtrado por `company_id`. Aqui só há leitura e escrita; a regra está em `device-binding.ts`.
 */
import { SYNC_GRACE_DAYS } from "./device-binding";
import { deviceShortCode } from "./device-binding";

export type Actor = { id: string | null; label: string };
export type ActiveDevice = { id: string; hash: string; label: string; boundAt: string; lastSeenAt: string | null };
export type PendingRequest = { id: string; label: string; code: string; requestedAt: string; lastAttemptAt: string; attempts: number };
export type DeviceEvent = { id: string; type: string; deviceLabel: string | null; actorLabel: string; detail: string | null; createdAt: string };
export type PromoterDeviceRow = {
  userId: string; username: string; role: string; regionName: string | null;
  device: Omit<ActiveDevice, "hash"> | null; pendingRequest: PendingRequest | null; syncUntil: string | null;
};

const graceModifier = `+${SYNC_GRACE_DAYS} days`;
const eventInsert = (db: D1Database, companyId: string, userId: string, type: string, deviceLabel: string | null, actor: Actor, detail: string | null) =>
  db.prepare("INSERT INTO device_events (id,company_id,user_id,event_type,device_label,actor_id,actor_label,detail) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)")
    .bind(crypto.randomUUID(), companyId, userId, type, deviceLabel, actor.id, actor.label, detail);

export async function findActiveDevice(db: D1Database, companyId: string, userId: string): Promise<ActiveDevice | null> {
  const row = await db.prepare("SELECT id,device_hash,label,bound_at,last_seen_at FROM user_devices WHERE company_id=?1 AND user_id=?2 AND status='active'")
    .bind(companyId, userId).first<{ id: string; device_hash: string; label: string; bound_at: string; last_seen_at: string | null }>();
  return row ? { id: row.id, hash: row.device_hash, label: row.label, boundAt: row.bound_at, lastSeenAt: row.last_seen_at } : null;
}

export async function isHashActiveForOtherUser(db: D1Database, companyId: string, userId: string, hash: string): Promise<boolean> {
  const row = await db.prepare("SELECT id FROM user_devices WHERE company_id=?1 AND device_hash=?2 AND status='active' AND user_id<>?3").bind(companyId, hash, userId).first();
  return Boolean(row);
}

/** Registro mais recente deste usuário com este Aparelho já desvinculado (prazo de envio das pendências). */
export async function findRetiredDevice(db: D1Database, companyId: string, userId: string, hash: string): Promise<{ syncUntil: string | null } | null> {
  const row = await db.prepare("SELECT sync_until FROM user_devices WHERE company_id=?1 AND user_id=?2 AND device_hash=?3 AND status='retired' ORDER BY retired_at DESC,rowid DESC LIMIT 1")
    .bind(companyId, userId, hash).first<{ sync_until: string | null }>();
  return row ? { syncUntil: row.sync_until } : null;
}

export async function touchDevice(db: D1Database, companyId: string, deviceId: string): Promise<void> {
  await db.prepare("UPDATE user_devices SET last_seen_at=datetime('now') WHERE id=?1 AND company_id=?2").bind(deviceId, companyId).run();
}

/** Vincula o Aparelho (primeiro login). Um vínculo ativo por usuário e por Aparelho; a corrida cai nos índices únicos e o erro sobe. */
export async function bindDevice(db: D1Database, companyId: string, userId: string, hash: string, label: string, actor: Actor): Promise<void> {
  await db.batch([
    db.prepare("INSERT INTO user_devices (id,company_id,user_id,device_hash,label,last_seen_at) VALUES (?1,?2,?3,?4,?5,datetime('now'))").bind(crypto.randomUUID(), companyId, userId, hash, label),
    db.prepare("UPDATE device_release_requests SET status='granted',decided_at=datetime('now'),decided_by=?4,decided_by_label=?5 WHERE company_id=?1 AND user_id=?2 AND device_hash=?3 AND status='pending'").bind(companyId, userId, hash, actor.id, actor.label),
    eventInsert(db, companyId, userId, "bound", label, actor, null),
  ]);
}

/**
 * Repete a tentativa no pedido pendente SÓ quando é o mesmo Aparelho. Um pedido pendente nunca troca de Aparelho (senão alguém com a senha
 * poderia trocar o Aparelho do pedido antes de o Admin clicar em Liberar): o Admin vê o código curto e confere com a pessoa.
 */
async function touchPendingRequest(db: D1Database, companyId: string, pending: { id: string; device_hash: string }, hash: string, label: string): Promise<void> {
  if (pending.device_hash !== hash) return;
  await db.prepare("UPDATE device_release_requests SET label=?1,attempts=attempts+1,last_attempt_at=datetime('now') WHERE id=?2 AND company_id=?3").bind(label, pending.id, companyId).run();
}

/** Há registro desvinculado (qualquer Aparelho) e nenhum vínculo ativo? Então um Aparelho novo precisa de Liberação. */
export async function hasRetiredDevice(db: D1Database, companyId: string, userId: string): Promise<boolean> {
  const row = await db.prepare("SELECT 1 AS one FROM user_devices WHERE company_id=?1 AND user_id=?2 AND status='retired' LIMIT 1").bind(companyId, userId).first<{ one: number }>();
  return Boolean(row);
}

/** Cria (ou repete) o pedido de Liberação pendente do usuário. Só o primeiro pedido vira evento no histórico, para tentativas repetidas não o inundarem. */
export async function recordReleaseRequest(db: D1Database, companyId: string, userId: string, hash: string, label: string): Promise<void> {
  const pending = await db.prepare("SELECT id,device_hash FROM device_release_requests WHERE company_id=?1 AND user_id=?2 AND status='pending'").bind(companyId, userId).first<{ id: string; device_hash: string }>();
  if (pending) { await touchPendingRequest(db, companyId, pending, hash, label); return; }
  try {
    await db.batch([
      db.prepare("INSERT INTO device_release_requests (id,company_id,user_id,device_hash,label) VALUES (?1,?2,?3,?4,?5)").bind(crypto.randomUUID(), companyId, userId, hash, label),
      eventInsert(db, companyId, userId, "release_requested", label, { id: userId, label: "Próprio usuário" }, null),
    ]);
  } catch (error) {
    // Corrida: outra tentativa criou o pedido pendente entre o SELECT e o INSERT (índice único parcial). Reaproveita-o.
    const created = await db.prepare("SELECT id,device_hash FROM device_release_requests WHERE company_id=?1 AND user_id=?2 AND status='pending'").bind(companyId, userId).first<{ id: string; device_hash: string }>();
    if (!created) throw error;
    await touchPendingRequest(db, companyId, created, hash, label);
  }
}

export async function findPendingRequest(db: D1Database, companyId: string, requestId: string): Promise<{ id: string; userId: string; hash: string; label: string } | null> {
  const row = await db.prepare("SELECT id,user_id,device_hash,label FROM device_release_requests WHERE id=?1 AND company_id=?2 AND status='pending'").bind(requestId, companyId).first<{ id: string; user_id: string; device_hash: string; label: string }>();
  return row ? { id: row.id, userId: row.user_id, hash: row.device_hash, label: row.label } : null;
}

/** Libera o Aparelho do pedido: o ativo atual (se houver) vira "substituído" com 7 dias de envio; o do pedido passa a ser o vínculo. */
export async function grantRelease(db: D1Database, companyId: string, request: { id: string; userId: string; hash: string; label: string }, actor: Actor): Promise<void> {
  await db.batch([
    db.prepare(`UPDATE user_devices SET status='retired',retired_at=datetime('now'),retired_reason='replaced',sync_until=datetime('now',?3) WHERE company_id=?1 AND user_id=?2 AND status='active'`).bind(companyId, request.userId, graceModifier),
    db.prepare("INSERT INTO user_devices (id,company_id,user_id,device_hash,label,last_seen_at) VALUES (?1,?2,?3,?4,?5,NULL)").bind(crypto.randomUUID(), companyId, request.userId, request.hash, request.label),
    db.prepare("UPDATE device_release_requests SET status='granted',decided_at=datetime('now'),decided_by=?3,decided_by_label=?4 WHERE id=?1 AND company_id=?2").bind(request.id, companyId, actor.id, actor.label),
    eventInsert(db, companyId, request.userId, "released", request.label, actor, null),
  ]);
}

export async function dismissRequest(db: D1Database, companyId: string, request: { id: string; userId: string; label: string }, actor: Actor): Promise<void> {
  await db.batch([
    db.prepare("UPDATE device_release_requests SET status='dismissed',decided_at=datetime('now'),decided_by=?3,decided_by_label=?4 WHERE id=?1 AND company_id=?2").bind(request.id, companyId, actor.id, actor.label),
    eventInsert(db, companyId, request.userId, "request_dismissed", request.label, actor, null),
  ]);
}

/** Desvincula o Aparelho ativo. Devolve o prazo de envio de pendências (ou `null` se o Admin cortou o envio). `null` no retorno geral = não havia vínculo. */
export async function unbindDevice(db: D1Database, companyId: string, userId: string, actor: Actor, keepPendingSync: boolean): Promise<{ syncUntil: string | null } | null> {
  const active = await db.prepare("SELECT id,label FROM user_devices WHERE company_id=?1 AND user_id=?2 AND status='active'").bind(companyId, userId).first<{ id: string; label: string }>();
  if (!active) return null;
  await db.batch([
    db.prepare(`UPDATE user_devices SET status='retired',retired_at=datetime('now'),retired_reason='unbound',sync_until=${keepPendingSync ? "datetime('now',?3)" : "NULL"} WHERE id=?1 AND company_id=?2`).bind(...(keepPendingSync ? [active.id, companyId, graceModifier] : [active.id, companyId])),
    eventInsert(db, companyId, userId, "unbound", active.label, actor, keepPendingSync ? `Envio de pendências por ${SYNC_GRACE_DAYS} dias` : "Sem prazo para enviar pendências"),
  ]);
  if (!keepPendingSync) return { syncUntil: null };
  const row = await db.prepare("SELECT sync_until FROM user_devices WHERE id=?1").bind(active.id).first<{ sync_until: string }>();
  return { syncUntil: row?.sync_until ?? null };
}

export async function latestSyncDeadline(db: D1Database, companyId: string, userId: string): Promise<string | null> {
  const row = await db.prepare("SELECT sync_until FROM user_devices WHERE company_id=?1 AND user_id=?2 AND status='retired' AND sync_until>datetime('now') ORDER BY sync_until DESC LIMIT 1").bind(companyId, userId).first<{ sync_until: string }>();
  return row?.sync_until ?? null;
}

export async function listPromoterDevices(db: D1Database, companyId: string, boundRoles: readonly string[]): Promise<PromoterDeviceRow[]> {
  const marks = boundRoles.map((_, index) => `?${index + 2}`).join(",");
  const users = await db.prepare(`SELECT u.id,u.username,u.role,r.name AS region_name FROM users u LEFT JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id
    WHERE u.company_id=?1 AND u.active=1 AND u.role IN (${marks}) ORDER BY u.username`).bind(companyId, ...boundRoles).all<{ id: string; username: string; role: string; region_name: string | null }>();
  const devices = await db.prepare("SELECT id,user_id,label,bound_at,last_seen_at FROM user_devices WHERE company_id=?1 AND status='active'").bind(companyId).all<{ id: string; user_id: string; device_hash: string; label: string; bound_at: string; last_seen_at: string | null }>();
  const requests = await db.prepare("SELECT id,user_id,device_hash,label,requested_at,last_attempt_at,attempts FROM device_release_requests WHERE company_id=?1 AND status='pending'").bind(companyId).all<{ id: string; user_id: string; device_hash: string; label: string; requested_at: string; last_attempt_at: string; attempts: number }>();
  const grace = await db.prepare("SELECT user_id,MAX(sync_until) AS until FROM user_devices WHERE company_id=?1 AND status='retired' AND sync_until>datetime('now') GROUP BY user_id").bind(companyId).all<{ user_id: string; until: string }>();
  const deviceByUser = new Map(devices.results.map((row) => [row.user_id, row]));
  const requestByUser = new Map(requests.results.map((row) => [row.user_id, row]));
  const graceByUser = new Map(grace.results.map((row) => [row.user_id, row.until]));
  return users.results.map((user) => {
    const device = deviceByUser.get(user.id);
    const request = requestByUser.get(user.id);
    return {
      userId: user.id, username: user.username, role: user.role, regionName: user.region_name,
      device: device ? { id: device.id, label: device.label, boundAt: device.bound_at, lastSeenAt: device.last_seen_at } : null,
      pendingRequest: request ? { id: request.id, label: request.label, code: deviceShortCode(request.device_hash), requestedAt: request.requested_at, lastAttemptAt: request.last_attempt_at, attempts: request.attempts } : null,
      syncUntil: graceByUser.get(user.id) ?? null,
    };
  });
}

export async function listDeviceEvents(db: D1Database, companyId: string, userId: string, limit = 100): Promise<DeviceEvent[]> {
  const rows = await db.prepare("SELECT id,event_type,device_label,actor_label,detail,created_at FROM device_events WHERE company_id=?1 AND user_id=?2 ORDER BY created_at DESC,rowid DESC LIMIT ?3")
    .bind(companyId, userId, limit).all<{ id: string; event_type: string; device_label: string | null; actor_label: string; detail: string | null; created_at: string }>();
  return rows.results.map((row) => ({ id: row.id, type: row.event_type, deviceLabel: row.device_label, actorLabel: row.actor_label, detail: row.detail, createdAt: row.created_at }));
}

export async function findBoundUser(db: D1Database, companyId: string, userId: string, boundRoles: readonly string[]): Promise<{ id: string; username: string; role: string } | null> {
  const marks = boundRoles.map((_, index) => `?${index + 3}`).join(",");
  return db.prepare(`SELECT id,username,role FROM users WHERE company_id=?1 AND id=?2 AND role IN (${marks})`).bind(companyId, userId, ...boundRoles).first<{ id: string; username: string; role: string }>();
}
