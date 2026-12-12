import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/index";
import { createAppHarness, type AppHarness } from "./app-harness";

const DEVICE_A = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const DEVICE_B = "9b2c7a10-1d3e-4c55-8f6a-2a7d1e9c4b02";
const DEVICE_C = "c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e03";
const PASSWORD = "Senha-Forte-123";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36";
const sha = (value: string) => createHash("sha256").update(value).digest("hex");

let h: AppHarness;
beforeEach(() => { h = createAppHarness(); h.addRegion("r1", "Campinas"); });

async function login(username: string, deviceId?: string, password = PASSWORD) {
  const response = await app.request("/api/login", {
    method: "POST", headers: { "content-type": "application/json", "user-agent": ANDROID },
    body: JSON.stringify({ username, password, ...(deviceId ? { deviceId } : {}) }),
  }, h.env);
  const json = await response.json() as any;
  const cookie = response.headers.get("set-cookie")?.match(/session=([^;]+)/)?.[1];
  return { status: response.status, json, token: cookie };
}
const promoter = (name = "Paula Promotora") => h.addUser({ role: "promotor", regionId: "r1", username: name });
const rows = (sql: string, ...params: any[]) => h.company.sqlite.prepare(sql).all(...params) as any[];

describe("login do Promotor e vínculo", () => {
  it("o primeiro login vincula o Aparelho, guarda só o SHA-256 e registra no histórico", async () => {
    const user = promoter();
    const result = await login(user.username, DEVICE_A);
    expect(result.status).toBe(200);
    expect(result.json.device.state).toBe("bound");
    const device = rows("SELECT * FROM user_devices")[0];
    expect(device).toMatchObject({ user_id: user.id, company_id: "c1", device_hash: sha(DEVICE_A), status: "active", label: "Android · Chrome" });
    expect(JSON.stringify(rows("SELECT * FROM user_devices"))).not.toContain(DEVICE_A);
    expect(rows("SELECT event_type FROM device_events").map((row) => row.event_type)).toEqual(["bound"]);
    expect((h.control.sqlite.prepare("SELECT device_hash FROM sessions WHERE user_id=? ORDER BY rowid DESC").get(user.id) as any).device_hash).toBe(sha(DEVICE_A));
  });

  it("o mesmo Aparelho entra de novo sem criar outro vínculo", async () => {
    const user = promoter();
    await login(user.username, DEVICE_A);
    expect((await login(user.username, DEVICE_A)).status).toBe(200);
    expect(rows("SELECT id FROM user_devices")).toHaveLength(1);
  });

  it("outro Aparelho é recusado em português, sem sessão, e gera um único pedido", async () => {
    const user = promoter();
    await login(user.username, DEVICE_A);
    const first = await login(user.username, DEVICE_B);
    expect(first.status).toBe(403);
    expect(first.json.code).toBe("device_not_authorized");
    expect(first.json.error).toMatch(/Liberação/);
    expect(first.token).toBeUndefined();
    await login(user.username, DEVICE_B);
    const requests = rows("SELECT * FROM device_release_requests");
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ status: "pending", attempts: 2, device_hash: sha(DEVICE_B) });
    expect(rows("SELECT event_type FROM device_events WHERE event_type='release_requested'")).toHaveLength(1);
  });

  it("senha errada não cria pedido nem revela o vínculo", async () => {
    const user = promoter();
    await login(user.username, DEVICE_A);
    const result = await login(user.username, DEVICE_B, "errada-errada");
    expect(result.status).toBe(401);
    expect(result.json.error).toBe("Usuário ou senha inválidos");
    expect(rows("SELECT id FROM device_release_requests")).toHaveLength(0);
  });

  it("Promotor sem identificador (ou com identificador inválido) é recusado; os demais perfis continuam entrando", async () => {
    const user = promoter();
    for (const id of [undefined, "nao-e-uuid"]) {
      const result = await login(user.username, id);
      expect(result.status).toBe(400);
      expect(result.json.code).toBe("device_id_required");
    }
    expect(rows("SELECT id FROM user_devices")).toHaveLength(0);
    for (const role of ["admin", "admin_terceiro", "supervisor", "diretoria"] as const) {
      const other = h.addUser({ role, regionId: role === "supervisor" ? "r1" : null, username: `Pessoa ${role.replace("_", " ")}` });
      const result = await login(other.username);
      expect(result.status, role).toBe(200);
      expect(result.json.device.state).toBe("not_applicable");
    }
    expect(rows("SELECT id FROM user_devices")).toHaveLength(0);
  });

  it("um Aparelho vinculado a um usuário não entra com outro usuário", async () => {
    const first = promoter("Primeira Pessoa");
    const second = promoter("Segunda Pessoa");
    await login(first.username, DEVICE_A);
    const result = await login(second.username, DEVICE_A);
    expect(result.status).toBe(403);
    expect(rows("SELECT user_id FROM device_release_requests")).toEqual([{ user_id: second.id }]);
  });

  it("com senha provisória o vínculo só acontece depois da troca da senha", async () => {
    const user = h.addUser({ role: "promotor", regionId: "r1", username: "Nova Pessoa", password: "Provisoria123", mustChangePassword: true, temporaryPasswordExpiresAt: "2999-01-01 00:00:00" });
    const result = await login(user.username, DEVICE_A, "Provisoria123");
    expect(result.status).toBe(200);
    expect(result.json.device.state).toBe("pending_bind");
    expect(rows("SELECT id FROM user_devices")).toHaveLength(0);
    const changed = await h.request("/api/change-password", { method: "POST", token: result.token, body: { password: "Senha-Pessoal-456", confirmation: "Senha-Pessoal-456" } });
    expect(changed.status).toBe(200);
    expect(rows("SELECT device_hash FROM user_devices")).toEqual([{ device_hash: sha(DEVICE_A) }]);
    expect((await login(user.username, DEVICE_B, "Senha-Pessoal-456")).status).toBe(403);
  });

  it("redefinir a senha não muda o Aparelho: o mesmo Aparelho entra com a provisória", async () => {
    const admin = h.addUser({ role: "admin", username: "Admin Um" });
    const user = promoter();
    await login(user.username, DEVICE_A);
    const reset = await h.request(`/api/users/${user.id}/reset-password`, { method: "POST", token: admin.token });
    const result = await login(user.username, DEVICE_A, reset.json.temporaryPassword);
    expect(result.status).toBe(200);
    expect(rows("SELECT id FROM user_devices")).toHaveLength(1);
  });
});

describe("Admin: Liberação, desvínculo e histórico", () => {
  async function setupRequest() {
    const admin = h.addUser({ role: "admin", username: "Admin Um" });
    const user = promoter();
    const oldSession = await login(user.username, DEVICE_A);
    await login(user.username, DEVICE_B);
    const list = await h.request("/api/devices", { token: admin.token });
    return { admin, user, oldSession, requestId: list.json.promoters.find((row: any) => row.userId === user.id).pendingRequest.id as string };
  }

  it("lista Promotores com Aparelho, data do vínculo e pedido pendente", async () => {
    const { admin, user } = await setupRequest();
    h.addUser({ role: "supervisor", regionId: "r1", username: "Sup" });
    const list = await h.request("/api/devices", { token: admin.token });
    expect(list.status).toBe(200);
    expect(list.json.promoters).toHaveLength(1);
    const row = list.json.promoters[0];
    expect(row).toMatchObject({ userId: user.id, username: user.username, regionName: "Campinas" });
    expect(row.device.label).toBe("Android · Chrome");
    expect(row.device.boundAt).toBeTruthy();
    expect(row.pendingRequest.attempts).toBe(1);
    expect(JSON.stringify(list.json)).not.toContain(sha(DEVICE_A));
  });

  it("só Admin vê e decide; Supervisor, Promotor e anônimo não", async () => {
    const { requestId, user } = await setupRequest();
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Sup" });
    const other = promoter("Outra Pessoa");
    expect((await h.request("/api/devices")).status).toBe(401);
    for (const token of [supervisor.token, other.token]) {
      expect((await h.request("/api/devices", { token })).status).toBe(403);
      expect((await h.request(`/api/devices/requests/${requestId}/grant`, { method: "POST", token })).status).toBe(403);
      expect((await h.request(`/api/devices/users/${user.id}/unbind`, { method: "POST", token })).status).toBe(403);
      expect((await h.request(`/api/devices/users/${user.id}/history`, { token })).status).toBe(403);
    }
    expect(rows("SELECT status FROM device_release_requests")).toEqual([{ status: "pending" }]);
  });

  it("Liberar passa o vínculo ao novo Aparelho e o antigo só envia pendências por 7 dias", async () => {
    const { admin, user, oldSession, requestId } = await setupRequest();
    const granted = await h.request(`/api/devices/requests/${requestId}/grant`, { method: "POST", token: admin.token });
    expect(granted.status).toBe(200);
    expect(rows("SELECT device_hash,status,retired_reason FROM user_devices ORDER BY rowid")).toEqual([
      { device_hash: sha(DEVICE_A), status: "retired", retired_reason: "replaced" },
      { device_hash: sha(DEVICE_B), status: "active", retired_reason: null },
    ]);
    const days = (rows("SELECT julianday(sync_until)-julianday(retired_at) AS d FROM user_devices WHERE status='retired'")[0]).d;
    expect(Math.round(days)).toBe(7);

    // sessão antiga que já estava aberta: só envia
    expect((await h.request("/api/field/package", { token: oldSession.token })).status).toBe(403);
    const blocked = await h.request("/api/visits", { method: "POST", token: oldSession.token, body: {} });
    expect(blocked.status).toBe(403);
    expect(blocked.json.code).toBe("device_sync_only");
    expect((await h.request("/api/visits/nao-existe/finish", { method: "PATCH", token: oldSession.token, body: {} })).json?.code).not.toBe("device_sync_only");
    expect((await h.request("/api/me", { token: oldSession.token })).json.user.syncOnlyUntil).toBeTruthy();

    // novo Aparelho entra normalmente; o antigo entra só para enviar
    expect((await login(user.username, DEVICE_B)).json.device.state).toBe("bound");
    const old = await login(user.username, DEVICE_A);
    expect(old.status).toBe(200);
    expect(old.json.device.state).toBe("sync_only");
    expect(old.json.device.notice).toMatch(/Este Aparelho foi substituído/);
    expect((await h.request("/api/visits", { method: "POST", token: old.token, body: {} })).json.code).toBe("device_sync_only");
    expect(rows("SELECT event_type FROM device_events ORDER BY rowid").map((row) => row.event_type)).toEqual(["bound", "release_requested", "released"]);
  });

  it("depois dos 7 dias o Aparelho antigo é bloqueado e a sessão restrita cai", async () => {
    const { admin, user, oldSession, requestId } = await setupRequest();
    await h.request(`/api/devices/requests/${requestId}/grant`, { method: "POST", token: admin.token });
    const old = await login(user.username, DEVICE_A);
    h.company.sqlite.prepare("UPDATE user_devices SET sync_until='2020-01-01 00:00:00' WHERE status='retired'").run();
    h.control.sqlite.prepare("UPDATE sessions SET sync_only_until='2020-01-01 00:00:00' WHERE sync_only_until IS NOT NULL").run();
    expect((await h.request("/api/visits/v1/finish", { method: "PATCH", token: old.token, body: {} })).status).toBe(401);
    expect((await h.request("/api/me", { token: oldSession.token })).status).toBe(401);
    expect((await login(user.username, DEVICE_A)).status).toBe(403);
  });

  it("Recusar o pedido não muda o vínculo e fica no histórico", async () => {
    const { admin, user, requestId } = await setupRequest();
    expect((await h.request(`/api/devices/requests/${requestId}/dismiss`, { method: "POST", token: admin.token })).status).toBe(200);
    expect((await h.request(`/api/devices/requests/${requestId}/dismiss`, { method: "POST", token: admin.token })).status).toBe(404);
    expect((await h.request(`/api/devices/requests/${requestId}/grant`, { method: "POST", token: admin.token })).status).toBe(404);
    expect((await login(user.username, DEVICE_A)).status).toBe(200);
    expect((await login(user.username, DEVICE_B)).status).toBe(403);
  });

  it("não libera um Aparelho que está vinculado a outro usuário", async () => {
    const admin = h.addUser({ role: "admin", username: "Admin Um" });
    const first = promoter("Primeira Pessoa");
    const second = promoter("Segunda Pessoa");
    await login(first.username, DEVICE_A);
    await login(second.username, DEVICE_A);
    const requestId = rows("SELECT id FROM device_release_requests")[0].id;
    const result = await h.request(`/api/devices/requests/${requestId}/grant`, { method: "POST", token: admin.token });
    expect(result.status).toBe(409);
    expect(result.json.code).toBe("device_in_use");
    await h.request(`/api/devices/users/${first.id}/unbind`, { method: "POST", token: admin.token });
    expect((await h.request(`/api/devices/requests/${requestId}/grant`, { method: "POST", token: admin.token })).status).toBe(200);
  });

  it("Desvincular mantém o envio de pendências por padrão, e um Aparelho novo só entra com Liberação (sem auto-vínculo)", async () => {
    const admin = h.addUser({ role: "admin", username: "Admin Um" });
    const user = promoter();
    const session = await login(user.username, DEVICE_A);
    const unbound = await h.request(`/api/devices/users/${user.id}/unbind`, { method: "POST", token: admin.token });
    expect(unbound.status).toBe(200);
    expect(unbound.json.syncUntil).toBeTruthy();
    expect((await h.request("/api/visits", { method: "POST", token: session.token, body: {} })).json.code).toBe("device_sync_only");
    expect((await h.request(`/api/devices/users/${user.id}/unbind`, { method: "POST", token: admin.token })).status).toBe(409);
    // o Aparelho desvinculado não revincula sozinho, e outro Aparelho também precisa de Liberação do Admin
    expect((await login(user.username, DEVICE_A)).json.device.state).toBe("sync_only");
    const other = await login(user.username, DEVICE_C);
    expect(other.status).toBe(403);
    expect(other.json.code).toBe("device_not_authorized");
    expect(other.json.error).toContain("Código deste Aparelho:");
    expect(rows("SELECT device_hash FROM user_devices WHERE status='active'")).toEqual([]);
    const requestId = rows("SELECT id FROM device_release_requests WHERE status='pending'")[0].id as string;
    expect((await h.request(`/api/devices/requests/${requestId}/grant`, { method: "POST", token: admin.token })).status).toBe(200);
    expect((await login(user.username, DEVICE_C)).json.device.state).toBe("bound");
    expect(rows("SELECT device_hash FROM user_devices WHERE status='active'")).toEqual([{ device_hash: sha(DEVICE_C) }]);
  });

  it("Pedido de Liberação pendente não troca de Aparelho: o primeiro fica, o código curto aparece para o Admin conferir", async () => {
    const admin = h.addUser({ role: "admin", username: "Admin Um" });
    const user = promoter();
    await login(user.username, DEVICE_A);
    expect((await login(user.username, DEVICE_B)).status).toBe(403);
    expect((await login(user.username, DEVICE_C)).status).toBe(403);
    const pending = rows("SELECT device_hash,attempts FROM device_release_requests WHERE status='pending'");
    expect(pending).toEqual([{ device_hash: sha(DEVICE_B), attempts: 1 }]);
    const list = await h.request("/api/devices", { token: admin.token });
    expect(list.json.promoters.find((row: { userId: string }) => row.userId === user.id).pendingRequest.code).toBe(sha(DEVICE_B).slice(0, 6).toUpperCase());
  });

  it("Desvincular cortando o envio derruba as sessões na hora e bloqueia o Aparelho antigo", async () => {
    const admin = h.addUser({ role: "admin", username: "Admin Um" });
    const user = promoter();
    const session = await login(user.username, DEVICE_A);
    const unbound = await h.request(`/api/devices/users/${user.id}/unbind`, { method: "POST", token: admin.token, body: { keepPendingSync: false } });
    expect(unbound.json.syncUntil).toBeNull();
    expect((await h.request("/api/me", { token: session.token })).status).toBe(401);
    expect((await login(user.username, DEVICE_A)).status).toBe(403);
    expect((await h.request(`/api/devices/users/${user.id}/unbind`, { method: "POST", token: admin.token, body: { keepPendingSync: "sim" } })).status).toBe(400);
  });

  it("o histórico mostra o que aconteceu, com quem fez, da mais recente para a mais antiga", async () => {
    const { admin, user, requestId } = await setupRequest();
    await h.request(`/api/devices/requests/${requestId}/grant`, { method: "POST", token: admin.token });
    await h.request(`/api/devices/users/${user.id}/unbind`, { method: "POST", token: admin.token });
    const history = await h.request(`/api/devices/users/${user.id}/history`, { token: admin.token });
    expect(history.status).toBe(200);
    expect(history.json.events.map((event: any) => [event.type, event.actorLabel])).toEqual([
      ["unbound", "Admin Um"], ["released", "Admin Um"], ["release_requested", "Próprio usuário"], ["bound", "Próprio usuário"],
    ]);
    expect((await h.request(`/api/devices/users/nao-existe/history`, { token: admin.token })).status).toBe(404);
  });

  it("Admin Terceiro libera; o suporte Master fica identificado como Suporte Primor", async () => {
    const terceiro = h.addUser({ role: "admin_terceiro", username: "Terceiro Um" });
    const user = promoter();
    await login(user.username, DEVICE_A);
    await login(user.username, DEVICE_B);
    const requestId = rows("SELECT id FROM device_release_requests")[0].id;
    h.addUser({ role: "admin", username: "Admin Base" });
    const support = h.startSupportSession();
    expect((await h.request(`/api/devices/requests/${requestId}/grant`, { method: "POST", supportToken: support.token })).status).toBe(200);
    expect(rows("SELECT actor_label FROM device_events WHERE event_type='released'")).toEqual([{ actor_label: "Suporte Primor" }]);
    expect((await h.request("/api/devices", { token: terceiro.token })).status).toBe(200);
  });

  it("não age sobre dados de outra Empresa nem sobre quem não é Promotor", async () => {
    const admin = h.addUser({ role: "admin", username: "Admin Um" });
    h.company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra');
      INSERT INTO users(id,company_id,username,username_key,role,password_hash) VALUES ('x1','c2','Alheio','alheio','promotor','x');
      INSERT INTO user_devices(id,company_id,user_id,device_hash) VALUES ('d-x','c2','x1','hash-alheio');
      INSERT INTO device_release_requests(id,company_id,user_id,device_hash) VALUES ('req-x','c2','x1','hash-novo');`);
    expect((await h.request("/api/devices", { token: admin.token })).json.promoters).toEqual([]);
    expect((await h.request("/api/devices/requests/req-x/grant", { method: "POST", token: admin.token })).status).toBe(404);
    expect((await h.request("/api/devices/requests/req-x/dismiss", { method: "POST", token: admin.token })).status).toBe(404);
    expect((await h.request("/api/devices/users/x1/unbind", { method: "POST", token: admin.token })).status).toBe(404);
    expect((await h.request("/api/devices/users/x1/history", { token: admin.token })).status).toBe(404);
    expect((await h.request(`/api/devices/users/${admin.id}/unbind`, { method: "POST", token: admin.token })).status).toBe(404);
    expect(rows("SELECT status FROM user_devices WHERE id='d-x'")).toEqual([{ status: "active" }]);
  });

  it("lista vazia quando não há Promotores", async () => {
    const admin = h.addUser({ role: "admin", username: "Admin Um" });
    expect((await h.request("/api/devices", { token: admin.token })).json).toEqual({ promoters: [] });
  });
});
