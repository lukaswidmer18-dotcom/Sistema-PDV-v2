/**
 * O que o agente pergunta ao Admin e as perguntas prontas (ticket 32, decisões 19 e 20). Puro e sem IA:
 * as perguntas são fixas, na ordem daqui, e a resposta é gravada pelo sistema nos cadastros que já existem.
 */
import type { PromoterTransport } from "./promoter-transport";
import type { RouteCostSettings } from "./route-cost-settings";

export type AgentKnowledgeData = {
  promoters: ReadonlyArray<{ id: string; name: string; transport: PromoterTransport | null }>;
  fuel: RouteCostSettings | null;
  notes: string;
};

export type AgentQuestion =
  | { key: string; kind: "transport"; promoterId: string; promoterName: string }
  | { key: "fuel"; kind: "fuel" }
  | { key: "notes"; kind: "notes" };

/** Sobre quem o Admin quer ver: um Promotor ou todos. */
export type AgentScope = { id: string; name: string };
export const ALL_PROMOTERS: AgentScope = { id: "todos", name: "Todos os Promotores" };
export const isOnePromoter = (scope: AgentScope | null): scope is AgentScope => scope !== null && scope.id !== ALL_PROMOTERS.id;

export const transportKey = (promoterId: string): string => `transport:${promoterId}`;

/**
 * Fila do que falta, dentro do que o Admin escolheu: transporte (só com um Promotor escolhido: com todos, nenhum nome é
 * perguntado), combustível de reserva (só se alguém depende dele) e as regras da Empresa. Antes da escolha, nada.
 */
export function pendingQuestions({ promoters, fuel, notes }: AgentKnowledgeData, skipped: ReadonlySet<string>, scope: AgentScope | null): AgentQuestion[] {
  if (!scope) return [];
  const one = isOnePromoter(scope);
  const withoutTransport = promoters.filter((promoter) => !promoter.transport && (!one || promoter.id === scope.id));
  const asked = one ? withoutTransport : [];
  const queue: AgentQuestion[] = [
    ...asked.map((promoter) => ({ key: transportKey(promoter.id), kind: "transport" as const, promoterId: promoter.id, promoterName: promoter.name })),
    ...(fuel === null && withoutTransport.length > 0 ? [{ key: "fuel" as const, kind: "fuel" as const }] : []),
    ...(notes === "" ? [{ key: "notes" as const, kind: "notes" as const }] : []),
  ];
  return queue.filter((question) => !skipped.has(question.key));
}

export function knowledgeSummary({ promoters, fuel, notes }: AgentKnowledgeData): string {
  const registered = promoters.filter((promoter) => promoter.transport).length;
  return [
    `${registered} de ${promoters.length} transportes`,
    fuel ? "combustível de reserva salvo" : "sem combustível de reserva",
    notes ? "regras salvas" : "sem regras",
  ].join(" · ");
}

export const READY_QUESTIONS = { summary: "Resumo dos últimos 30 dias", route: "Analisar uma Rota" } as const;
export type ReadyKey = keyof typeof READY_QUESTIONS;

export function readyLabel(ready: ReadyKey, scope: AgentScope | null): string {
  if (!scope) return READY_QUESTIONS[ready];
  if (isOnePromoter(scope)) return `${READY_QUESTIONS[ready]} de ${scope.name}`;
  return ready === "route" ? "Varrer as Rotas do dia" : `${READY_QUESTIONS[ready]} de todos`;
}

type ReadyEntry = { key: string; role: "user" | "assistant"; text: string; ready: ReadyKey };

/** Cada pergunta pronta aparece uma vez só: repetir leva o mesmo resultado (com os filtros já escolhidos) para o fim. */
export function withReadyQuestion<T extends { ready?: ReadyKey }>(messages: readonly T[], ready: ReadyKey): Array<T | ReadyEntry> {
  return [
    ...messages.filter((message) => message.ready !== ready),
    { key: `ready-${ready}-pergunta`, role: "user", text: READY_QUESTIONS[ready], ready },
    { key: `ready-${ready}`, role: "assistant", text: "", ready },
  ];
}
