import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  admin = h.addUser({ role: "admin", username: "Admin Um" });
});

const REQUIRED = "Informe o e-mail: ele é obrigatório para Admin, Diretoria e Supervisor";
const create = (body: Record<string, unknown>) => h.request("/api/users", { method: "POST", token: admin.token, body });
const setEmail = (id: string, email: unknown, token = admin.token) => h.request(`/api/users/${id}/email`, { method: "PUT", token, body: { email } });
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
