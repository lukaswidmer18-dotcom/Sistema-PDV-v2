/**
 * Rotas do segundo fator dos usuários da Empresa (spec acesso-e-termo, ticket 02; src/user-second-factor.ts, migration 0035).
 *
 *  POST /login/mfa                                     conclui o desafio devolvido pelo login: `{ challengeToken, code }` ou `{ challengeToken, recoveryCode }`
 *  POST /mfa/setup                                     sessão restrita ou comum de papel coberto sem autenticador: gera a semente (mostrada uma vez)
 *  POST /mfa/confirm                                   confirma com um código, ativa e entrega os 10 códigos de recuperação (única vez)
 *  POST /master/companies/:id/users/:userId/mfa/reset  Master: reinicia o autenticador de uma pessoa, derruba as sessões e registra
 *
 * Não existe rota que leia a semente nem que reinicie o autenticador a pedido de outro Admin. A autenticação e a abertura da
 * sessão chegam por injeção, como nas rotas de Termo e de Aparelho.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { readJsonObject } from "./json-body";
import { roleNeedsSecondFactor, type CipherKey } from "./second-factor";
import { recordSecurityEvent } from "./security-log";
import { beginSetup, confirmSetup, redeemChallenge, resetSecondFactor } from "./user-second-factor";

export type FactorRouteEnv = { Bindings: { DB: D1Database }; Variables: Record<string, unknown> };
export type FactorActor = { id: string; username: string; role: string; support_master_id?: string };

export interface FactorRouteDeps<E extends FactorRouteEnv> {
  /** Autentica a sessão; com `allowMfaSetup` aceita também a sessão restrita à configuração do autenticador. */
  requireUser: (c: Context<E>, options: { allowMfaSetup: boolean }) => Promise<FactorActor | null>;
  sessionTokenHash: (c: Context<E>) => Promise<string | null>;
  factorKey: (c: Context<E>) => Promise<CipherKey | null>;
  /** Abre a sessão completa do usuário (cookie incluído) e devolve a resposta de login. */
  completeLogin: (c: Context<E>, input: { userId: string; deviceHash: string | null; syncOnlyUntil: string | null; recoveryCodesRemaining?: number }) => Promise<Response>;
  requireMaster: (c: Context<E>) => Promise<{ id: string; username: string } | null>;
  audit: (c: Context<E>, masterId: string, action: string, options: { customerId?: string; companyId?: string; detail?: string }) => Promise<void>;
  /** Chamado antes de conferir o desafio; devolver uma resposta recusa a tentativa (limite por IP). */
  beforeAttempt?: (c: Context<E>) => Promise<Response | null>;
  /** Código errado de um desafio existente: conta como erro de login da pessoa (bloqueio por tentativas, ticket 03). */
  onCodeRefused?: (c: Context<E>, userId: string) => Promise<void>;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;
const UNAVAILABLE = { error: "A verificação em duas etapas não está disponível neste ambiente. Avise o dono do produto.", code: "second_factor_unavailable" } as const;

export function createSecondFactorRoutes<E extends FactorRouteEnv>(deps: FactorRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();

  routes.post("/login/mfa", async (c) => {
    const slowedDown = await deps.beforeAttempt?.(c);
    if (slowedDown) return slowedDown;
    const body = await readJsonObject<{ challengeToken?: unknown; code?: unknown; recoveryCode?: unknown }>(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400);
    const key = await deps.factorKey(c);
    if (!key) return c.json(UNAVAILABLE, 503);
    const result = await redeemChallenge(c.env.DB, key, body.challengeToken, { code: body.code, recoveryCode: body.recoveryCode });
    if (!result.ok && result.reason === "key_mismatch") return c.json(UNAVAILABLE, 503);
    if (!result.ok && result.reason === "invalid_challenge") return c.json({ error: "A entrada expirou. Informe usuário e senha de novo.", code: "mfa_challenge_invalid" }, 401);
    if (!result.ok && result.userId) await deps.onCodeRefused?.(c, result.userId);
    if (!result.ok) return c.json({ error: "Código inválido ou já usado. Confira o horário do celular ou use um código de recuperação.", code: "mfa_code_invalid" }, 401);
    return deps.completeLogin(c, result);
  });

  async function setupActor(c: Context<E>) {
    const actor = await deps.requireUser(c, { allowMfaSetup: true });
    if (!actor) return { error: c.json({ error: "Não autenticado" }, 401) };
    if (actor.support_master_id) return { error: c.json({ error: "A sessão de suporte não usa o autenticador do Admin" }, 403) };
    if (!roleNeedsSecondFactor(actor.role)) return { error: c.json({ error: "Este perfil entra só com senha" }, 403) };
    const key = await deps.factorKey(c);
    if (!key) return { error: c.json(UNAVAILABLE, 503) };
    return { actor, key };
  }

  routes.post("/mfa/setup", async (c) => {
    const ready = await setupActor(c);
    if ("error" in ready) return ready.error;
    const started = await beginSetup(c.env.DB, ready.key, ready.actor);
    if (!started.ok) return c.json({ error: "O autenticador já está configurado nesta conta", code: "mfa_already_enabled" }, 409);
    return c.json({ secret: started.secret, otpauthUri: started.otpauthUri }, 200, PRIVATE);
  });

  routes.post("/mfa/confirm", async (c) => {
    const ready = await setupActor(c);
    if ("error" in ready) return ready.error;
    const body = await readJsonObject<{ code?: unknown }>(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400);
    const result = await confirmSetup(c.env.DB, ready.key, ready.actor.id, body.code, await deps.sessionTokenHash(c));
    if (result.ok) return c.json({ recoveryCodes: result.recoveryCodes }, 200, PRIVATE);
    if (result.reason === "already_enabled") return c.json({ error: "O autenticador já está configurado nesta conta", code: "mfa_already_enabled" }, 409);
    if (result.reason === "no_pending") return c.json({ error: "Comece a configuração do autenticador de novo", code: "mfa_setup_missing" }, 409);
    if (result.reason === "key_mismatch") return c.json(UNAVAILABLE, 503);
    // 422, não 401: a sessão é válida e só o código está errado; um 401 faria o app achar que a sessão venceu.
    return c.json({ error: "Código inválido. Confira o horário do celular e tente de novo.", code: "mfa_code_invalid" }, 422);
  });

  routes.post("/master/companies/:id/users/:userId/mfa/reset", async (c) => {
    const master = await deps.requireMaster(c);
    if (!master) return c.json({ error: "Não autenticado" }, 401);
    const target = await c.env.DB.prepare(`SELECT u.id,u.username,u.role,co.customer_id FROM auth_users u JOIN companies co ON co.id=u.company_id WHERE u.id=?1 AND u.company_id=?2`)
      .bind(c.req.param("userId"), c.req.param("id")).first<{ id: string; username: string; role: string; customer_id: string | null }>();
    if (!target) return c.json({ error: "Usuário não encontrado nesta Empresa" }, 404);
    if (!roleNeedsSecondFactor(target.role)) return c.json({ error: "Este perfil entra só com senha; não há autenticador para reiniciar" }, 409);
    await resetSecondFactor(c.env.DB, target.id);
    await recordSecurityEvent(c.env.DB, { companyId: c.req.param("id"), userId: target.id, userName: target.username, type: "authenticator_reset", actor: { kind: "master", id: master.id, name: master.username } });
    await deps.audit(c, master.id, "user.mfa.reset", { customerId: target.customer_id ?? undefined, companyId: c.req.param("id"), detail: `Autenticador de ${target.username} reiniciado; sessões encerradas` });
    return c.json({ ok: true }, 200, PRIVATE);
  });

  return routes;
}
