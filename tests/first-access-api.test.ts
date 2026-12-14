import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/index";
import { createAppHarness, type AppHarness } from "./app-harness";

/**
 * Estados que o app lê para montar o primeiro acesso em etapas (spec acesso-e-termo, ticket 04):
 * o que o login devolve, o que `GET /me` devolve ao reabrir o app (retomada) e o código do pedido de Liberação.
 */
const DEVICE_A = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const DEVICE_B = "9b2c7a10-1d3e-4c55-8f6a-2a7d1e9c4b02";
const PROVISIONAL = "Provisoria123";
const PERSONAL = "Senha-Pessoal-456";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36";
const sha = (value: string) => createHash("sha256").update(value).digest("hex");

let h: AppHarness;
beforeEach(() => { h = createAppHarness(); h.addRegion("r1", "Campinas"); });

async function login(username: string, deviceId: string | undefined, password: string) {
  const response = await app.request("/api/login", {
    method: "POST", headers: { "content-type": "application/json", "user-agent": ANDROID },
    body: JSON.stringify({ username, password, ...(deviceId ? { deviceId } : {}) }),
  }, h.env);
  const json = await response.json() as any;
  const token = response.headers.get("set-cookie")?.match(/session=([^;]+)/)?.[1];
  return { status: response.status, json, token };
}
const rows = (sql: string, ...params: any[]) => h.company.sqlite.prepare(sql).all(...params) as any[];
const newPromoter = (name = "Nova Pessoa") => h.addUser({ role: "promotor", regionId: "r1", username: name, password: PROVISIONAL, mustChangePassword: true, temporaryPasswordExpiresAt: "2999-01-01 00:00:00", acceptedTerm: false });

describe("primeiro acesso do Promotor: estados devolvidos", () => {
  it("o login com a senha provisória devolve sessão restrita, Aparelho pendente e só a troca de senha abre", async () => {
    const user = newPromoter();
    const result = await login(user.username, DEVICE_A, PROVISIONAL);
    expect(result.status).toBe(200);
    expect(result.json.user).toMatchObject({ mustChangePassword: true, deviceState: "pending_bind", role: "promotor" });
    expect(result.json.device.state).toBe("pending_bind");
    const blocked = await h.request("/api/field/package", { token: result.token });
    expect(blocked.status).toBe(403);
    expect(blocked.json.code).toBe("password_change_required");
    expect((await h.request("/api/consent-term", { token: result.token })).status).toBe(403);
  });

  it("a nova senha não pode ser igual à provisória nem curta demais, e o vínculo só nasce na troca", async () => {
    const user = newPromoter();
    const result = await login(user.username, DEVICE_A, PROVISIONAL);
    const same = await h.request("/api/change-password", { method: "POST", token: result.token, body: { password: PROVISIONAL, confirmation: PROVISIONAL } });
    expect(same.status).toBe(400);
    const short = await h.request("/api/change-password", { method: "POST", token: result.token, body: { password: "curta", confirmation: "curta" } });
    expect(short.status).toBe(400);
    expect(rows("SELECT id FROM user_devices")).toHaveLength(0);
    expect((await h.request("/api/change-password", { method: "POST", token: result.token, body: { password: PERSONAL, confirmation: PERSONAL } })).status).toBe(200);
    expect(rows("SELECT device_hash FROM user_devices")).toEqual([{ device_hash: sha(DEVICE_A) }]);
  });

  it("ao reabrir o app, /me devolve onde a pessoa parou: pendente, depois vinculado e Termo ainda por aceitar", async () => {
    const user = newPromoter();
    const result = await login(user.username, DEVICE_A, PROVISIONAL);
    const before = await h.request("/api/me", { token: result.token });
    expect(before.json.user).toMatchObject({ mustChangePassword: true, deviceState: "pending_bind" });
    await h.request("/api/change-password", { method: "POST", token: result.token, body: { password: PERSONAL, confirmation: PERSONAL } });
    const after = await h.request("/api/me", { token: result.token });
    expect(after.json.user).toMatchObject({ mustChangePassword: false, deviceState: "bound" });
    const consent = await h.request("/api/consent-term", { token: result.token });
    expect(consent.status).toBe(200);
    expect(consent.json.consent.status).toBe("pending");
    const accepted = await h.request("/api/consent-term/accept", { method: "POST", token: result.token, body: { version: consent.json.consent.term.versionNumber } });
    expect(accepted.status).toBe(200);
    expect((await h.request("/api/consent-term", { token: result.token })).json.consent.status).toBe("accepted");
  });

  it("o Supervisor entra pela mesma sequência sem Aparelho vinculado", async () => {
    const user = h.addUser({ role: "supervisor", regionId: "r1", username: "Sup Novo", password: PROVISIONAL, mustChangePassword: true, temporaryPasswordExpiresAt: "2999-01-01 00:00:00" });
    const result = await login(user.username, undefined, PROVISIONAL);
    expect(result.status).toBe(200);
    expect(result.json.user).toMatchObject({ mustChangePassword: true, deviceState: "not_applicable" });
    expect((await h.request("/api/me", { token: result.token })).json.user.deviceState).toBe("not_applicable");
    expect(rows("SELECT id FROM user_devices")).toHaveLength(0);
  });

  it("o Admin também recebe o estado do Aparelho como não aplicável", async () => {
    const admin = h.addUser({ role: "admin", username: "Admin Um" });
    expect((await h.request("/api/me", { token: admin.token })).json.user.deviceState).toBe("not_applicable");
  });
});

describe("Aparelho novo: aguardando liberação", () => {
  async function boundPromoter() {
    const admin = h.addUser({ role: "admin", username: "Admin Um" });
    const user = h.addUser({ role: "promotor", regionId: "r1", username: "Paula Promotora" });
    const first = await login(user.username, DEVICE_A, "Senha-Forte-123");
    return { admin, user, first };
  }

  it("a recusa traz o código de conferência de 6 caracteres, igual ao que o Admin vê no pedido", async () => {
    const { admin, user } = await boundPromoter();
    const refused = await login(user.username, DEVICE_B, "Senha-Forte-123");
    expect(refused.status).toBe(403);
    expect(refused.json.code).toBe("device_not_authorized");
    expect(refused.json.deviceCode).toBe(sha(DEVICE_B).slice(0, 6).toUpperCase());
    expect(refused.json.deviceCode).toMatch(/^[0-9A-F]{6}$/);
    expect(refused.json.error).toContain(refused.json.deviceCode);
    expect(refused.token).toBeUndefined();
    const list = await h.request("/api/devices", { token: admin.token });
    expect(JSON.stringify(list.json)).toContain(refused.json.deviceCode);
    expect(JSON.stringify(refused.json)).not.toContain(sha(DEVICE_B));
  });

  it("senha errada não cria pedido, não traz código e não revela o vínculo", async () => {
    const { user } = await boundPromoter();
    const refused = await login(user.username, DEVICE_B, "errada-errada");
    expect(refused.status).toBe(401);
    expect(refused.json.deviceCode).toBeUndefined();
    expect(refused.json.code).not.toBe("device_not_authorized");
    expect(rows("SELECT id FROM device_release_requests")).toHaveLength(0);
  });

  it("tentar de novo repete o login com a mesma senha: segue pendente até a Liberação e depois entra", async () => {
    const { admin, user } = await boundPromoter();
    const again = async () => login(user.username, DEVICE_B, "Senha-Forte-123");
    const first = await again();
    const second = await again();
    expect(second.status).toBe(403);
    expect(second.json.deviceCode).toBe(first.json.deviceCode);
    expect(rows("SELECT id FROM device_release_requests")).toHaveLength(1);
    const requestId = (rows("SELECT id FROM device_release_requests")[0]).id;
    expect((await h.request(`/api/devices/requests/${requestId}/grant`, { method: "POST", token: admin.token })).status).toBe(200);
    const entered = await again();
    expect(entered.status).toBe(200);
    expect(entered.json.user.deviceState).toBe("bound");
    expect(entered.json.user.mustChangePassword).toBe(false);
  });

  it("o Aparelho antigo, dentro do prazo, entra em 'só envio' com a data limite no login e no /me", async () => {
    const { admin, user } = await boundPromoter();
    await login(user.username, DEVICE_B, "Senha-Forte-123");
    const requestId = (rows("SELECT id FROM device_release_requests")[0]).id;
    await h.request(`/api/devices/requests/${requestId}/grant`, { method: "POST", token: admin.token });
    const old = await login(user.username, DEVICE_A, "Senha-Forte-123");
    expect(old.status).toBe(200);
    expect(old.json.user.deviceState).toBe("sync_only");
    expect(old.json.user.syncOnlyUntil).toMatch(/^\d{4}-\d{2}-\d{2} /);
    const me = await h.request("/api/me", { token: old.token });
    expect(me.json.user).toMatchObject({ deviceState: "sync_only", syncOnlyUntil: old.json.user.syncOnlyUntil });
    expect((await h.request("/api/field/package", { token: old.token })).json.code).toBe("device_sync_only");
  });

  it("depois do prazo o Aparelho antigo volta a ser bloqueado, com código de conferência", async () => {
    const { admin, user } = await boundPromoter();
    await login(user.username, DEVICE_B, "Senha-Forte-123");
    const requestId = (rows("SELECT id FROM device_release_requests")[0]).id;
    await h.request(`/api/devices/requests/${requestId}/grant`, { method: "POST", token: admin.token });
    h.company.sqlite.prepare("UPDATE user_devices SET sync_until='2020-01-01 00:00:00' WHERE status='retired'").run();
    const blocked = await login(user.username, DEVICE_A, "Senha-Forte-123");
    expect(blocked.status).toBe(403);
    expect(blocked.json.code).toBe("device_not_authorized");
    expect(blocked.json.deviceCode).toBe(sha(DEVICE_A).slice(0, 6).toUpperCase());
  });

  it("sem identificador de Aparelho o login pede para atualizar o app, sem código nem pedido", async () => {
    const { user } = await boundPromoter();
    const refused = await login(user.username, undefined, "Senha-Forte-123");
    expect(refused.status).toBe(400);
    expect(refused.json.code).toBe("device_id_required");
    expect(refused.json.deviceCode).toBeUndefined();
  });
});
