/**
 * Rotas das chaves por Empresa (src/company-switches.ts, migration 0039).
 *
 *  GET /company/switches                         qualquer usuário da Empresa: só os valores (o app e o painel precisam saber)
 *  GET /master/companies/:id/switches            Master: as quatro chaves com rótulo e valor
 *  PUT /master/companies/:id/switches/:key       Master: liga ou desliga `{ enabled: boolean }`, com trilha na auditoria
 *
 * Só o Master muda uma chave: qualquer escrita de usuário em `/company/switches` recebe 403. A Empresa vem da sessão, nunca do corpo.
 * Recebe a autenticação por injeção, como as rotas do Termo de ciência e do Almoço.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { COMPANY_SWITCHES, COMPANY_SWITCH_KEYS, isCompanySwitchKey } from "./company-switch-catalog";
import { readCompanySwitches, setCompanySwitch } from "./company-switches";
import { readJsonObject } from "./json-body";

export type SwitchEnv = { Bindings: { DB: D1Database }; Variables: { companyDb?: D1Database } };

export interface SwitchRouteDeps<E extends SwitchEnv> {
  requireUser: (c: Context<E>) => Promise<{ id: string; company_id: string } | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  requireMaster: (c: Context<E>) => Promise<{ id: string; username: string } | null>;
  /** Banco operacional de uma Empresa escolhida pelo Master; lança se a Empresa não tem banco provisionado. */
  companyDatabase: (c: Context<E>, companyId: string) => Promise<D1Database>;
  audit: (c: Context<E>, masterId: string, action: string, options: { customerId?: string; companyId?: string; detail?: string }) => Promise<void>;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;

/** O Almoço mantém os nomes de auditoria que já tinha; as demais seguem `company.switch.<chave>.<enable|disable>`. */
export function switchAuditAction(key: string, enabled: boolean): string {
  const verb = enabled ? "enable" : "disable";
  return key === "lunch" ? `company.lunch.${verb}` : `company.switch.${key}.${verb}`;
}

export function createCompanySwitchRoutes<E extends SwitchEnv>(deps: SwitchRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();

  routes.get("/company/switches", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const values = await readCompanySwitches(deps.operationDatabase(c), actor.company_id);
    return c.json({ switches: { lunch: values.lunch, location: values.location, thirdPartyMap: values.third_party_map, journeyTimes: values.journey_times } }, 200, PRIVATE);
  });

  routes.on(["PUT", "PATCH", "POST", "DELETE"], ["/company/switches", "/company/switches/*"], async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    return c.json({ error: "Somente o dono do produto liga ou desliga estas chaves" }, 403);
  });

  routes.get("/master/companies/:id/switches", async (c) => {
    if (!await deps.requireMaster(c)) return c.json({ error: "Não autenticado" }, 401);
    const companyId = c.req.param("id");
    let db: D1Database;
    try { db = await deps.companyDatabase(c, companyId); } catch { return c.json({ error: "Empresa sem banco operacional provisionado" }, 409); }
    const values = await readCompanySwitches(db, companyId);
    return c.json({
      switches: COMPANY_SWITCH_KEYS.map((key) => ({ key, label: COMPANY_SWITCHES[key].label, summary: COMPANY_SWITCHES[key].summary, defaultEnabled: COMPANY_SWITCHES[key].defaultEnabled, enabled: values[key] })),
    }, 200, PRIVATE);
  });

  routes.put("/master/companies/:id/switches/:key", async (c) => {
    const master = await deps.requireMaster(c);
    if (!master) return c.json({ error: "Não autenticado" }, 401);
    const key = c.req.param("key");
    if (!isCompanySwitchKey(key)) return c.json({ error: "Chave desconhecida" }, 404);
    const companyId = c.req.param("id");
    const company = await c.env.DB.prepare("SELECT id,customer_id FROM companies WHERE id=?1").bind(companyId).first<{ id: string; customer_id: string | null }>();
    if (!company) return c.json({ error: "Empresa não encontrada" }, 404);
    const body = await readJsonObject<{ enabled?: unknown }>(c.req);
    if (!body || typeof body.enabled !== "boolean") return c.json({ error: "Informe enabled como verdadeiro ou falso" }, 400);
    let db: D1Database;
    try { db = await deps.companyDatabase(c, companyId); } catch { return c.json({ error: "Empresa sem banco operacional provisionado" }, 409); }
    const { previous } = await setCompanySwitch(db, companyId, key, body.enabled, master.username);
    const label = COMPANY_SWITCHES[key].label;
    await deps.audit(c, master.id, switchAuditAction(key, body.enabled), {
      customerId: company.customer_id ?? undefined, companyId, detail: `${label} ${body.enabled ? "ligado" : "desligado"}`,
    });
    return c.json({ key, enabled: body.enabled, changed: previous !== body.enabled }, 200, PRIVATE);
  });

  return routes;
}
