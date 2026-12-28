/**
 * Rotas do rosto ou digital (ticket 33; src/passkeys.ts). As mesmas para as contas das Empresas (`/passkeys`) e para o Master
 * (`/master/passkeys`):
 *
 *  POST /passkeys/login/options   sem sessão: desafio de entrada
 *  POST /passkeys/login           sem sessão: confere a assinatura e abre a sessão
 *  GET  /passkeys                 aparelhos cadastrados da própria pessoa
 *  POST /passkeys/options         com sessão e a senha: desafio de cadastro
 *  POST /passkeys                 com sessão: grava o aparelho
 *  DELETE /passkeys/:id           com sessão: remove um aparelho próprio
 *
 * A autenticação, a conferência da senha e a abertura da sessão chegam por injeção, uma por tipo de conta.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { readJsonObject } from "./json-body";
import { beginLogin, beginRegistration, finishLogin, finishRegistration, listPasskeys, passkeyLabel, relyingParty, removePasskey, type PasskeyScope } from "./passkeys";

export type PasskeyRouteEnv = { Bindings: { DB: D1Database }; Variables: Record<string, unknown> };
/** `userName` é o nome que o aparelho mostra na hora de escolher a conta. */
export type PasskeyActor = { id: string; userName: string; passwordHash: string | null };

export interface PasskeyAccount<E extends PasskeyRouteEnv> {
  scope: PasskeyScope;
  prefix: string;
  /** Devolve quem está na sessão ou a recusa pronta (sem sessão, suporte, senha provisória). */
  actor: (c: Context<E>) => Promise<PasskeyActor | Response>;
  /** Confere a senha antes de cadastrar; devolver uma resposta recusa o pedido. */
  confirmPassword: (c: Context<E>, actor: PasskeyActor, password: unknown) => Promise<Response | null>;
  /** Abre a sessão de quem assinou, se a conta ainda puder entrar. */
  openSession: (c: Context<E>, ownerId: string, deviceId: unknown) => Promise<Response>;
  onChange?: (c: Context<E>, actor: PasskeyActor, change: "added" | "removed") => Promise<void>;
}

export interface PasskeyRouteDeps<E extends PasskeyRouteEnv> {
  accounts: readonly PasskeyAccount<E>[];
  /** Limite por IP da entrada, o mesmo do login com senha. */
  beforeAttempt: (c: Context<E>, scope: PasskeyScope) => Promise<Response | null>;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;
const BAD_BODY = { error: "Corpo da requisição inválido" } as const;
export const PASSKEY_LOGIN_REFUSED = { error: "Não foi possível entrar por aqui. Use usuário e senha.", code: "passkey_refused" } as const;

export function createPasskeyRoutes<E extends PasskeyRouteEnv>(deps: PasskeyRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  for (const account of deps.accounts) {
    const { scope, prefix } = account;

    routes.post(`${prefix}/login/options`, async (c) => {
      const slowedDown = await deps.beforeAttempt(c, scope);
      if (slowedDown) return slowedDown;
      return c.json(await beginLogin(c.env.DB, scope, relyingParty(c.req.url)), 200, PRIVATE);
    });

    routes.post(`${prefix}/login`, async (c) => {
      const slowedDown = await deps.beforeAttempt(c, scope);
      if (slowedDown) return slowedDown;
      const body = await readJsonObject<{ challengeId?: unknown; response?: unknown; deviceId?: unknown }>(c.req);
      if (!body) return c.json(BAD_BODY, 400);
      const ownerId = await finishLogin(c.env.DB, scope, { challengeId: body.challengeId, response: body.response }, relyingParty(c.req.url));
      return ownerId ? account.openSession(c, ownerId, body.deviceId) : c.json(PASSKEY_LOGIN_REFUSED, 401);
    });

    routes.get(prefix, async (c) => {
      const actor = await account.actor(c);
      if (actor instanceof Response) return actor;
      return c.json({ passkeys: await listPasskeys(c.env.DB, { scope, id: actor.id }) }, 200, PRIVATE);
    });

    routes.post(`${prefix}/options`, async (c) => {
      const actor = await account.actor(c);
      if (actor instanceof Response) return actor;
      const body = await readJsonObject<{ password?: unknown }>(c.req);
      if (!body) return c.json(BAD_BODY, 400);
      const refused = await account.confirmPassword(c, actor, body.password);
      if (refused) return refused;
      const started = await beginRegistration(c.env.DB, { scope, id: actor.id }, actor.userName, relyingParty(c.req.url));
      if (!started) return c.json({ error: "Limite de aparelhos atingido. Remova um para cadastrar outro." }, 409);
      return c.json(started, 200, PRIVATE);
    });

    routes.post(prefix, async (c) => {
      const actor = await account.actor(c);
      if (actor instanceof Response) return actor;
      const body = await readJsonObject<{ challengeId?: unknown; response?: unknown }>(c.req);
      if (!body) return c.json(BAD_BODY, 400);
      const saved = await finishRegistration(c.env.DB, { scope, id: actor.id }, { challengeId: body.challengeId, response: body.response }, relyingParty(c.req.url), passkeyLabel(c.req.header("user-agent")));
      // 422, não 401: a sessão continua válida e só o cadastro falhou.
      if (!saved) return c.json({ error: "Não foi possível cadastrar este aparelho. Tente de novo." }, 422);
      await account.onChange?.(c, actor, "added");
      return c.json({ ok: true }, 201, PRIVATE);
    });

    routes.delete(`${prefix}/:passkeyId`, async (c) => {
      const actor = await account.actor(c);
      if (actor instanceof Response) return actor;
      if (!await removePasskey(c.env.DB, { scope, id: actor.id }, c.req.param("passkeyId") ?? "")) return c.json({ error: "Aparelho não encontrado" }, 404);
      await account.onChange?.(c, actor, "removed");
      return c.json({ ok: true }, 200, PRIVATE);
    });
  }
  return routes;
}
