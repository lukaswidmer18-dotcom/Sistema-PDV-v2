import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { visibleNavItems } from "../src/admin-nav";
import { AgentCatalogView, type CatalogAgent } from "../src/agent-catalog-view";
import { AgentChatView, historyOf, type ChatMessage } from "../src/agent-chat-view";

const noop = () => undefined;
const plain = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const planner: CatalogAgent = {
  key: "route_planner", name: "Planejador de Rotas", summary: "Responde sobre Rotas.", examples: ["Analisa a rota de amanhã do João"], status: "available", reason: "",
};

const messages: ChatMessage[] = [
  { key: "1", role: "user", text: "Rota da Ana?" },
  {
    key: "2", role: "assistant", text: "A Rota tem 3 paradas.", id: "resp-1", rating: null,
    sources: [{ tool: "analisar_rota", label: "Rota de Ana em 01/12/2026", source: "estimativa", calculatedAt: "2026-12-24T15:30:00.000Z" }],
  },
];

const chat = (props: Partial<Parameters<typeof AgentChatView>[0]> = {}) => renderToString(createElement(AgentChatView, {
  agent: planner, messages, draft: "", pending: false, error: "", onDraft: noop, onSend: noop, onRate: noop, scope: null, onReady: noop, renderReady: () => null, ...props,
}));

describe("menu", () => {
  it("só o Admin vê a aba Agentes", () => {
    const has = (role: Parameters<typeof visibleNavItems>[0]) => visibleNavItems(role).some((item) => item.label === "Agentes");
    expect(has("admin")).toBe(true);
    for (const role of ["admin_terceiro", "supervisor", "diretoria"] as const) expect(has(role), role).toBe(false);
  });
});

describe("catálogo", () => {
  const catalog = (agent: CatalogAgent) => renderToString(createElement(AgentCatalogView, { agents: [agent], onOpen: noop }));

  it("mostra o agente, o que ele faz e deixa conversar", () => {
    const html = catalog(planner);
    expect(plain(html)).toContain("Planejador de Rotas");
    expect(plain(html)).toContain("Disponível");
    expect(html).not.toContain("disabled");
  });

  it("sem conversa, o agente aparece com o motivo e ainda abre as perguntas prontas", () => {
    const html = catalog({ ...planner, status: "off", reason: "Agente desligado para a sua Empresa." });
    expect(plain(html)).toContain("Conversa desligada");
    expect(plain(html)).toContain("Agente desligado para a sua Empresa.");
    expect(plain(html)).toContain("Abrir perguntas prontas");
    expect(html).not.toContain("disabled");
  });

  it("o personagem só se mexe no agente que dá para usar", () => {
    expect(catalog(planner)).toContain("agent-character is-idle");
    expect(catalog({ ...planner, status: "off", reason: "Agente desligado." })).toContain("agent-character is-still");
  });
});

describe("conversa", () => {
  it("mostra pergunta, resposta, a fonte com data e hora e os botões de nota", () => {
    const text = plain(chat());
    expect(text).toContain("Rota da Ana?");
    expect(text).toContain("paradas.");
    expect(text).toContain("Rota de Ana em 01/12/2026");
    expect(text).toContain("estimativa");
    expect(text).toContain("24/12/2026");
    expect(text).toContain("Resposta boa");
    expect(text).toContain("Resposta ruim");
  });

  it("mostra o negrito da resposta sem os sinais de marcação", () => {
    const html = chat({ messages: [{ key: "1", role: "assistant", text: "Km total: **21,2 km** com `carro`." }] });
    expect(html).toContain("<strong>21,2</strong>");
    expect(html).toContain("<strong>km</strong>");
    expect(html).not.toContain("**");
    expect(html).not.toContain("`");
    expect(plain(html)).toContain("carro");
  });

  it("sem mensagens sugere perguntas; pensando desliga o envio", () => {
    expect(plain(chat({ messages: [] }))).toContain("Analisa a rota de amanhã do João");
    const html = chat({ pending: true, draft: "e amanhã?" });
    expect(plain(html)).toContain("Pensando");
    expect(html).toMatch(/type="submit"[^>]*disabled/);
  });

  it("avisa que é agente de IA e mostra o erro", () => {
    const text = plain(chat({ error: "O agente não conseguiu responder agora." }));
    expect(text).toContain("Confira os números");
    expect(text).toContain("O agente não conseguiu responder agora.");
  });

  it("o personagem acompanha a conversa: parado, pensando e respondendo", () => {
    const faces = (html: string) => [...html.matchAll(/agent-character is-(\w+)/g)].map((match) => match[1]);
    const arrived = messages.map((message) => ({ ...message, fresh: true }));
    expect(faces(chat({ messages: [] }))).toEqual(["idle"]);
    expect(faces(chat({ messages: messages.slice(0, 1), pending: true }))).toEqual(["thinking", "thinking"]);
    // O topo e a resposta recém-chegada falam: em conversa longa o topo sai da tela.
    expect(faces(chat({ messages: arrived }))).toEqual(["talking", "talking"]);
    // Resposta que já falou não repete, com ou sem erro na tela.
    expect(faces(chat())).toEqual(["idle", "idle"]);
    expect(faces(chat({ error: "Não foi possível guardar a nota" }))).toEqual(["idle", "idle"]);
  });

  it("monta o histórico com as últimas seis falas", () => {
    const many: ChatMessage[] = Array.from({ length: 9 }, (_, index) => ({ key: String(index), role: index % 2 ? "assistant" : "user", text: `fala ${index}` }));
    const history = historyOf(many);
    expect(history).toHaveLength(6);
    expect(history[0]).toEqual({ role: "assistant", text: "fala 3" });
  });
});

describe("movimento da aba Agentes", () => {
  const sheets = ["agents-screen.css", "agent-character.css"].map((name) => [name, readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8")] as const);

  it.each(sheets)("%s só anima para quem não pediu para reduzir movimento", (_name, css) => {
    const header = "@media (prefers-reduced-motion: no-preference)";
    const before = css.slice(0, css.indexOf(header));
    expect(css.indexOf(header)).toBeGreaterThan(0);
    expect(before).not.toMatch(/\banimation\s*:|\btransition\s*:/);
  });

  it.each(sheets)("%s usa só tokens de cor", (_name, css) => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
