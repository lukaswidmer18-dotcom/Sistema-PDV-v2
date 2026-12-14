/**
 * Segundo fator dos usuários da Empresa no banco de controle (spec acesso-e-termo, ticket 02; migration 0035).
 * Cobre Admin, Admin Terceiro e Diretoria. A cripto e o TOTP vêm de `second-factor.ts`, comum com o Master.
 * Nenhuma função devolve a semente depois da configuração; a única saída dela é o `beginSetup`.
 */
import { decryptSecret, encryptSecret, generateRecoveryCodes, generateTotpSecret, hashRecoveryCode, importCipherKey, matchTotpStep, normalizeRecoveryCode, otpauthUri, type CipherKey } from "./second-factor";

export const CHALLENGE_TTL_MINUTES = 5;
export const CHALLENGE_MAX_ATTEMPTS = 5;
const ISSUER = "Primor";

export type FactorEnv = { USER_MFA_ENCRYPTION_KEY?: string; USER_MFA_KEY_ID?: string };

/** Chave do ambiente (segredo do Worker `USER_MFA_ENCRYPTION_KEY`, 32 bytes em base64). Sem ela o login de papel coberto fica fechado. */
export function userFactorKey(env: FactorEnv): Promise<CipherKey | null> {
  return importCipherKey(env.USER_MFA_ENCRYPTION_KEY, env.USER_MFA_KEY_ID);
}

const context = (userId: string) => `user:${userId}`;
const sha256 = (value: string) => hashRecoveryCode(value);

export async function secondFactorEnabled(db: D1Database, userId: string): Promise<boolean> {
  const row = await db.prepare("SELECT enabled_at FROM user_second_factor WHERE user_id=?1").bind(userId).first<{ enabled_at: string | null }>();
  return Boolean(row?.enabled_at);
}

export async function recoveryCodesRemaining(db: D1Database, userId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM user_recovery_codes WHERE user_id=?1 AND used_at IS NULL").bind(userId).first<{ n: number }>();
  return Number(row?.n ?? 0);
}

export type SetupStart = { ok: true; secret: string; otpauthUri: string } | { ok: false; reason: "already_enabled" };

/** Gera a semente, guarda cifrada como pendente e a mostra uma vez. Pedir de novo troca a pendente por outra. */
export async function beginSetup(db: D1Database, key: CipherKey, user: { id: string; username: string }): Promise<SetupStart> {
  if (await secondFactorEnabled(db, user.id)) return { ok: false, reason: "already_enabled" };
  const secret = generateTotpSecret();
  const pending = await encryptSecret(key, secret, context(user.id));
  await db.prepare(`INSERT INTO user_second_factor (user_id,pending_ciphertext) VALUES (?1,?2)
    ON CONFLICT(user_id) DO UPDATE SET pending_ciphertext=excluded.pending_ciphertext WHERE enabled_at IS NULL`).bind(user.id, pending).run();
  return { ok: true, secret, otpauthUri: otpauthUri(user.username, ISSUER, secret) };
}

export type SetupConfirm = { ok: true; recoveryCodes: string[] } | { ok: false; reason: "already_enabled" | "no_pending" | "bad_code" | "key_mismatch" };

/** Confirma com um código do aplicativo, ativa e entrega os 10 códigos de recuperação (única vez em que existem em texto). */
export async function confirmSetup(db: D1Database, key: CipherKey, userId: string, code: unknown, sessionTokenHash: string | null): Promise<SetupConfirm> {
  const row = await db.prepare("SELECT pending_ciphertext,enabled_at FROM user_second_factor WHERE user_id=?1").bind(userId).first<{ pending_ciphertext: string | null; enabled_at: string | null }>();
  if (row?.enabled_at) return { ok: false, reason: "already_enabled" };
  if (!row?.pending_ciphertext) return { ok: false, reason: "no_pending" };
  let secret: string;
  try { secret = await decryptSecret(key, row.pending_ciphertext, context(userId)); } catch { return { ok: false, reason: "key_mismatch" }; }
  const step = await matchTotpStep(secret, code);
  if (step === null) return { ok: false, reason: "bad_code" };
  const recoveryCodes = generateRecoveryCodes();
  const sealed = await encryptSecret(key, secret, context(userId));
  const inserts = await Promise.all(recoveryCodes.map(async (item) => db.prepare("INSERT INTO user_recovery_codes (id,user_id,code_hash) VALUES (?1,?2,?3)").bind(crypto.randomUUID(), userId, await sha256(normalizeRecoveryCode(item) as string))));
  const statements = [
    db.prepare("DELETE FROM user_recovery_codes WHERE user_id=?1").bind(userId),
    ...inserts,
    db.prepare("UPDATE user_second_factor SET secret_ciphertext=?1,pending_ciphertext=NULL,last_totp_step=?2,enabled_at=datetime('now') WHERE user_id=?3 AND enabled_at IS NULL").bind(sealed, step, userId),
  ];
  if (sessionTokenHash) statements.push(db.prepare("UPDATE sessions SET mfa_setup_pending=0 WHERE token_hash=?1 AND user_id=?2").bind(sessionTokenHash, userId));
  await db.batch(statements);
  return { ok: true, recoveryCodes };
}

export type ChallengeInput = { userId: string; deviceHash: string | null; syncOnlyUntil: string | null };

/** Desafio de uso único: o token vai ao navegador, o banco guarda só o resumo. Aproveita para limpar os vencidos. */
export async function createChallenge(db: D1Database, input: ChallengeInput): Promise<string> {
  await db.prepare("DELETE FROM login_challenges WHERE expires_at<=datetime('now')").run();
  const token = crypto.randomUUID() + crypto.randomUUID();
  await db.prepare(`INSERT INTO login_challenges (id,user_id,token_hash,device_hash,sync_only_until,expires_at)
    VALUES (?1,?2,?3,?4,?5,datetime('now','+${CHALLENGE_TTL_MINUTES} minutes'))`).bind(crypto.randomUUID(), input.userId, await sha256(token), input.deviceHash, input.syncOnlyUntil).run();
  return token;
}

export type Redeem =
  | { ok: true; userId: string; deviceHash: string | null; syncOnlyUntil: string | null; recoveryCodesRemaining?: number }
  /** `userId` só vem quando o desafio existia e o código estava errado: quem chama conta o erro no bloqueio de login. */
  | { ok: false; reason: "invalid_challenge" | "wrong_code" | "key_mismatch"; userId?: string };

type ChallengeRow = { id: string; user_id: string; device_hash: string | null; sync_only_until: string | null; attempts: number };

/**
 * Conclui o desafio com o código do aplicativo ou com um de recuperação. Cada tentativa gasta uma das 5 do desafio antes de conferir,
 * então tentativas em paralelo não escapam da conta. O código do aplicativo só vale se o passo for maior que o último aceito.
 */
export async function redeemChallenge(db: D1Database, key: CipherKey, challengeToken: unknown, answer: { code?: unknown; recoveryCode?: unknown }): Promise<Redeem> {
  if (typeof challengeToken !== "string" || challengeToken.length < 32 || challengeToken.length > 200) return { ok: false, reason: "invalid_challenge" };
  const tokenHash = await sha256(challengeToken);
  const spent = await db.prepare("UPDATE login_challenges SET attempts=attempts+1 WHERE token_hash=?1 AND expires_at>datetime('now') AND attempts<?2").bind(tokenHash, CHALLENGE_MAX_ATTEMPTS).run();
  if (!Number(spent.meta.changes ?? 0)) return { ok: false, reason: "invalid_challenge" };
  const challenge = await db.prepare("SELECT id,user_id,device_hash,sync_only_until,attempts FROM login_challenges WHERE token_hash=?1").bind(tokenHash).first<ChallengeRow>();
  if (!challenge) return { ok: false, reason: "invalid_challenge" };
  const failed = async (reason: "wrong_code" | "key_mismatch"): Promise<Redeem> => {
    if (challenge.attempts >= CHALLENGE_MAX_ATTEMPTS) await db.prepare("DELETE FROM login_challenges WHERE id=?1").bind(challenge.id).run();
    return { ok: false, reason, userId: challenge.user_id };
  };
  const finish = async (extra: { recoveryCodesRemaining?: number } = {}): Promise<Redeem> => {
    const consumed = await db.prepare("DELETE FROM login_challenges WHERE id=?1").bind(challenge.id).run();
    if (!Number(consumed.meta.changes ?? 0)) return { ok: false, reason: "invalid_challenge" };
    return { ok: true, userId: challenge.user_id, deviceHash: challenge.device_hash, syncOnlyUntil: challenge.sync_only_until, ...extra };
  };

  const recovery = normalizeRecoveryCode(answer.recoveryCode);
  if (answer.recoveryCode !== undefined && answer.recoveryCode !== null && answer.recoveryCode !== "") {
    if (!recovery) return failed("wrong_code");
    const used = await db.prepare("UPDATE user_recovery_codes SET used_at=datetime('now') WHERE user_id=?1 AND code_hash=?2 AND used_at IS NULL").bind(challenge.user_id, await sha256(recovery)).run();
    if (!Number(used.meta.changes ?? 0)) return failed("wrong_code");
    return finish({ recoveryCodesRemaining: await recoveryCodesRemaining(db, challenge.user_id) });
  }

  const factor = await db.prepare("SELECT secret_ciphertext FROM user_second_factor WHERE user_id=?1 AND enabled_at IS NOT NULL").bind(challenge.user_id).first<{ secret_ciphertext: string }>();
  if (!factor) return failed("wrong_code");
  let secret: string;
  try { secret = await decryptSecret(key, factor.secret_ciphertext, context(challenge.user_id)); } catch { return failed("key_mismatch"); }
  const step = await matchTotpStep(secret, answer.code);
  if (step === null) return failed("wrong_code");
  const advanced = await db.prepare("UPDATE user_second_factor SET last_totp_step=?1 WHERE user_id=?2 AND enabled_at IS NOT NULL AND (last_totp_step IS NULL OR last_totp_step<?1)").bind(step, challenge.user_id).run();
  if (!Number(advanced.meta.changes ?? 0)) return failed("wrong_code");
  return finish();
}

/** Limpa autenticador, códigos e desafios da pessoa e derruba todas as sessões dela. Quem chama registra quem pediu. */
export async function resetSecondFactor(db: D1Database, userId: string): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM user_second_factor WHERE user_id=?1").bind(userId),
    db.prepare("DELETE FROM user_recovery_codes WHERE user_id=?1").bind(userId),
    db.prepare("DELETE FROM login_challenges WHERE user_id=?1").bind(userId),
    db.prepare("DELETE FROM sessions WHERE user_id=?1").bind(userId),
  ]);
}
