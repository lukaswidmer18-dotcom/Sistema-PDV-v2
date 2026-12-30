import { describe, expect, it } from "vitest";
import { ALL_PROMOTERS, knowledgeSummary, pendingQuestions, readyLabel, withReadyQuestion, type AgentKnowledgeData, type AgentScope, type ReadyKey } from "../src/agent-questions";

const data = (changes: Partial<AgentKnowledgeData> = {}): AgentKnowledgeData => ({
  promoters: [
    { id: "p1", name: "Ana", transport: null },
    { id: "p2", name: "Bruno", transport: { mode: "a_pe" } },
    { id: "p3", name: "Carla", transport: null },
  ],
  fuel: null,
  notes: "",
  ...changes,
});

const ana: AgentScope = { id: "p1", name: "Ana" };
const bruno: AgentScope = { id: "p2", name: "Bruno" };

const keys = (knowledge: AgentKnowledgeData, skipped: readonly string[] = [], scope: AgentScope | null = ALL_PROMOTERS) =>
  pendingQuestions(knowledge, new Set(skipped), scope).map((question) => question.key);

describe("o que o agente pergunta", () => {
  it("pergunta primeiro o transporte do Promotor escolhido, depois o combustível de reserva e as regras", () => {
    expect(keys(data(), [], ana)).toEqual(["transport:p1", "fuel", "notes"]);
    expect(pendingQuestions(data(), new Set(), ana)[0]).toMatchObject({ kind: "transport", promoterId: "p1", promoterName: "Ana" });
  });

  it("com todos, não pergunta de uma pessoa só: pergunta o que é da Empresa", () => {
    expect(keys(data())).toEqual(["fuel", "notes"]);
  });

  it("não repete o que já foi respondido", () => {
    expect(keys(data({ fuel: { fuelPriceCents: 619, kmPerLiterTenths: 115 }, notes: "Acima de 120 km é alta" }), [], ana)).toEqual(["transport:p1"]);
  });

  it("sem Promotor sem transporte, o combustível de reserva não serve e não é perguntado", () => {
    expect(keys(data({ promoters: [{ id: "p2", name: "Bruno", transport: { mode: "a_pe" } }] }))).toEqual(["notes"]);
  });

  it("o que a pessoa deixou para depois sai da fila", () => {
    expect(keys(data(), ["transport:p1", "notes"], ana)).toEqual(["fuel"]);
    expect(keys(data(), ["fuel"])).toEqual(["notes"]);
  });

  it("antes de o Admin escolher sobre quem, não pergunta nada", () => {
    expect(keys(data(), [], null)).toEqual([]);
  });

  it("com um Promotor que já tem transporte, sobra só o que é da Empresa", () => {
    expect(keys(data(), [], bruno)).toEqual(["notes"]);
  });

  it("resume o que já está guardado", () => {
    expect(knowledgeSummary(data())).toBe("1 de 3 transportes · sem combustível de reserva · sem regras");
    expect(knowledgeSummary(data({ fuel: { fuelPriceCents: 619, kmPerLiterTenths: 115 }, notes: "x" }))).toBe("1 de 3 transportes · combustível de reserva salvo · regras salvas");
  });
});

describe("o que cada pergunta pronta responde", () => {
  it("o texto segue a escolha: um Promotor ou a varredura de todos", () => {
    expect(readyLabel("summary", ALL_PROMOTERS)).toBe("Resumo dos últimos 30 dias de todos");
    expect(readyLabel("route", ALL_PROMOTERS)).toBe("Varrer as Rotas do dia");
    expect(readyLabel("summary", ana)).toBe("Resumo dos últimos 30 dias de Ana");
    expect(readyLabel("route", ana)).toBe("Analisar uma Rota de Ana");
    expect(readyLabel("summary", null)).toBe("Resumo dos últimos 30 dias");
    expect(readyLabel("route", null)).toBe("Analisar uma Rota");
  });
});

describe("perguntas prontas na conversa", () => {
  type Entry = { key: string; ready?: ReadyKey };

  it("entra como pergunta e resposta calculada", () => {
    const added = withReadyQuestion<Entry>([{ key: "1" }], "summary");
    expect(added.map((entry) => entry.key)).toEqual(["1", "ready-summary-pergunta", "ready-summary"]);
    expect(added.slice(1).every((entry) => entry.ready === "summary")).toBe(true);
  });

  it("repetir a pergunta leva o mesmo resultado para o fim, sem duplicar", () => {
    const first = withReadyQuestion<Entry>(withReadyQuestion<Entry>([], "summary"), "route");
    expect(withReadyQuestion<Entry>(first, "summary").map((entry) => entry.key)).toEqual(["ready-route-pergunta", "ready-route", "ready-summary-pergunta", "ready-summary"]);
  });
});
