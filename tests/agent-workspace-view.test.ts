import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CatalogAgent } from "../src/agent-catalog-view";
import { AgentChatView, historyOf, type ChatMessage } from "../src/agent-chat-view";
import { AgentNotesPanel } from "../src/agent-notes-panel";
import { AgentQuestionCard } from "../src/agent-question-card";
import type { AgentQuestion } from "../src/agent-questions";

const noop = () => undefined;
const plain = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const planner: CatalogAgent = {
  key: "route_planner", name: "Planejador de Rotas", summary: "Responde sobre Rotas.", examples: ["Qual o resumo deste mês?"], status: "available", reason: "",
};

const ready: ChatMessage[] = [
  { key: "ready-summary-pergunta", role: "user", text: "Resumo dos últimos 30 dias", ready: "summary" },
  { key: "ready-summary", role: "assistant", text: "", ready: "summary" },
];

const chat = (props: Partial<Parameters<typeof AgentChatView>[0]> = {}) => renderToString(createElement(AgentChatView, {
  agent: planner, messages: [], draft: "", pending: false, error: "", onDraft: noop, onSend: noop, onRate: noop,
  scope: { id: "todos", name: "Todos os Promotores" }, onReady: noop, renderReady: (key) => createElement("div", null, `calculado:${key}`), ...props,
}));

describe("uma conversa só", () => {
  it("oferece as perguntas prontas e o campo para perguntar", () => {
    const text = plain(chat());
    expect(text).toContain("Resumo dos últimos 30 dias de todos");
    expect(text).toContain("Varrer as Rotas do dia");
    expect(text).toContain("Sua pergunta");
  });

  it("antes de escolher sobre quem, as perguntas prontas esperam", () => {
    const html = chat({ scope: null });
    expect(plain(html)).toContain("Escolha acima sobre quem");
    expect(html.match(/<button[^>]*disabled=""[^>]*>(Resumo dos últimos 30 dias|Analisar uma Rota)</g)).toHaveLength(2);
  });

  it("com um Promotor escolhido, as perguntas levam o nome dele", () => {
    const text = plain(chat({ scope: { id: "p1", name: "Ana" }, messages: ready }));
    expect(text).toContain("Analisar uma Rota de Ana");
    expect(text).toContain("Resumo dos últimos 30 dias de Ana");
  });

  it("sem IA, as perguntas prontas continuam e o campo dá lugar ao motivo", () => {
    const text = plain(chat({ agent: { ...planner, status: "unavailable", reason: "Conversa indisponível neste ambiente." } }));
    expect(text).toContain("Varrer as Rotas do dia");
    expect(text).toContain("Conversa indisponível neste ambiente. As perguntas prontas funcionam mesmo assim.");
    expect(text).not.toContain("Sua pergunta");
    expect(text).not.toContain("Qual o resumo deste mês?");
  });

  it("a resposta da pergunta pronta é o resultado calculado pelo sistema, sem nota", () => {
    const text = plain(chat({ messages: ready }));
    expect(text).toContain("calculado:summary");
    expect(text).not.toContain("Resposta boa");
  });

  it("ao trocar de Promotor, a conversa do anterior não vai ao modelo", () => {
    const talk: ChatMessage[] = [
      { key: "1", role: "user", text: "Quanto rodou?", about: "p1" }, { key: "2", role: "assistant", text: "42 km estimados.", about: "p1" },
      { key: "3", role: "user", text: "oi", about: "p2" },
    ];
    expect(historyOf(talk, "p2")).toEqual([{ role: "user", text: "oi" }]);
    expect(historyOf(talk, "p1").map((turn) => turn.text)).toEqual(["Quanto rodou?", "42 km estimados."]);
    expect(historyOf(talk, "todos")).toEqual([]);
  });

  it("o resultado calculado não vai ao modelo no histórico", () => {
    expect(historyOf([{ key: "1", role: "user", text: "oi" }, ...ready])).toEqual([{ role: "user", text: "oi" }]);
  });
});

describe("leitor de tela", () => {
  const announced = (html: string) => plain(html.match(/<p[^>]*aria-live="polite"[^>]*>(.*?)<\/p>/)?.[0] ?? "").trim();

  it("anuncia só a resposta que chegou ou que o agente está pensando, nunca o resultado calculado inteiro", () => {
    const answer: ChatMessage = { key: "a", role: "assistant", text: "São **3** paradas.", fresh: true };
    expect(announced(chat({ messages: [...ready, answer] }))).toBe("São 3 paradas.");
    expect(announced(chat({ messages: ready, pending: true }))).toBe("Pensando");
    expect(announced(chat({ messages: ready }))).toBe("");
    expect(chat({ messages: ready })).not.toMatch(/<ol[^>]*aria-live/);
  });
});

describe("pergunta do agente", () => {
  const card = (question: AgentQuestion, props: { saving?: boolean; error?: string } = {}) => renderToString(createElement(AgentQuestionCard, {
    question, remaining: 3, saving: false, error: "", onTransport: noop, onFuel: noop, onNotes: noop, onSkip: noop, ...props,
  }));

  it("pergunta como o Promotor se desloca, com um botão por meio", () => {
    const html = card({ key: "transport:p1", kind: "transport", promoterId: "p1", promoterName: "Ana" });
    const text = plain(html);
    expect(text).toContain("Como Ana se desloca?");
    for (const label of ["Carro", "Moto", "Transporte público", "A pé", "Não se aplica"]) expect(text).toContain(label);
    expect(text).toContain("Perguntar depois");
    expect(text).toContain("faltam 3");
    expect(html).toMatch(/type="submit"[^>]*disabled/);
  });

  it("pergunta o combustível de reserva e as regras, avisando que vão ao modelo", () => {
    expect(plain(card({ key: "fuel", kind: "fuel" }))).toContain("Preço do litro");
    expect(plain(card({ key: "notes", kind: "notes" }))).toContain("vai ao modelo de IA");
  });

  it("mostra o erro de salvar", () => {
    expect(plain(card({ key: "fuel", kind: "fuel" }, { error: "Não foi possível salvar" }))).toContain("Não foi possível salvar");
  });
});

describe("informações importantes", () => {
  const panel = (props: Partial<Parameters<typeof AgentNotesPanel>[0]> = {}) => renderToString(createElement(AgentNotesPanel, {
    record: { notes: "Rota acima de 120 km por dia é alta", updatedAt: "2026-12-30 12:00:00", updatedBy: "Admin Um" },
    saving: false, saved: false, error: "", onSave: noop, ...props,
  }));

  it("mostra o texto guardado, quem alterou e o aviso de que vai ao modelo", () => {
    const html = panel();
    expect(plain(html)).toContain("Informações importantes");
    expect(html).toContain("Rota acima de 120 km por dia é alta");
    expect(plain(html)).toContain("Alterado por Admin Um");
    expect(plain(html)).toContain("vai ao modelo de IA");
  });

  it("sem nada guardado não mostra autoria; salvando trava o botão", () => {
    const html = panel({ record: { notes: "", updatedAt: null, updatedBy: null }, saving: true });
    expect(plain(html)).not.toContain("Alterado por");
    expect(html).toMatch(/type="submit"[^>]*disabled/);
  });

  it("mostra o erro e a confirmação de salvo", () => {
    expect(plain(panel({ error: "Não foi possível salvar" }))).toContain("Não foi possível salvar");
    expect(plain(panel({ saved: true }))).toContain("Informações salvas");
  });
});
