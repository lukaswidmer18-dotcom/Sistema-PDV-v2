/**
 * Rotas da recuperação de senha por e-mail (ticket 34, parte 2). Todas sem sessão:
 *
 *  GET  /password-recovery           diz se há recuperação por link neste ambiente e a chave do Turnstile
 *  POST /password-recovery/request   pede o link pelo nome de login; a resposta é a mesma exista a conta ou não
 *  POST /password-recovery/reset     troca a senha com o token do link
 *
 * Vale só para as contas das Empresas; a do Master fica como está. A Diretoria também fica fora: a senha dela só o
 * dono do produto redefine, e o e-mail dela foi digitado por quem criou a conta.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { readJsonObject } from "./json-body";
import { clearLoginFailures } from "./login-throttle";
import { removeAllPasskeys } from "./passkeys";
import { accountStamp, allowRecoveryRequest, consumeRecoveryToken, findRecoveryToken, issueRecoveryToken, recoveryConfig, recoveryMessage, RECOVERY_TURNSTILE_ACTION, type RecoveryConfig, type RecoveryEnv } from "./password-recovery";
import { recordSecurityEvent } from "./security-log";
import { verifyTurnstile } from "./turnstile";

export type RecoveryRouteEnv = { Bindings: RecoveryEnv & { DB: D1Database }; Variables: Record<string, unknown> };

export interface RecoveryRouteDeps<E extends RecoveryRouteEnv> {
  /** Limite por IP, o mesmo binding do login. Devolve a recusa pronta ou null. */
  beforeAttempt: (c: Context<E>) => Promise<Response | null>;
  companyDatabase: (c: Context<E>, companyId: string) => Promise<D1Database>;
  syncAuthUser: (c: Context<E>, db: D1Database, userId: string) => Promise<void>;
  hashPassword: (password: string) => Promise<string>;
  validNewPassword: (password: unknown, username: string) => boolean;
  personNameKey: (value: string) => string;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;
const BAD_BODY = { error: "Corpo da requisição inválido" } as const;
const UNAVAILABLE = { error: "A recuperação por e-mail não está disponível. Peça ao seu Admin." } as const;
const REQUESTED = { message: "Se a conta existir e tiver e-mail cadastrado, o link chega em alguns minutos." } as const;
const INVALID_LINK = { error: "Link inválido ou vencido. Peça outro." } as const;

type Account = { id: string; company_id: string; username: string; email: string | null; password_hash: string | null };
const ACTIVE_ACCOUNT = "SELECT u.id,u.company_id,u.username,u.email,u.password_hash FROM auth_users u JOIN companies c ON c.id=u.company_id JOIN customers cu ON cu.id=c.customer_id WHERE u.active=1 AND u.role<>'diretoria' AND c.status='active' AND cu.status='active'";

/** Depois da resposta, para o tempo dela não dizer se a conta existe. Sem contexto de execução (testes), espera. */
async function afterResponse<E extends RecoveryRouteEnv>(c: Context<E>, task: Promise<void>): Promise<void> {
  try {
    c.executionCtx.waitUntil(task);
  } catch {
    await task;
  }
}

export function createPasswordRecoveryRoutes<E extends RecoveryRouteEnv>(deps: RecoveryRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();

  async function sendLink(c: Context<E>, config: RecoveryConfig, usernameKey: string): Promise<void> {
    try {
      if (!await allowRecoveryRequest(c.env.DB, usernameKey)) return;
      const account = await c.env.DB.prepare(`${ACTIVE_ACCOUNT} AND u.username_key=?1`).bind(usernameKey).first<Account>();
      if (!account?.email) return;
      const token = await issueRecoveryToken(c.env.DB, account.id, await accountStamp(account));
      await config.mailer.send(recoveryMessage({ appUrl: config.appUrl, to: account.email, name: account.username, token }));
    } catch (error) {
      // Só o tipo do erro: a mensagem de um provedor pode repetir o endereço ou o texto com o link.
      console.error("password_recovery.send_failed", { reason: error instanceof Error ? error.name : "desconhecido" });
    }
  }

  routes.get("/password-recovery", (c) => {
    const config = recoveryConfig(c.env);
    return c.json({ available: config !== null, siteKey: config?.siteKey ?? null }, 200, PRIVATE);
  });

  routes.post("/password-recovery/request", async (c) => {
    const config = recoveryConfig(c.env);
    if (!config) return c.json(UNAVAILABLE, 503);
    const slowedDown = await deps.beforeAttempt(c);
    if (slowedDown) return slowedDown;
    const body = await readJsonObject<{ username?: unknown }>(c.req);
    if (!body) return c.json(BAD_BODY, 400);
    const username = typeof body.username === "string" ? body.username.trim().replace(/\s+/g, " ") : "";
    if (!username) return c.json({ error: "Informe o seu nome de login" }, 400);
    const human = await verifyTurnstile({ secret: config.secret, token: c.req.header("x-turnstile-token"), remoteIp: c.req.header("CF-Connecting-IP"), expectedAction: RECOVERY_TURNSTILE_ACTION, expectedHostname: new URL(c.req.url).hostname });
    if (!human.ok) {
      return human.reason === "unavailable"
        ? c.json({ error: "A verificação de segurança está indisponível. Tente de novo em alguns minutos." }, 503)
        : c.json({ error: "Confirme a verificação de segurança para continuar." }, 403);
    }
    await afterResponse(c, sendLink(c, config, deps.personNameKey(username)));
    return c.json(REQUESTED, 200, PRIVATE);
  });

  routes.post("/password-recovery/reset", async (c) => {
    const slowedDown = await deps.beforeAttempt(c);
    if (slowedDown) return slowedDown;
    const body = await readJsonObject<{ token?: unknown; password?: unknown; confirmation?: unknown }>(c.req);
    if (!body) return c.json(BAD_BODY, 400);
    const token = typeof body.token === "string" ? body.token.slice(0, 200) : "";
    const link = token ? await findRecoveryToken(c.env.DB, token) : null;
    if (!link) return c.json(INVALID_LINK, 400);
    const account = await c.env.DB.prepare(`${ACTIVE_ACCOUNT} AND u.id=?1`).bind(link.userId).first<Account>();
    if (!account || await accountStamp(account) !== link.stamp) return c.json(INVALID_LINK, 400);
    // A senha é conferida antes de gastar o link: uma senha fraca não obriga a pedir outro.
    if (!deps.validNewPassword(body.password, account.username) || body.password !== body.confirmation) {
      return c.json({ error: "A nova senha deve ter 8-128 caracteres, não ser óbvia e coincidir nos dois campos" }, 400);
    }
    const db = await deps.companyDatabase(c, account.company_id);
    // O Admin grava primeiro no banco da Empresa: o retrato é conferido lá também, e a gravação só vale se nada mudou desde então.
    const local = await db.prepare("SELECT active,password_hash,email FROM users WHERE id=?1 AND company_id=?2").bind(account.id, account.company_id).first<{ active: number; password_hash: string | null; email: string | null }>();
    if (!local?.active || await accountStamp(local) !== link.stamp) return c.json(INVALID_LINK, 400);
    const passwordHash = await deps.hashPassword(body.password as string);
    if (!await consumeRecoveryToken(c.env.DB, token)) return c.json(INVALID_LINK, 400);
    const updated = await db.prepare("UPDATE users SET password_hash=?1,must_change_password=0,temporary_password_expires_at=NULL,first_access_at=COALESCE(first_access_at,datetime('now')) WHERE id=?2 AND company_id=?3 AND active=1 AND password_hash IS ?4 AND email IS ?5")
      .bind(passwordHash, account.id, account.company_id, local.password_hash, local.email).run();
    if (Number(updated.meta.changes ?? 0) !== 1) return c.json(INVALID_LINK, 400);
    await deps.syncAuthUser(c, db, account.id);
    await c.env.DB.prepare("DELETE FROM sessions WHERE user_id=?1").bind(account.id).run();
    await removeAllPasskeys(c.env.DB, { scope: "user", id: account.id });
    await clearLoginFailures(c.env.DB, "user", deps.personNameKey(account.username));
    await recordSecurityEvent(c.env.DB, { companyId: account.company_id, userId: account.id, userName: account.username, type: "password_recovered", actor: { kind: "user", id: account.id, name: account.username } });
    return c.json({ ok: true }, 200, PRIVATE);
  });

  return routes;
}
