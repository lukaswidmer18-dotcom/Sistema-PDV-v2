/**
 * Registro da chave de assinatura do Aparelho (spec fila-offline, tarefa 03).
 *
 *  PUT /device/key   corpo { publicKey: JWK EC P-256 }; o Promotor, no Aparelho vinculado à sessão, registra a chave pública do Aparelho
 *
 * Só o vínculo vigente da sessão recebe a chave, e só uma vez: repetir a mesma chave é inofensivo (200), outra chave é recusada (409) porque
 * trocar a chave exige outro Aparelho, com Liberação do Admin. A Empresa e o usuário vêm da sessão, nunca do corpo.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { keyIdOf, parsePublicKey } from "./device-signature";
import { registerDeviceKey } from "./device-key-storage";
import { isDeviceBoundRole } from "./device-binding";
import { readJsonObject } from "./json-body";

export type DeviceKeyEnv = { Bindings: { DB: D1Database }; Variables: { companyDb?: D1Database } };
export type DeviceKeyActor = { id: string; company_id: string; role: string; device_hash?: string | null; sync_only_until?: string | null };

export interface DeviceKeyRouteDeps<E extends DeviceKeyEnv> {
  requireUser: (c: Context<E>) => Promise<DeviceKeyActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;

export function createDeviceKeyRoutes<E extends DeviceKeyEnv>(deps: DeviceKeyRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();

  routes.put("/device/key", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isDeviceBoundRole(actor.role)) return c.json({ error: "Somente Promotores têm chave de Aparelho" }, 403);
    if (!actor.device_hash || actor.sync_only_until) return c.json({ error: "Este Aparelho não é o vinculado ao seu usuário.", code: "device_not_authorized" }, 403);
    const body = await readJsonObject<{ publicKey?: unknown }>(c.req);
    const parsed = await parsePublicKey(body?.publicKey);
    if (!parsed) return c.json({ error: "Chave do Aparelho inválida" }, 400);
    const keyId = await keyIdOf(parsed.jwk);
    const result = await registerDeviceKey(c.env.DB, deps.operationDatabase(c), { companyId: actor.company_id, userId: actor.id, deviceHash: actor.device_hash, keyId, publicKey: parsed.jwk });
    switch (result.kind) {
      case "registered": return c.json({ ok: true, keyId }, 200, PRIVATE);
      case "already": return c.json({ ok: true, keyId, already: true }, 200, PRIVATE);
      case "mismatch": return c.json({ error: "Este Aparelho já tem outra chave registrada. Peça a Liberação ao escritório para usar este aparelho de novo.", code: "device_key_mismatch" }, 409);
      case "taken": return c.json({ error: "Esta chave já pertence a outro Aparelho.", code: "device_key_taken" }, 409);
      case "no_device": return c.json({ error: "Este Aparelho ainda não está vinculado ao seu usuário.", code: "device_not_authorized" }, 403);
    }
  });

  return routes;
}
