/**
 * Catálogo dos agentes (ticket 32, decisões 16 e 17). Puro: o servidor e a aba Agentes leem o mesmo arquivo.
 */
export const AGENT_KEYS = ["route_planner"] as const;
export type AgentKey = (typeof AGENT_KEYS)[number];

export type AgentStatus = "available" | "off" | "unavailable" | "limit";

export type AgentInfo = { key: AgentKey; name: string; summary: string; examples: readonly string[] };

export const AGENTS: Readonly<Record<AgentKey, AgentInfo>> = {
  route_planner: {
    key: "route_planner",
    name: "Planejador de Rotas",
    summary: "Responde sobre as Rotas de Visita: distância, custo de deslocamento, ordem das paradas e resumo do período. Só lê; não altera nada.",
    examples: [
      "Analisa a rota de amanhã do João",
      "Qual o resumo deste mês na Região Campinas?",
      "Dá para encurtar a rota de hoje da Maria?",
    ],
  },
};

export const AGENT_STATUS_REASONS: Readonly<Record<AgentStatus, string>> = {
  available: "",
  off: "Agente desligado para a sua Empresa. Quem liga é o dono do produto.",
  unavailable: "Conversa indisponível neste ambiente: aguarda o parecer jurídico sobre dado fora do Brasil.",
  limit: "O limite de uso de hoje acabou. Volta a funcionar amanhã.",
};

/** Teto padrão por Empresa e por dia: a franquia gratuita é de 10.000 Neurons por dia somando todas as Empresas. */
export const DEFAULT_DAILY_NEURON_LIMIT = 3_000;
export const MAX_DAILY_NEURON_LIMIT = 1_000_000;

export function isAgentKey(value: unknown): value is AgentKey {
  return typeof value === "string" && (AGENT_KEYS as readonly string[]).includes(value);
}
