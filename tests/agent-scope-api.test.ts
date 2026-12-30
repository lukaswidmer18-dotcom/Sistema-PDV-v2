import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

/**
 * A pergunta digitada respeita o "Sobre quem?" da tela: o id do Promotor escolhido vai junto, e o modelo recebe só o código
 * dele (spec agentes-planejador-de-rotas, ficha 05).
 */
let h: AppHarness;
let admin: TestUser;
let ana: TestUser;
let bia: TestUser;
let calls: Array<{ messages: Array<{ role: string; content: string }> }>;

const fakeAi = {
  run: async (_model: string, input: any) => {
    calls.push(structuredClone(input));
    return { choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 2 } };
  },
};

const WITH_PICK = "\n(O Admin escolheu na tela: PROMOTOR_1. Vale se a pergunta não falar de outra pessoa.)";
const ask = (body: Record<string, unknown>) => h.request("/api/agents/route-planner/chat", { method: "POST", token: admin.token, body });
const lastQuestion = () => calls.at(-1)!.messages.at(-1)!.content;

beforeEach(async () => {
  h = createAppHarness("c1");
  h.addRegion("r1", "Campinas");
  admin = h.addUser({ id: "adm", role: "admin", username: "Admin Um" });
  ana = h.addUser({ role: "promotor", regionId: "r1", username: "Ana Prado" });
  bia = h.addUser({ role: "promotor", regionId: "r1", username: "Bia Lemos" });
  const master = h.addMasterSession();
  h.env.AI = fakeAi;
  calls = [];
  await h.request("/api/master/companies/c1/agents/route_planner", { method: "PUT", masterToken: master, body: { enabled: true } });
});

describe("Promotor escolhido na tela", () => {
  it("vai ao modelo pelo código, nunca pelo nome", async () => {
    expect((await ask({ question: "Quanto rodou?", promoterId: ana.id })).status).toBe(200);
    expect(lastQuestion()).toBe(`Quanto rodou?${WITH_PICK}`);
    expect(JSON.stringify(calls)).not.toContain("Ana Prado");
  });

  it("quando a pergunta cita alguém, vale a pergunta", async () => {
    await ask({ question: "E a Bia Lemos?", promoterId: ana.id });
    expect(lastQuestion()).toBe("E a PROMOTOR_2?");
  });

  it("depois de citar outra pessoa, a continuação segue a conversa, não a lista", async () => {
    const history = [{ role: "user", text: "E a Bia Lemos?" }, { role: "assistant", text: "Bia Lemos não tem Rota hoje." }];
    await ask({ question: "e ontem?", promoterId: ana.id, history });
    expect(lastQuestion()).toBe("e ontem?");
  });

  it("sem escolha, a pergunta vai como foi escrita", async () => {
    await ask({ question: "Quanto rodou?" });
    expect(lastQuestion()).toBe("Quanto rodou?");
  });

  it("recusa id que não é de Promotor da Empresa, sem gastar o modelo", async () => {
    for (const promoterId of [admin.id, "nao-existe", 7, "x".repeat(81)]) {
      expect((await ask({ question: "Quanto rodou?", promoterId })).status).toBe(400);
    }
    expect(calls).toHaveLength(0);
    expect(bia.id).toBeTruthy();
  });
});
