/**
 * Bloqueio por tentativas de login (spec acesso-e-termo, ticket 03; migration 0036, banco de controle).
 *
 * Um contador por nome digitado (existente ou não), numa janela de 15 minutos: o 5º erro bloqueia por 15 minutos e o bloqueio
 * expira sozinho. A partir do 3º erro na janela o login exige Turnstile (ver login-guard.ts). Login correto e redefinição de
 * senha apagam o contador. O nome nunca é gravado, só o hash de "escopo:nome".
 */
import { toDbTimestamp } from "./scheduled-time";

export type LoginScope = "user" | "master";

export const LOGIN_WINDOW_MINUTES = 15;
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCK_MINUTES = 15;
/** Erros na janela a partir dos quais o login só prossegue com Turnstile válido. */
export const LOGIN_CHALLENGE_AFTER = 3;
/** Contadores parados há mais que isto são apagados pela rotina diária. */
export const LOGIN_ATTEMPTS_RETENTION_HOURS = 24;
/** Nome digitado acima disto não vira chave: nenhuma pessoa cadastrada tem nome assim. */
const MAX_SUBJECT_LENGTH = 200;

export type LoginAttemptStatus = { locked: boolean; failures: number; needsChallenge: boolean };

const minutesFrom = (now: Date, minutes: number) => toDbTimestamp(new Date(now.getTime() + minutes * 60_000));

async function subjectHash(scope: LoginScope, subject: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${scope}:${subject.slice(0, MAX_SUBJECT_LENGTH)}`);
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type AttemptRow = { failures: number; window_started_at: string; locked_until: string | null };

/** Situação do contador no instante `now`: bloqueio vencido ou janela vencida valem como zero erros. */
export function statusFromRow(row: AttemptRow | null, now: Date): LoginAttemptStatus {
  if (!row) return { locked: false, failures: 0, needsChallenge: false };
  const stamp = toDbTimestamp(now);
  if (row.locked_until) {
    return row.locked_until > stamp
      ? { locked: true, failures: row.failures, needsChallenge: true }
      : { locked: false, failures: 0, needsChallenge: false };
  }
  if (row.window_started_at <= minutesFrom(now, -LOGIN_WINDOW_MINUTES)) return { locked: false, failures: 0, needsChallenge: false };
  return { locked: false, failures: row.failures, needsChallenge: row.failures >= LOGIN_CHALLENGE_AFTER };
}

export async function loginAttemptStatus(db: D1Database, scope: LoginScope, subject: string, now: Date = new Date()): Promise<LoginAttemptStatus> {
  const row = await db.prepare("SELECT failures,window_started_at,locked_until FROM login_attempts WHERE subject_hash=?1")
    .bind(await subjectHash(scope, subject)).first<AttemptRow>();
  return statusFromRow(row, now);
}

/**
 * Soma um erro em uma única instrução SQL, então erros simultâneos não se perdem na contagem. A linha vencida (janela ou bloqueio
 * passados) recomeça em 1 erro; o 5º erro de uma janela viva grava o fim do bloqueio. Devolve a nova contagem e se este erro foi o
 * que bloqueou (`lockedNow`: exatamente o 5º, então o aviso de bloqueio sai uma vez por bloqueio).
 */
export async function recordLoginFailure(db: D1Database, scope: LoginScope, subject: string, now: Date = new Date()): Promise<{ failures: number; lockedNow: boolean }> {
  const stamp = toDbTimestamp(now);
  const windowCutoff = minutesFrom(now, -LOGIN_WINDOW_MINUTES);
  const lockUntil = minutesFrom(now, LOGIN_LOCK_MINUTES);
  const expired = "((locked_until IS NOT NULL AND locked_until <= ?3) OR (locked_until IS NULL AND window_started_at <= ?4))";
  const row = await db.prepare(`INSERT INTO login_attempts (subject_hash,scope,failures,window_started_at,locked_until,updated_at)
    VALUES (?1,?2,1,?3,NULL,?3)
    ON CONFLICT(subject_hash) DO UPDATE SET
      failures = CASE WHEN ${expired} THEN 1 ELSE failures + 1 END,
      window_started_at = CASE WHEN ${expired} THEN ?3 ELSE window_started_at END,
      locked_until = CASE WHEN ${expired} THEN NULL WHEN failures + 1 >= ?5 THEN ?6 ELSE locked_until END,
      updated_at = ?3
    RETURNING failures`)
    .bind(await subjectHash(scope, subject), scope, stamp, windowCutoff, LOGIN_MAX_FAILURES, lockUntil).first<{ failures: number }>();
  const failures = Number(row?.failures ?? 0);
  return { failures, lockedNow: failures === LOGIN_MAX_FAILURES };
}

/** Login correto ou senha redefinida: o contador volta a zero e a conta, se estava bloqueada, destrava na hora. */
export async function clearLoginFailures(db: D1Database, scope: LoginScope, subject: string): Promise<void> {
  await db.prepare("DELETE FROM login_attempts WHERE subject_hash=?1").bind(await subjectHash(scope, subject)).run();
}

/** Rotina diária: apaga contadores parados há mais de 24 horas (janela e bloqueio já venceram). Devolve quantos apagou. */
export async function purgeLoginAttempts(db: D1Database, now: Date = new Date()): Promise<{ purged: number }> {
  const cutoff = minutesFrom(now, -LOGIN_ATTEMPTS_RETENTION_HOURS * 60);
  const result = await db.prepare("DELETE FROM login_attempts WHERE updated_at < ?1").bind(cutoff).run();
  return { purged: Number(result.meta.changes ?? 0) };
}

/** Limite por IP (binding Rate Limiting do Worker). Sem o binding ou com falha dele o login segue: o limite é uma camada a mais, não o único freio. */
export async function allowLoginFromIp(limiter: { limit(options: { key: string }): Promise<{ success: boolean }> } | undefined, ip: string | null | undefined, scope: LoginScope): Promise<boolean> {
  if (!limiter) return true;
  try {
    return (await limiter.limit({ key: `${scope}-login:${ip || "desconhecido"}` })).success;
  } catch {
    return true;
  }
}
