import { beforeEach, describe, expect, it } from "vitest";
import { roleChangeRefusal } from "../src/access-policy";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  admin = h.addUser({ role: "admin", username: "Admin Um" });
});

const patch = (id: string, body: Record<string, unknown>, token = admin.token) => h.request(`/api/users/${id}`, { method: "PATCH", token, body });
const stored = (id: string) => h.company.sqlite.prepare("SELECT role,active FROM users WHERE id=?").get(id) as { role: string; active: number };

describe("regra de troca de perfil", () => {
  it("exige poder sobre o perfil atual e sobre o novo", () => {
    expect(roleChangeRefusal("admin_terceiro", "admin", "promotor")).not.toBeNull();
    expect(roleChangeRefusal("admin_terceiro", "supervisor", "admin")).not.toBeNull();
    expect(roleChangeRefusal("admin_terceiro", "supervisor", "promotor")).toBeNull();
    expect(roleChangeRefusal("admin", "admin", "promotor")).toBeNull();
  });

  it("a Diretoria não perde o perfil pelo painel", () => {
    expect(roleChangeRefusal("admin", "diretoria", "supervisor")).toContain("dono do produto");
    expect(roleChangeRefusal("admin", "diretoria", "diretoria")).toBeNull();
  });
});

describe("rebaixar pela API", () => {
  it("o Admin Terceiro não rebaixa nem desativa um perfil global", async () => {
    const terceiro = h.addUser({ role: "admin_terceiro", username: "Admin Terceiro Um" });
    for (const role of ["admin", "admin_terceiro", "diretoria"] as const) {
      const target = h.addUser({ role, username: `Alvo ${role}` });
      for (const body of [{ role: "supervisor", regionId: "r1" }, { active: false }]) {
        expect((await patch(target.id, body, terceiro.token)).status, `${role} ${JSON.stringify(body)}`).toBe(403);
      }
      expect(stored(target.id)).toEqual({ role, active: 1 });
    }
  });

  it("nem o Admin rebaixa a Diretoria para redefinir a senha e promover de volta", async () => {
    const diretoria = h.addUser({ role: "diretoria", username: "Diretora Um" });
    const refused = await patch(diretoria.id, { role: "supervisor", regionId: "r1" });
    expect(refused.status).toBe(403);
    expect(refused.json.error).toBe("O perfil da Diretoria só pode ser alterado pelo dono do produto");
    expect(stored(diretoria.id).role).toBe("diretoria");
    expect((await patch(diretoria.id, { active: false })).status).toBe(200);
  });

  it("o Admin também não exclui a Diretoria para recriar com o mesmo nome", async () => {
    const diretoria = h.addUser({ role: "diretoria", username: "Diretora Tres" });
    // Desativar é permitido e derruba as sessões; era o primeiro passo para excluir e recriar.
    expect((await patch(diretoria.id, { active: false })).status).toBe(200);
    const refused = await h.request(`/api/users/${diretoria.id}`, { method: "DELETE", token: admin.token });
    expect(refused.status).toBe(403);
    expect(refused.json.error).toBe("A conta da Diretoria só pode ser excluída pelo dono do produto");
    expect(stored(diretoria.id).role).toBe("diretoria");
    const promotor = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Cinco" });
    expect((await patch(promotor.id, { active: false })).status).toBe(200);
    expect((await h.request(`/api/users/${promotor.id}`, { method: "DELETE", token: admin.token })).status).toBe(200);
    expect((await h.request(`/api/users/${promotor.id}`, { method: "DELETE", token: admin.token })).status).toBe(404);
  });
});
