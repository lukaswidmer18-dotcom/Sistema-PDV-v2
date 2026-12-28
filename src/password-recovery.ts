/**
 * Recuperação de senha por e-mail (ticket 34, parte 2; migration 0058, banco de controle).
 *
 * O link leva um token aleatório de uso único, válido por 30 minutos; o banco guarda só o hash. O envio fica atrás de
 * `RecoveryMailer`: enquanto não há provedor (parte 3), nada é enviado e a tela continua mandando pedir ao Admin.
 */
import { d1Timestamp } from "./password-policy";

export type RecoveryMessage = { to: string; subject: string; text: string };
export interface RecoveryMailer { send(message: RecoveryMessage): Promise<void> }
export type RecoveryEnv = { RECOVERY_MAILER?: RecoveryMailer; APP_URL?: string; TURNSTILE_SECRET?: string; TURNSTILE_SITE_KEY?: string };
export type RecoveryConfig = { mailer: RecoveryMailer; appUrl: string; secret: string; siteKey: string };

export const RECOVERY_TTL_MINUTES = 30;
export const RECOVERY_REQUESTS_PER_HOUR = 3;
export const RECOVERY_PATH = "/redefinir-senha";
export const RECOVERY_TURNSTILE_ACTION = "password_recovery";

/** Só há recuperação por link com envio, endereço do app e Turnstile configurados. */
export function recoveryConfig(env: RecoveryEnv): RecoveryConfig | null {
  const { RECOVERY_MAILER: mailer, APP_URL: appUrl, TURNSTILE_SECRET: secret, TURNSTILE_SITE_KEY: siteKey } = env;
  return mailer && appUrl && secret && siteKey ? { mailer, appUrl, secret, siteKey } : null;
}

async function sha256(value: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Retrato do que o link pode substituir: mudou a senha ou o e-mail, o link antigo morre. */
export function accountStamp(account: { password_hash: string | null; email: string | null }): Promise<string> {
  return sha256(JSON.stringify([account.password_hash, account.email]));
}

/** O token vai depois do `#`, que o navegador não manda ao servidor nem como referência. O endereço nunca vem do pedido. */
export function recoveryMessage(input: { appUrl: string; to: string; name: string; token: string }): RecoveryMessage {
  const link = `${new URL(RECOVERY_PATH, input.appUrl).toString()}#${input.token}`;
  return {
    to: input.to,
    subject: "Redefinir sua senha do Primor",
    text: [
      `Olá, ${input.name}.`,
      `Para criar uma senha nova, abra o link abaixo. Ele vale por ${RECOVERY_TTL_MINUTES} minutos e só funciona uma vez.`,
      link,
      "Se você não pediu, ignore este e-mail: sua senha continua a mesma.",
    ].join("\n\n"),
  };
}

/** Conta o pedido do nome digitado, exista ou não, e diz se ele ainda cabe na hora. */
export async function allowRecoveryRequest(db: D1Database, usernameKey: string, now: Date = new Date()): Promise<boolean> {
  const stamp = d1Timestamp(now);
  const cutoff = d1Timestamp(new Date(now.getTime() - 60 * 60_000));
  const row = await db.prepare(`INSERT INTO password_recovery_limits (subject_hash,requests,window_started_at) VALUES (?1,1,?2)
    ON CONFLICT(subject_hash) DO UPDATE SET
      requests = CASE WHEN window_started_at <= ?3 THEN 1 ELSE requests + 1 END,
      window_started_at = CASE WHEN window_started_at <= ?3 THEN ?2 ELSE window_started_at END
    RETURNING requests`)
    .bind(await sha256(usernameKey.slice(0, 200)), stamp, cutoff).first<{ requests: number }>();
  return Number(row?.requests ?? 0) <= RECOVERY_REQUESTS_PER_HOUR;
}

/** Cria o link da pessoa, anulando o anterior, e aproveita para apagar o que já venceu. */
export async function issueRecoveryToken(db: D1Database, userId: string, stamp: string, now: Date = new Date()): Promise<string> {
  const token = newToken();
  const expires = d1Timestamp(new Date(now.getTime() + RECOVERY_TTL_MINUTES * 60_000));
  await db.batch([
    db.prepare("DELETE FROM password_reset_tokens WHERE user_id=?1 OR expires_at<=?2").bind(userId, d1Timestamp(now)),
    db.prepare("DELETE FROM password_recovery_limits WHERE window_started_at<=?1").bind(d1Timestamp(new Date(now.getTime() - 24 * 60 * 60_000))),
    db.prepare("INSERT INTO password_reset_tokens (token_hash,user_id,account_stamp,expires_at) VALUES (?1,?2,?3,?4)").bind(await sha256(token), userId, stamp, expires),
  ]);
  return token;
}

export async function findRecoveryToken(db: D1Database, token: string, now: Date = new Date()): Promise<{ userId: string; stamp: string } | null> {
  const row = await db.prepare("SELECT user_id,account_stamp FROM password_reset_tokens WHERE token_hash=?1 AND expires_at>?2")
    .bind(await sha256(token), d1Timestamp(now)).first<{ user_id: string; account_stamp: string }>();
  return row ? { userId: row.user_id, stamp: row.account_stamp } : null;
}

/** Gasta o link. Só um de dois pedidos simultâneos recebe true. */
export async function consumeRecoveryToken(db: D1Database, token: string): Promise<boolean> {
  const row = await db.prepare("DELETE FROM password_reset_tokens WHERE token_hash=?1 RETURNING user_id").bind(await sha256(token)).first();
  return row !== null;
}
