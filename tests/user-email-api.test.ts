import { beforeEach, describe, expect, it } from "vitest";
import { purgeSecurityLog } from "../src/security-log";
import { createAppHarness, hashPasswordForTest, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  admin = h.addUser({ role: "admin", username: "Admin Um" });
});

const REQUIRED = "Informe o e-mail: ele é obrigatório para Admin, Diretoria e Supervisor";
const create = (body: Record<string, unknown>) => h.request("/api/users", { method: "POST", token: admin.token, body });
const PASSWORD = "Senha-Forte-123";
const setEmail = (id: string, email: unknown, token = admin.token, password: unknown = PASSWORD) => h.request(`/api/users/${id}/email`, { method: "PUT", token, body: { email, password } });
const emails = (id: string) => ({
  company: (h.company.sqlite.prepare("SELECT email FROM users WHERE id=?").get(id) as { email: string | null }).email,
  control: (h.control.sqlite.prepare("SELECT email FROM auth_users WHERE id=?").get(id) as { email: string | null }).email,
});

describe("e-mail obrigatório no cadastro", () => {
  it("recusa Admin, Diretoria e Supervisor sem e-mail e aceita Promotor sem", async () => {
    for (const body of [{ role: "admin" }, { role: "admin_terceiro" }, { role: "diretoria" }, { role: "supervisor", regionId: "r1" }]) {
      const refused = await create({ username: "Joana Lima", ...body });
      expect(refused.status, body.role).toBe(400);
      expect(refused.json.error).toBe(REQUIRED);
    }
    expect((await create({ username: "Paulo Rua", role: "promotor", regionId: "r1" })).status).toBe(201);
    const supervisor = await create({ username: "Joana Lima", role: "supervisor", regionId: "r1", email: "Joana@Exemplo.com" });
    expect(supervisor.status, supervisor.text).toBe(201);
    expect(emails(supervisor.json.user.id)).toEqual({ company: "joana@exemplo.com", control: "joana@exemplo.com" });
  });

  it("pede o e-mail antes de promover para um perfil que o exige", async () => {
    const promotor = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Dois" });
    const patch = () => h.request(`/api/users/${promotor.id}`, { method: "PATCH", token: admin.token, body: { role: "supervisor" } });
    const refused = await patch();
    expect(refused.status).toBe(400);
    expect(refused.json.error).toBe(REQUIRED);
    expect((await setEmail(promotor.id, "promotor@exemplo.com")).status).toBe(200);
    expect((await patch()).status).toBe(200);
  });

  it("usuário antigo sem e-mail continua entrando e sendo alterado", async () => {
    const old = h.addUser({ role: "supervisor", regionId: "r1", username: "Supervisora Antiga" });
    expect((await h.request("/api/login", { method: "POST", body: { username: "Supervisora Antiga", password: "Senha-Forte-123" } })).status).toBe(200);
    expect((await h.request(`/api/users/${old.id}`, { method: "PATCH", token: admin.token, body: { active: false } })).status).toBe(200);
  });
});

describe("editar o e-mail", () => {
  it("grava nos dois bancos, aceita o próprio e apaga só o de quem pode ficar sem", async () => {
    expect((await setEmail(admin.id, " Ana@Exemplo.com ")).status).toBe(200);
    expect(emails(admin.id)).toEqual({ company: "ana@exemplo.com", control: "ana@exemplo.com" });
    expect((await setEmail(admin.id, "")).json.error).toBe(REQUIRED);
    const promotor = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Tres" });
    expect((await setEmail(promotor.id, "p@exemplo.com")).status).toBe(200);
    expect((await setEmail(promotor.id, "")).status).toBe(200);
    expect(emails(promotor.id)).toEqual({ company: null, control: null });
  });

  it("recusa formato inválido, usuário inexistente, corpo quebrado e quem não é Admin", async () => {
    expect((await setEmail(admin.id, "sem-arroba")).json.error).toBe("Informe um e-mail válido");
    expect((await setEmail("nao-existe", "a@exemplo.com")).status).toBe(404);
    expect((await h.request(`/api/users/${admin.id}/email`, { method: "PUT", token: admin.token, rawBody: "{" })).status).toBe(400);
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Supervisora Nova" });
    expect((await setEmail(supervisor.id, "s@exemplo.com", supervisor.token)).status).toBe(403);
    expect((await h.request(`/api/users/${admin.id}/email`, { method: "PUT", body: { email: "a@exemplo.com" } })).status).toBe(401);
  });

  it("nem o Admin troca o e-mail de uma Diretoria já criada", async () => {
    const diretoria = h.addUser({ role: "diretoria", username: "Diretora Dois" });
    const refused = await setEmail(diretoria.id, "golpe@exemplo.com");
    expect(refused.status).toBe(403);
    expect(refused.json.error).toBe("O e-mail da Diretoria só pode ser alterado pelo dono do produto");
    expect(emails(diretoria.id).company).toBeNull();
  });

  it("o suporte não troca o e-mail do Admin que está usando", async () => {
    const support = h.startSupportSession();
    const refused = await h.request(`/api/users/${admin.id}/email`, { method: "PUT", supportToken: support.token, body: { email: "suporte@exemplo.com" } });
    expect(refused.status, refused.text).toBe(403);
    expect(emails(admin.id).company).toBeNull();
  });

  it("pedido sem o campo de e-mail não apaga o que está gravado", async () => {
    const promotor = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Quatro" });
    await setEmail(promotor.id, "p4@exemplo.com");
    for (const body of [{}, { email: 123 }, { email: null }]) {
      expect((await h.request(`/api/users/${promotor.id}/email`, { method: "PUT", token: admin.token, body })).status, JSON.stringify(body)).toBe(400);
    }
    expect(emails(promotor.id).company).toBe("p4@exemplo.com");
  });

  it("Admin Terceiro não troca o e-mail de Admin nem de Diretoria, mas troca o próprio", async () => {
    const terceiro = h.addUser({ role: "admin_terceiro", username: "Terceiro Um" });
    const diretoria = h.addUser({ role: "diretoria", username: "Diretora Um" });
    for (const target of [admin, diretoria]) {
      expect((await setEmail(target.id, "golpe@exemplo.com", terceiro.token)).status).toBe(403);
      expect(emails(target.id).company).toBeNull();
    }
    expect((await setEmail(terceiro.id, "terceiro@exemplo.com", terceiro.token)).status).toBe(200);
  });
});

describe("proteções da troca de e-mail", () => {
  const events = () => h.control.sqlite.prepare("SELECT event_type,user_id,actor_kind,actor_id FROM security_account_events ORDER BY rowid").all();

  it("pede a senha de quem está trocando e conta o erro no bloqueio do login", async () => {
    for (let i = 0; i < 5; i += 1) {
      const refused = await setEmail(admin.id, "ana@exemplo.com", admin.token, "errada-errada");
      expect(refused.status).toBe(422);
      expect(refused.json.error).toBe("Senha incorreta.");
    }
    expect(emails(admin.id).company).toBeNull();
    expect((await setEmail(admin.id, "ana@exemplo.com")).status).toBe(429);
  });

  it("pedido sem a senha, de uma tela antiga, não conta como erro nem bloqueia a conta", async () => {
    for (let i = 0; i < 6; i += 1) {
      for (const password of ["", null]) {
        const refused = await setEmail(admin.id, "ana@exemplo.com", admin.token, password);
        expect(refused.status).toBe(422);
        expect(refused.json.error).toContain("recarregue a página");
      }
    }
    expect((await setEmail(admin.id, "ana@exemplo.com")).status).toBe(200);
  });

  it("registra quem trocou o e-mail de quem, só quando ele muda", async () => {
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Supervisora Tres" });
    await setEmail(supervisor.id, "s3@exemplo.com");
    await setEmail(supervisor.id, "S3@exemplo.com");
    expect(events()).toEqual([{ event_type: "email_changed", user_id: supervisor.id, actor_kind: "user", actor_id: admin.id }]);
    const listed = await h.request("/api/security-log/events", { token: admin.token, query: { type: "email_changed" } });
    expect(listed.json.total).toBe(1);
    expect(listed.text).not.toContain("s3@exemplo.com");
  });

  it("no suporte, vale a senha do Master e o registro sai como suporte", async () => {
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Supervisora Quatro" });
    const support = h.startSupportSession();
    h.control.sqlite.prepare("UPDATE master_users SET password_hash=? WHERE id='m1'").run(hashPasswordForTest("Senha-Do-Master-1"));
    const change = (password: string) => h.request(`/api/users/${supervisor.id}/email`, { method: "PUT", supportToken: support.token, body: { email: "s4@exemplo.com", password } });
    expect((await change(PASSWORD)).status).toBe(422);
    expect((await change("Senha-Do-Master-1")).status).toBe(200);
    expect(events()).toEqual([{ event_type: "email_changed", user_id: supervisor.id, actor_kind: "master", actor_id: "m1" }]);
  });

  it("os eventos novos seguem a guarda de 12 meses", async () => {
    await setEmail(admin.id, "ana@exemplo.com");
    h.control.sqlite.prepare("UPDATE security_account_events SET occurred_at='2020-01-01 00:00:00'").run();
    expect((await h.request("/api/security-log/events", { token: admin.token })).json.total).toBe(0);
    expect((await purgeSecurityLog(h.control.d1)).events).toBe(1);
    expect(events()).toEqual([]);
  });
});
