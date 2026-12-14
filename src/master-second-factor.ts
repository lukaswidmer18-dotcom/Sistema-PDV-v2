/**
 * Segundo fator no login do Master (spec acesso-e-termo, ticket 06; migration 0037, banco de controle).
 *
 * A configuração do autenticador já existia (`/master/mfa/setup` e `/confirm`, migration 0011). Aqui entra o que faltava: a senha
 * certa de um Master com autenticador ativo devolve um desafio e só o código (ou um código de recuperação) abre a sessão.
 * Mesma regra dos usuários da Empresa: desafio de uso único, 5 minutos, 5 tentativas gastas antes de conferir, código do
 * aplicativo só vale se o passo for maior que o último aceito, recuperação vale uma vez. O núcleo (TOTP, cifra, códigos) é o de
 * `second-factor.ts`, comum aos dois. Trocar a senha não mexe no autenticador.
 */
import { decryptSecret, hashRecoveryCode, matchTotpStep, normalizeRecoveryCode, type CipherKey } from "./second-factor";
import { CHALLENGE_MAX_ATTEMPTS, CHALLENGE_TTL_MINUTES } from "./user-second-factor";

const context = (masterId: string) => `master:${masterId}`;
const sha256 = (value: string) => hashRecoveryCode(value);

export async function masterRecoveryCodesRemaining(db: D1Database, masterId: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM master_recovery_codes WHERE master_user_id=?1 AND used_at IS NULL").bind(masterId).first<{ n: number }>();
  return Number(row?.n ?? 0);
}

/** Desafio de uso único: o token vai ao navegador, o banco guarda só o resumo. Aproveita para limpar os vencidos. */
export async function createMasterChallenge(db: D1Database, masterId: string): Promise<string> {
  await db.prepare("DELETE FROM master_login_challenges WHERE expires_at<=datetime('now')").run();
  const token = crypto.randomUUID() + crypto.randomUUID();
  await db.prepare(`INSERT INTO master_login_challenges (id,master_user_id,token_hash,expires_at) VALUES (?1,?2,?3,datetime('now','+${CHALLENGE_TTL_MINUTES} minutes'))`)
    .bind(crypto.randomUUID(), masterId, await sha256(token)).run();
  return token;
}

export type MasterRedeem =
  | { ok: true; masterId: string; usedRecoveryCode: boolean; recoveryCodesRemaining?: number }
  /** `masterId` só vem quando o desafio existia e o código estava errado: quem chama conta o erro no bloqueio do login. */
  | { ok: false; reason: "invalid_challenge" | "wrong_code" | "key_mismatch"; masterId?: string };

type ChallengeRow = { id: string; master_user_id: string; attempts: number };

export async function redeemMasterChallenge(db: D1Database, key: CipherKey, challengeToken: unknown, answer: { code?: unknown; recoveryCode?: unknown }): Promise<MasterRedeem> {
  if (typeof challengeToken !== "string" || challengeToken.length < 32 || challengeToken.length > 200) return { ok: false, reason: "invalid_challenge" };
  const tokenHash = await sha256(challengeToken);
  const spent = await db.prepare("UPDATE master_login_challenges SET attempts=attempts+1 WHERE token_hash=?1 AND expires_at>datetime('now') AND attempts<?2").bind(tokenHash, CHALLENGE_MAX_ATTEMPTS).run();
  if (!Number(spent.meta.changes ?? 0)) return { ok: false, reason: "invalid_challenge" };
  const challenge = await db.prepare("SELECT id,master_user_id,attempts FROM master_login_challenges WHERE token_hash=?1").bind(tokenHash).first<ChallengeRow>();
  if (!challenge) return { ok: false, reason: "invalid_challenge" };
  const failed = async (reason: "wrong_code" | "key_mismatch"): Promise<MasterRedeem> => {
    if (challenge.attempts >= CHALLENGE_MAX_ATTEMPTS) await db.prepare("DELETE FROM master_login_challenges WHERE id=?1").bind(challenge.id).run();
    return { ok: false, reason, masterId: challenge.master_user_id };
  };
  const finish = async (extra: { usedRecoveryCode: boolean; recoveryCodesRemaining?: number }): Promise<MasterRedeem> => {
    const consumed = await db.prepare("DELETE FROM master_login_challenges WHERE id=?1").bind(challenge.id).run();
    if (!Number(consumed.meta.changes ?? 0)) return { ok: false, reason: "invalid_challenge" };
    return { ok: true, masterId: challenge.master_user_id, ...extra };
  };

  if (answer.recoveryCode !== undefined && answer.recoveryCode !== null && answer.recoveryCode !== "") {
    const recovery = normalizeRecoveryCode(answer.recoveryCode);
    if (!recovery) return failed("wrong_code");
    const used = await db.prepare("UPDATE master_recovery_codes SET used_at=datetime('now') WHERE master_user_id=?1 AND code_hash=?2 AND used_at IS NULL").bind(challenge.master_user_id, await sha256(recovery)).run();
    if (!Number(used.meta.changes ?? 0)) return failed("wrong_code");
    return finish({ usedRecoveryCode: true, recoveryCodesRemaining: await masterRecoveryCodesRemaining(db, challenge.master_user_id) });
  }

  const factor = await db.prepare("SELECT mfa_secret_ciphertext AS secret FROM master_users WHERE id=?1 AND mfa_enabled=1 AND active=1").bind(challenge.master_user_id).first<{ secret: string | null }>();
  if (!factor?.secret) return failed("wrong_code");
  let secret: string;
  try { secret = await decryptSecret(key, factor.secret, context(challenge.master_user_id)); } catch { return failed("key_mismatch"); }
  const step = await matchTotpStep(secret, answer.code);
  if (step === null) return failed("wrong_code");
  const advanced = await db.prepare("UPDATE master_users SET last_totp_step=?1 WHERE id=?2 AND mfa_enabled=1 AND (last_totp_step IS NULL OR last_totp_step<?1)").bind(step, challenge.master_user_id).run();
  if (!Number(advanced.meta.changes ?? 0)) return failed("wrong_code");
  return finish({ usedRecoveryCode: false });
}
