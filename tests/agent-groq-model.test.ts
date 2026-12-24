import { describe, expect, it } from "vitest";
import { agentModel } from "../src/agent-model";
import { GROQ_MODEL, groqModel } from "../src/groq-model";
import { ModelBusyError, ModelReplyError, type ModelMessage } from "../src/workers-ai-model";

/** Conexão com a Groq, usada só para teste na máquina local. O `fetch` é falso: nada sai para a rede. */

type Sent = { url: string; init: RequestInit; body: any };

function fakeFetch(body: unknown, init: ResponseInit = { status: 200 }) {
  const sent: Sent[] = [];
  const fetchImpl = async (url: string, request: RequestInit) => {
    sent.push({ url, init: request, body: JSON.parse(String(request.body)) });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), init);
  };
  return { sent, fetchImpl };
}

const answer = (message: unknown, usage = { prompt_tokens: 1000, completion_tokens: 100 }) => ({ choices: [{ index: 0, message }], usage });
const tools = [{ name: "transporte_do_promotor", description: "Transporte", parameters: { type: "object" } }];
const messages: ModelMessage[] = [
  { role: "system", content: "regras" },
  { role: "user", content: "pergunta" },
  { role: "assistant", content: "", toolCalls: [{ id: "c1", name: "transporte_do_promotor", arguments: "{\"promotor\":\"PROMOTOR_1\"}" }] },
  { role: "tool", toolCallId: "c1", content: "{\"meio\":\"carro\"}" },
];

describe("pedido à Groq", () => {
  it("vai com a chave no cabeçalho e os parâmetros aceitos pelo gpt-oss", async () => {
    const { sent, fetchImpl } = fakeFetch(answer({ role: "assistant", content: "ok" }));
    await groqModel("chave-de-teste", fetchImpl).run(messages, tools);

    expect(sent[0].url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(new Headers(sent[0].init.headers).get("authorization")).toBe("Bearer chave-de-teste");
    expect(sent[0].body).toMatchObject({ model: GROQ_MODEL, parallel_tool_calls: false, reasoning_effort: "low", include_reasoning: false, temperature: 0 });
    expect(sent[0].body.max_completion_tokens).toBeGreaterThan(700);
    expect(sent[0].body.tools).toEqual([{ type: "function", function: tools[0] }]);
  });

  it("manda a conversa no formato de ferramentas, sem `name` nas mensagens", async () => {
    const { sent, fetchImpl } = fakeFetch(answer({ role: "assistant", content: "ok" }));
    await groqModel("k", fetchImpl).run(messages, tools);

    expect(sent[0].body.messages[2].tool_calls).toEqual([{ id: "c1", type: "function", function: { name: "transporte_do_promotor", arguments: "{\"promotor\":\"PROMOTOR_1\"}" } }]);
    expect(sent[0].body.messages[3]).toEqual({ role: "tool", tool_call_id: "c1", content: "{\"meio\":\"carro\"}" });
  });
});

describe("resposta da Groq", () => {
  it("lê texto, chamadas de ferramenta e o equivalente em Neurons", async () => {
    const toolCall = { id: "x", type: "function", function: { name: "analisar_rota", arguments: "{}" } };
    const { fetchImpl } = fakeFetch(answer({ role: "assistant", content: "  vou olhar  ", tool_calls: [toolCall] }));
    const reply = await groqModel("k", fetchImpl).run(messages, tools);

    expect(reply).toEqual({ text: "vou olhar", toolCalls: [{ id: "x", name: "analisar_rota", arguments: "{}" }], neurons: 10 });
  });

  it("limite de pedidos vira ModelBusyError com o tempo de espera", async () => {
    const { fetchImpl } = fakeFetch({ error: { message: "Rate limit reached", type: "tokens" } }, { status: 429, headers: { "retry-after": "12" } });
    const failure = await groqModel("k", fetchImpl).run(messages, tools).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ModelBusyError);
    expect((failure as ModelBusyError).retryAfterSeconds).toBe(12);
  });

  it("429 sem retry-after espera um minuto", async () => {
    const { fetchImpl } = fakeFetch("devagar", { status: 429 });
    const failure = await groqModel("k", fetchImpl).run(messages, tools).catch((error: unknown) => error);

    expect((failure as ModelBusyError).retryAfterSeconds).toBe(60);
  });

  it("erro traz o status e o motivo, sem a chave e sem o que o modelo gerou", async () => {
    const { fetchImpl } = fakeFetch({ error: { message: "Invalid API Key", type: "invalid_request_error", failed_generation: "texto gerado" } }, { status: 401 });
    const failure = await groqModel("segredo-123", fetchImpl).run(messages, tools).catch((error: unknown) => error) as Error;

    expect(failure.message).toBe("Groq respondeu 401: Invalid API Key");
    expect(failure.message).not.toContain("segredo-123");
  });

  it("corpo sem mensagem ainda conta os Neurons", async () => {
    const { fetchImpl } = fakeFetch({ choices: [], usage: { prompt_tokens: 1000, completion_tokens: 100 } });
    const failure = await groqModel("k", fetchImpl).run(messages, tools).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ModelReplyError);
    expect((failure as ModelReplyError).neurons).toBe(10);
  });
});

describe("escolha do modelo pelo ambiente", () => {
  const ai = { run: async () => ({}) };

  it("Groq só quando a configuração local declara o provedor e há chave", () => {
    expect(agentModel({ AGENT_TEST_PROVIDER: "groq", GROQ_API_KEY: "k" })?.name).toBe(`groq/${GROQ_MODEL}`);
  });

  it("chave sozinha não liga nada: produção ignora", () => {
    expect(agentModel({ GROQ_API_KEY: "k" })).toBeNull();
    expect(agentModel({ GROQ_API_KEY: "k", AI: ai })?.name).toMatch(/^@cf\//);
  });

  it("provedor declarado sem chave usa o Workers AI, se houver", () => {
    expect(agentModel({ AGENT_TEST_PROVIDER: "groq", GROQ_API_KEY: "  " })).toBeNull();
    expect(agentModel({ AGENT_TEST_PROVIDER: "groq", AI: ai })?.name).toMatch(/^@cf\//);
  });
});
