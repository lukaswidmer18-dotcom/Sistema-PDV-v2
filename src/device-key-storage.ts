/**
 * Acesso ao banco para a chave de assinatura do Aparelho (migration 0048).
 * A chave pública mora no vínculo (`user_devices`, banco da Empresa); o banco de controle guarda só de que Empresa e usuário é cada chave
 * (`device_key_index`) e o limite de pedidos do envio sem sessão (`signed_send_limits`). Todo SQL é parametrizado e filtrado por `company_id`.
 */
import { parsePublicKey, type ParsedPublicKey, type PublicKeyJwk } from "./device-signature";
import { retiredCutoffIso, type DeviceView } from "./queue-signature";
import { SYNC_GRACE_DAYS } from "./device-binding";

/** Pedidos do envio sem sessão por chave dentro da janela; o app tenta a cada 60 s e com espera crescente, então o uso normal fica bem abaixo. */
export const SIGNED_SEND_MAX_REQUESTS = 40;
export const SIGNED_SEND_WINDOW_MINUTES = 10;

export type DeviceKeyRow = {
  id: string;
  userId: string;
  hash: string;
  status: "active" | "retired";
  /** Fim do prazo de envio do Aparelho substituído (D1, UTC); `null` para o vigente ou quando o Admin cortou o envio. */
  syncUntil: string | null;
  /** Instante em que o vínculo saiu de vigor (D1, UTC); `null` para o vigente. */
  retiredAt: string | null;
  keyId: string | null;
  publicKey: string | null;
};

type RawRow = { id: string; user_id: string; device_hash: string; status: "active" | "retired"; sync_until: string | null; retired_at: string | null; key_id: string | null; public_key: string | null };
const COLUMNS = "id,user_id,device_hash,status,sync_until,retired_at,key_id,public_key";
const toRow = (row: RawRow): DeviceKeyRow => ({
  id: row.id, userId: row.user_id, hash: row.device_hash, status: row.status, syncUntil: row.sync_until, retiredAt: row.retired_at, keyId: row.key_id, publicKey: row.public_key,
});

/** O vínculo deste usuário com o Aparelho da sessão: o vigente, ou o mais recente já substituído (sessão restrita de envio). */
export async function findDeviceForSession(db: D1Database, companyId: string, userId: string, deviceHash: string): Promise<DeviceKeyRow | null> {
  const row = await db.prepare(`SELECT ${COLUMNS} FROM user_devices WHERE company_id=?1 AND user_id=?2 AND device_hash=?3 ORDER BY (status='active') DESC,bound_at DESC,rowid DESC LIMIT 1`)
    .bind(companyId, userId, deviceHash).first<RawRow>();
  return row ? toRow(row) : null;
}

/** O vínculo cuja chave tem este identificador, dentro da Empresa e do usuário que o índice de controle apontou. */
export async function findDeviceByKeyId(db: D1Database, companyId: string, userId: string, keyId: string): Promise<DeviceKeyRow | null> {
  const row = await db.prepare(`SELECT ${COLUMNS} FROM user_devices WHERE company_id=?1 AND user_id=?2 AND key_id=?3`).bind(companyId, userId, keyId).first<RawRow>();
  return row ? toRow(row) : null;
}

export async function findKeyOwner(control: D1Database, keyId: string): Promise<{ companyId: string; userId: string } | null> {
  const row = await control.prepare("SELECT company_id,user_id FROM device_key_index WHERE key_id=?1").bind(keyId).first<{ company_id: string; user_id: string }>();
  return row ? { companyId: row.company_id, userId: row.user_id } : null;
}

/** O usuário (do banco de controle) dono da chave, com a Empresa e o Cliente ativos. Usuário desativado também volta: o prazo de envio dele é julgado à parte. */
export async function findSigningUser(control: D1Database, companyId: string, userId: string): Promise<{ id: string; companyId: string; role: string; active: boolean } | null> {
  const row = await control.prepare(`SELECT u.id,u.company_id,u.role,u.active FROM auth_users u JOIN companies c ON c.id=u.company_id JOIN customers cu ON cu.id=c.customer_id
    WHERE u.id=?1 AND u.company_id=?2 AND c.status='active' AND cu.status='active'`).bind(userId, companyId).first<{ id: string; company_id: string; role: string; active: number }>();
  return row ? { id: row.id, companyId: row.company_id, role: row.role, active: row.active === 1 } : null;
}

export type RegisterResult = { kind: "registered" } | { kind: "already" } | { kind: "mismatch" } | { kind: "taken" } | { kind: "no_device" };

/**
 * Registra a chave no vínculo vigente. Só grava quando o vínculo ainda não tem chave: a mesma chave de novo é repetição, outra chave é
 * recusada (trocar a chave exige outro Aparelho, com Liberação). O índice de controle vai primeiro, porque a chave é única entre todas as Empresas.
 */
export async function registerDeviceKey(
  control: D1Database, db: D1Database, input: { companyId: string; userId: string; deviceHash: string; keyId: string; publicKey: PublicKeyJwk },
): Promise<RegisterResult> {
  const device = await db.prepare(`SELECT id,key_id FROM user_devices WHERE company_id=?1 AND user_id=?2 AND device_hash=?3 AND status='active'`)
    .bind(input.companyId, input.userId, input.deviceHash).first<{ id: string; key_id: string | null }>();
  if (!device) return { kind: "no_device" };
  if (device.key_id) return { kind: device.key_id === input.keyId ? "already" : "mismatch" };
  try {
    await control.prepare("INSERT INTO device_key_index (key_id,company_id,user_id) VALUES (?1,?2,?3)").bind(input.keyId, input.companyId, input.userId).run();
  } catch {
    const owner = await findKeyOwner(control, input.keyId);
    if (!owner || owner.companyId !== input.companyId || owner.userId !== input.userId) return { kind: "taken" };
    // A chave já é deste usuário, mas não está no vínculo vigente: o mesmo aparelho foi vinculado de novo depois de uma Liberação (a chave ficou no
    // vínculo antigo) ou um registro anterior parou no meio. A chave passa para o vínculo vigente, para o Aparelho não ficar sem ela para sempre.
    await db.batch([
      db.prepare("UPDATE user_devices SET key_id=NULL,public_key=NULL,key_registered_at=NULL WHERE company_id=?1 AND user_id=?2 AND key_id=?3 AND id<>?4").bind(input.companyId, input.userId, input.keyId, device.id),
      db.prepare("UPDATE user_devices SET public_key=?1,key_id=?2,key_registered_at=datetime('now') WHERE id=?3 AND company_id=?4 AND key_id IS NULL").bind(JSON.stringify(input.publicKey), input.keyId, device.id, input.companyId),
    ]);
    return { kind: "registered" };
  }
  try {
    const result = await db.prepare("UPDATE user_devices SET public_key=?1,key_id=?2,key_registered_at=datetime('now') WHERE id=?3 AND company_id=?4 AND key_id IS NULL")
      .bind(JSON.stringify(input.publicKey), input.keyId, device.id, input.companyId).run();
    if (Number(result.meta?.changes ?? 0) === 0) throw new Error("vínculo mudou durante o registro da chave");
  } catch (cause) {
    // Sem a chave no vínculo o índice não pode ficar: a chave ficaria "ocupada" sem dono.
    await control.prepare("DELETE FROM device_key_index WHERE key_id=?1 AND company_id=?2 AND user_id=?3").bind(input.keyId, input.companyId, input.userId).run();
    throw cause;
  }
  return { kind: "registered" };
}

/** Conta um pedido do envio sem sessão desta chave e diz se passou do limite. A janela recomeça sozinha quando vence. */
export async function overSignedSendLimit(control: D1Database, keyId: string, now: Date = new Date()): Promise<boolean> {
  const windowStart = now.toISOString();
  const expired = new Date(now.getTime() - SIGNED_SEND_WINDOW_MINUTES * 60_000).toISOString();
  const row = await control.prepare(`INSERT INTO signed_send_limits (key_id,window_started_at,requests) VALUES (?1,?2,1)
    ON CONFLICT(key_id) DO UPDATE SET
      requests=CASE WHEN window_started_at<=?3 THEN 1 ELSE requests+1 END,
      window_started_at=CASE WHEN window_started_at<=?3 THEN ?2 ELSE window_started_at END
    RETURNING requests`).bind(keyId, windowStart, expired).first<{ requests: number }>();
  return (row?.requests ?? 1) > SIGNED_SEND_MAX_REQUESTS;
}

/**
 * Se o usuário está inativo no banco da Empresa (a fonte da verdade; `auth_users`, no controle, é só um espelho que pode estar atrasado) e desde quando.
 * Usuário que não existe mais ou sem data guardada conta como inativo sem data: nada dele é aceito.
 */
export async function findUserInactivity(db: D1Database, companyId: string, userId: string): Promise<{ inactive: boolean; at: string | null }> {
  const row = await db.prepare("SELECT active,deactivated_at FROM users WHERE id=?1 AND company_id=?2").bind(userId, companyId).first<{ active: number; deactivated_at: string | null }>();
  if (!row) return { inactive: true, at: null };
  return row.active === 0 ? { inactive: true, at: row.deactivated_at } : { inactive: false, at: null };
}

export async function parseStoredKey(row: DeviceKeyRow): Promise<ParsedPublicKey | null> {
  if (!row.publicKey) return null;
  try { return await parsePublicKey(JSON.parse(row.publicKey)); } catch { return null; }
}

/**
 * O que o julgamento precisa do vínculo. Vínculo sem chave não tem como conferir assinatura e, por isso, também não julga o instante
 * (a sessão restrita do Aparelho substituído segue como antes até a chave existir); com chave, vale o instante da Liberação.
 */
export async function deviceViewOf(row: DeviceKeyRow | null, options: { deactivatedAt: string | null; requireSignature: boolean }): Promise<DeviceView> {
  const parsed = row ? await parseStoredKey(row) : null;
  const keyed = parsed !== null && row?.keyId != null;
  return {
    keyId: keyed ? (row?.keyId ?? null) : null,
    key: keyed ? (parsed?.key ?? null) : null,
    retiredAt: keyed ? retiredCutoffIso(row?.retiredAt) : null,
    deactivatedAt: retiredCutoffIso(options.deactivatedAt),
    requireSignature: options.requireSignature,
  };
}

/** O envio sem sessão de um Aparelho substituído vale até o fim do prazo; do vigente, sempre. */
export const signedSendOpen = (row: DeviceKeyRow, now: string): boolean => row.status === "active" || (row.syncUntil !== null && row.syncUntil > now);

/** Usuário desativado ainda envia o que fez antes, por `SYNC_GRACE_DAYS` dias a contar da desativação. */
export function deactivationGraceOpen(deactivatedAt: string | null, now: Date): boolean {
  const cutoff = retiredCutoffIso(deactivatedAt);
  return cutoff !== null && now.getTime() - Date.parse(cutoff) <= SYNC_GRACE_DAYS * 24 * 60 * 60 * 1000;
}
