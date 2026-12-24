/**
 * Modelo de teste na máquina local: Groq, API compatível com OpenAI, com o gpt-oss (peso aberto). Quem escolhe é src/agent-model.ts.
 * O dado sai do Brasil para um terceiro (ticket 19): só dado fictício.
 * Os Neurons registrados são um equivalente, pelo preço do modelo do Workers AI, para o limite diário continuar valendo.
 */
import {
  DEFAULT_WORKERS_AI_MODEL, ModelBusyError, readReply, toWireMessages, toWireTools, WORKERS_AI_MODELS,
  type LanguageModel, type WireResponse,
} from "./workers-ai-model";

export const GROQ_MODEL = "openai/gpt-oss-120b";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
/** O raciocínio do gpt-oss pode gastar parte do teto antes da resposta. */
const MAX_OUTPUT_TOKENS = 1_500;
const TIMEOUT_MS = 30_000;
const DEFAULT_RETRY_SECONDS = 60;
const MAX_REASON_LENGTH = 300;

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** Só o `message` do erro: o corpo também pode trazer o texto que o modelo gerou. */
async function failureOf(response: Response): Promise<Error> {
  const body = await response.json().catch(() => null) as { error?: { message?: unknown } } | null;
  const reason = typeof body?.error?.message === "string" ? body.error.message.slice(0, MAX_REASON_LENGTH) : "sem motivo";
  const message = `Groq respondeu ${response.status}: ${reason}`;
  if (response.status !== 429) return new Error(message);
  const retryAfter = Number(response.headers.get("retry-after"));
  return new ModelBusyError(message, retryAfter > 0 ? Math.ceil(retryAfter) : DEFAULT_RETRY_SECONDS);
}

export function groqModel(apiKey: string, fetchImpl: FetchLike = (url, init) => fetch(url, init)): LanguageModel {
  return {
    name: `groq/${GROQ_MODEL}`,
    async run(messages, tools) {
      const input = {
        model: GROQ_MODEL,
        messages: toWireMessages(messages),
        tools: toWireTools(tools),
        parallel_tool_calls: false,
        reasoning_effort: "low",
        include_reasoning: false,
        max_completion_tokens: MAX_OUTPUT_TOKENS,
        temperature: 0,
      };
      const response = await fetchImpl(GROQ_URL, {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw await failureOf(response);
      return readReply(WORKERS_AI_MODELS[DEFAULT_WORKERS_AI_MODEL], await response.json() as WireResponse, input);
    },
  };
}
