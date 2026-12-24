/**
 * Qual modelo atende os agentes neste ambiente. Na máquina local, a Groq, se a configuração declarar o provedor e houver chave
 * em `.dev.vars`; fora dela, o binding do Workers AI (hoje só na homologação). `null`: a conversa fica indisponível.
 * A chave sozinha não liga nada, para um segredo gravado por engano não abrir a conversa em produção (ticket 19).
 */
import { groqModel } from "./groq-model";
import { isAiBinding, workersAiModel, type LanguageModel } from "./workers-ai-model";

export function agentModel(env: object): LanguageModel | null {
  const { AI, AGENT_TEST_PROVIDER, GROQ_API_KEY } = env as { AI?: unknown; AGENT_TEST_PROVIDER?: unknown; GROQ_API_KEY?: unknown };
  const key = typeof GROQ_API_KEY === "string" ? GROQ_API_KEY.trim() : "";
  if (AGENT_TEST_PROVIDER === "groq" && key) return groqModel(key);
  return isAiBinding(AI) ? workersAiModel(AI) : null;
}
