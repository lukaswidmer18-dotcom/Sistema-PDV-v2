import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

/**
 * "Informações importantes" do Planejador (spec agentes-planejador-de-rotas, ficha 05): texto do Admin, por Empresa,
 * que o modelo lê em toda conversa. Só o Admin escreve; o agente nunca grava.
 */
let h: AppHarness;
let admin: TestUser;
let master: string;
let calls: Array<{ messages: Array<{ role: string; content: string }> }>;

const URL_NOTES = "/api/agents/route-planner/notes";
const fakeAi = {
  run: async (_model: string, input: any) => {
    calls.push(structuredClone(input));
    return { choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 2 } };
  },
};

const read = (user: TestUser | null = admin) => h.request(URL_NOTES, { token: user?.token });
const save = (notes: unknown, user: TestUser | null = admin) => h.request(URL_NOTES, { method: "PUT", token: user?.token, body: { notes } });
const ask = async (question: string) => {
  await h.request("/api/master/companies/c1/agents/route_planner", { method: "PUT", masterToken: master, body: { enabled: true } });
  const response = await h.request("/api/agents/route-planner/chat", { method: "POST", token: admin.token, body: { question } });
  return { response, system: calls.at(-1)!.messages[0].content };
};

beforeEach(() => {
  h = createAppHarness("c1");
  h.addRegion("r1", "Campinas");
  admin = h.addUser({ id: "adm", role: "admin", username: "Admin Um" });
  h.addUser({ role: "promotor", regionId: "r1", username: "Ana Prado" });
  master = h.addMasterSession();
  h.env.AI = fakeAi;
  calls = [];
});

describe("guardar as informações importantes", () => {
  it("começa vazio, guarda o texto e diz quem alterou", async () => {
    expect((await read()).json).toEqual({ notes: "", updatedAt: null, updatedBy: null });
    const saved = await save("  Rota acima de 120 km por dia é alta.  ");
    expect(saved.status).toBe(200);
    expect(saved.json).toMatchObject({ notes: "Rota acima de 120 km por dia é alta.", updatedBy: "Admin Um" });
    expect((await read()).json).toEqual(saved.json);
  });

  it("vale mesmo com a conversa desligada e dá para apagar", async () => {
    await save("Uma regra");
    expect((await save("")).status).toBe(200);
    expect((await read()).json.notes).toBe("");
  });

  it("recusa texto longo demais ou que não é texto", async () => {
    expect((await save("x".repeat(2001))).status).toBe(400);
    expect((await save(123)).status).toBe(400);
    expect((await save(undefined)).status).toBe(400);
    expect((await read()).json.notes).toBe("");
  });

  it("só o Admin lê e escreve", async () => {
    for (const role of ["admin_terceiro", "supervisor", "diretoria", "promotor"] as const) {
      const user = h.addUser({ role, regionId: "r1", username: `Perfil ${role}` });
      expect((await read(user)).status, role).toBe(403);
      expect((await save("x", user)).status, role).toBe(403);
    }
    expect((await read(null)).status).toBe(401);
    expect((await save("x", null)).status).toBe(401);
  });

  it("uma Empresa não lê o texto da outra", async () => {
    h.company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra');
      INSERT INTO company_agent_notes(company_id,agent_key,notes) VALUES ('c2','route_planner','segredo da outra');`);
    expect((await read()).json.notes).toBe("");
    const { system } = await ask("oi");
    expect(system).not.toContain("segredo da outra");
  });
});

describe("o agente lê as informações importantes", () => {
  it("o texto vai na instrução, com os nomes do cadastro trocados por códigos", async () => {
    await save("Rota acima de 120 km por dia é alta. A Ana Prado só trabalha de manhã.");
    const { response, system } = await ask("A rota está longa?");
    expect(response.status).toBe(200);
    expect(system).toContain("Rota acima de 120 km por dia é alta");
    expect(system).toContain("PROMOTOR_1 só trabalha de manhã");
    expect(JSON.stringify(calls)).not.toContain("Ana Prado");
  });

  it("sem texto, a instrução não fala em informações", async () => {
    const { system } = await ask("oi");
    expect(system).not.toContain("Informações importantes");
  });
});
