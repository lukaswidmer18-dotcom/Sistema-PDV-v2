/**
 * Orquestra o vínculo do Aparelho no login e na troca da senha provisória.
 * Lê o estado no banco da Empresa, aplica a regra pura (`device-binding.ts`) e devolve o que o login deve fazer.
 * As sessões vivem no banco de controle; por isso este módulo recebe os dois bancos.
 */
import { DEVICE_MESSAGES, decideDeviceLogin, describeDevice, deviceShortCode, formatSyncDeadline, hashInstallId, isDeviceBoundRole, parseInstallId, type DeviceBlockReason } from "./device-binding";
import { bindDevice, findActiveDevice, findRetiredDevice, hasRetiredDevice, isHashActiveForOtherUser, recordReleaseRequest, touchDevice } from "./device-storage";
import { d1Timestamp } from "./password-policy";

export type DeviceUser = { id: string; company_id: string; role: string };
/** `deviceCode` (6 caracteres) só vem na recusa por Aparelho não liberado: o app mostra para o Promotor conferir o pedido com o Admin. */
export type DeviceRefusal = { status: 400 | 403 | 409; body: { error: string; code: string; releaseRequested?: boolean; deviceCode?: string } };
export type DeviceState = "not_applicable" | "bound" | "pending_bind" | "sync_only";
export type DeviceGate =
  | { kind: "proceed"; deviceHash: string | null; syncOnlyUntil: string | null; state: DeviceState }
  | { kind: "refused"; refusal: DeviceRefusal };

const SELF = (user: DeviceUser) => ({ id: user.id, label: "Próprio usuário" });
const refused = (status: DeviceRefusal["status"], error: string, code: string, releaseRequested?: boolean, deviceCode?: string): DeviceGate => ({ kind: "refused", refusal: { status, body: { error, code, ...(releaseRequested ? { releaseRequested } : {}), ...(deviceCode ? { deviceCode } : {}) } } });
const blockMessage = (reason: DeviceBlockReason) => (reason === "retired" ? DEVICE_MESSAGES.retired : DEVICE_MESSAGES.blocked);

export type GateInput = { db: D1Database; user: DeviceUser; rawInstallId: unknown; userAgent: string | null | undefined; passwordChangePending: boolean; now?: Date };

/** Decide, depois da senha correta, se este Aparelho pode abrir uma sessão do usuário. Vincula no primeiro login (depois da senha pessoal). */
export async function gateDeviceLogin(input: GateInput): Promise<DeviceGate> {
  const { db, user } = input;
  if (!isDeviceBoundRole(user.role)) return { kind: "proceed", deviceHash: null, syncOnlyUntil: null, state: "not_applicable" };
  const installId = parseInstallId(input.rawInstallId);
  const hash = installId ? await hashInstallId(installId) : null;
  const label = describeDevice(input.userAgent);
  const own = await findActiveDevice(db, user.company_id, user.id);
  const decision = decideDeviceLogin({
    role: user.role, installHash: hash, own: own ? { hash: own.hash } : null,
    hashHeldByOtherUser: hash ? await isHashActiveForOtherUser(db, user.company_id, user.id, hash) : false,
    retired: hash ? await findRetiredDevice(db, user.company_id, user.id, hash) : null,
    hadRetiredDevice: own ? false : await hasRetiredDevice(db, user.company_id, user.id),
    passwordChangePending: input.passwordChangePending, now: d1Timestamp(input.now ?? new Date()),
  });
  if (decision.kind === "id_required") return refused(400, DEVICE_MESSAGES.id_required, "device_id_required");
  if (decision.kind === "blocked") {
    await recordReleaseRequest(db, user.company_id, user.id, hash as string, label);
    return refused(403, `${blockMessage(decision.reason)} Código deste Aparelho: ${deviceShortCode(hash as string)}.`, "device_not_authorized", true, deviceShortCode(hash as string));
  }
  if (decision.kind === "sync_only") return { kind: "proceed", deviceHash: hash, syncOnlyUntil: decision.until, state: "sync_only" };
  if (decision.bind) {
    try { await bindDevice(db, user.company_id, user.id, hash as string, label, SELF(user)); }
    catch { return refused(409, "Não foi possível vincular este Aparelho agora. Tente entrar de novo.", "device_bind_conflict"); }
    return { kind: "proceed", deviceHash: hash, syncOnlyUntil: null, state: "bound" };
  }
  if (own) await touchDevice(db, user.company_id, own.id);
  return { kind: "proceed", deviceHash: hash, syncOnlyUntil: null, state: own ? "bound" : "pending_bind" };
}

/** Sessão aberta com a senha provisória guardou o Aparelho; depois da troca da senha ele é vinculado (ticket 15, comentário de 08/12). */
export async function bindAfterPasswordChange(db: D1Database, control: D1Database, user: DeviceUser, tokenHash: string | null, userAgent: string | null | undefined): Promise<DeviceRefusal | null> {
  if (!isDeviceBoundRole(user.role) || !tokenHash) return null;
  const session = await control.prepare("SELECT device_hash FROM sessions WHERE token_hash=?1 AND user_id=?2").bind(tokenHash, user.id).first<{ device_hash: string | null }>();
  if (!session?.device_hash) return null;
  const own = await findActiveDevice(db, user.company_id, user.id);
  if (own) return own.hash === session.device_hash ? null : refusal403(session.device_hash);
  if (await isHashActiveForOtherUser(db, user.company_id, user.id, session.device_hash)) {
    await recordReleaseRequest(db, user.company_id, user.id, session.device_hash, describeDevice(userAgent));
    return refusal403(session.device_hash);
  }
  try { await bindDevice(db, user.company_id, user.id, session.device_hash, describeDevice(userAgent), SELF(user)); return null; }
  catch { return { status: 409, body: { error: "Não foi possível vincular este Aparelho agora. Tente entrar de novo.", code: "device_bind_conflict" } }; }
}
const refusal403 = (hash: string): DeviceRefusal => ({ status: 403, body: { error: DEVICE_MESSAGES.blocked, code: "device_not_authorized", releaseRequested: true, deviceCode: deviceShortCode(hash) } });

/**
 * Estado do Aparelho da sessão atual, para o app decidir a tela depois de fechar e reabrir (`GET /me`).
 * `bound`: este Aparelho é o vinculado; `pending_bind`: ainda com a senha provisória, o vínculo nasce na troca da senha;
 * `sync_only`: Aparelho substituído dentro do prazo de envio.
 */
export async function currentDeviceState(db: D1Database, user: DeviceUser, session: { deviceHash: string | null; syncOnlyUntil: string | null }): Promise<DeviceState> {
  if (!isDeviceBoundRole(user.role)) return "not_applicable";
  if (session.syncOnlyUntil) return "sync_only";
  const own = await findActiveDevice(db, user.company_id, user.id);
  return own && session.deviceHash && own.hash === session.deviceHash ? "bound" : "pending_bind";
}

/**
 * Depois de Liberação ou desvinculação: as sessões do usuário que não são do Aparelho vigente passam a só enviar pendências até `until`,
 * ou caem na hora quando `until` é `null` (o Admin cortou o envio). `keepHash` é o Aparelho que continua com acesso total, se houver.
 */
export async function restrictOtherSessions(control: D1Database, userId: string, keepHash: string | null, until: string | null): Promise<void> {
  const keep = keepHash ?? "";
  if (until === null) {
    await control.prepare("DELETE FROM sessions WHERE user_id=?1 AND (device_hash IS NULL OR device_hash<>?2)").bind(userId, keep).run();
    return;
  }
  await control.prepare("UPDATE sessions SET sync_only_until=?3 WHERE user_id=?1 AND (device_hash IS NULL OR device_hash<>?2) AND sync_only_until IS NULL").bind(userId, keep, until).run();
}

export function syncOnlyNotice(until: string): string { return `${DEVICE_MESSAGES.syncOnly} ${formatSyncDeadline(until)}.`; }
export { DEVICE_MESSAGES };
