/**
 * Modelo de linguagem atrás de uma interface própria (ticket 32, decisões 8 e 13): trocar de modelo ou de fornecedor não mexe no agente.
 * Implementação do piloto no Workers AI, no formato de chat com ferramentas dos tipos do Workers (`ChatCompletionsOutput`).
 * O teste na máquina local usa o mesmo formato pela Groq (src/groq-model.ts).
 */
export type ModelToolCall = { id: string; name: string; arguments: string };
export type ModelMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: readonly ModelToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };
export type ModelTool = { name: string; description: string; parameters: Record<string, unknown> };
export type ModelReply = { text: string; toolCalls: ModelToolCall[]; neurons: number };

/** Resposta inaproveitável que mesmo assim gastou Neurons. */
export class ModelReplyError extends Error {
  constructor(message: string, readonly neurons: number) { super(message); }
}

/** O fornecedor recusou por excesso de pedidos: quem perguntou precisa esperar. */
export class ModelBusyError extends ModelReplyError {
  constructor(message: string, readonly retryAfterSeconds: number) { super(message, 0); }
}

export interface LanguageModel {
  readonly name: string;
  run(messages: readonly ModelMessage[], tools: readonly ModelTool[]): Promise<ModelReply>;
}

/**
 * Modelo provisório: a escolha final sai do conjunto de avaliação em português (ficha 05).
 * Preços em Neurons por milhão de tokens, da tabela do Workers AI consultada em 24/12/2026.
 */
export const WORKERS_AI_MODELS = {
  "@cf/zai-org/glm-4.7-flash": { inputNeurons: 5_500, outputNeurons: 36_400 },
  "@cf/google/gemma-4-26b-a4b-it": { inputNeurons: 9_091, outputNeurons: 27_273 },
} as const;
export type WorkersAiModelName = keyof typeof WORKERS_AI_MODELS;
export const DEFAULT_WORKERS_AI_MODEL: WorkersAiModelName = "@cf/zai-org/glm-4.7-flash";

const MAX_OUTPUT_TOKENS = 700;
/** Sem contagem na resposta, estima 4 caracteres por token para o limite diário nunca contar zero. */
const CHARS_PER_TOKEN = 4;

export type AiBinding = { run: (model: string, input: unknown) => Promise<unknown> };
export const isAiBinding = (value: unknown): value is AiBinding => typeof (value as AiBinding | undefined)?.run === "function";

function toWire(message: ModelMessage) {
  if (message.role === "tool") return { role: "tool", tool_call_id: message.toolCallId, content: message.content };
  if (message.role !== "assistant" || !message.toolCalls?.length) return { role: message.role, content: message.content };
  return {
    role: "assistant",
    content: message.content,
    tool_calls: message.toolCalls.map((call) => ({ id: call.id, type: "function", function: { name: call.name, arguments: call.arguments } })),
  };
}

export const toWireMessages = (messages: readonly ModelMessage[]) => messages.map(toWire);
export const toWireTools = (tools: readonly ModelTool[]) => tools.map((tool) => ({ type: "function" as const, function: tool }));

export type WireResponse = {
  choices?: Array<{ message?: { content?: string | null; tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: unknown } }> } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

function readToolCalls(response: WireResponse): ModelToolCall[] {
  return (response.choices?.[0]?.message?.tool_calls ?? []).map((call, index) => {
    const args = call.function?.arguments;
    return { id: call.id ?? `tool-${index}`, name: call.function?.name ?? "", arguments: typeof args === "string" ? args : JSON.stringify(args ?? {}) };
  });
}

type NeuronPrice = { inputNeurons: number; outputNeurons: number };

function neuronsOf(price: NeuronPrice, response: WireResponse, input: unknown): number {
  const estimate = (value: unknown) => Math.ceil(JSON.stringify(value ?? "").length / CHARS_PER_TOKEN);
  const inputTokens = response.usage?.prompt_tokens ?? estimate(input);
  const outputTokens = response.usage?.completion_tokens ?? estimate(response.choices?.[0]?.message);
  return Math.ceil((inputTokens * price.inputNeurons + outputTokens * price.outputNeurons) / 1_000_000);
}

/** Lê a resposta do formato de chat; sem mensagem, falha sem perder a contagem do que foi gasto. */
export function readReply(price: NeuronPrice, response: WireResponse | null | undefined, input: unknown): ModelReply {
  const message = response?.choices?.[0]?.message;
  const neurons = neuronsOf(price, response ?? {}, input);
  if (!message) throw new ModelReplyError("Resposta do modelo sem mensagem", neurons);
  return { text: message.content?.trim() ?? "", toolCalls: readToolCalls(response!), neurons };
}

export function workersAiModel(ai: AiBinding, model: WorkersAiModelName = DEFAULT_WORKERS_AI_MODEL): LanguageModel {
  return {
    name: model,
    async run(messages, tools) {
      const input = {
        messages: toWireMessages(messages),
        tools: toWireTools(tools),
        max_completion_tokens: MAX_OUTPUT_TOKENS,
        temperature: 0,
        chat_template_kwargs: { enable_thinking: false },
      };
      return readReply(WORKERS_AI_MODELS[model], await ai.run(model, input) as WireResponse, input);
    },
  };
}
