import { useEffect, useRef, useState, type ReactNode } from "react";
import { isOnePromoter, withReadyQuestion, type AgentScope, type ReadyKey } from "./agent-questions";
import { requestJson } from "./api-client";
import type { CatalogAgent } from "./agent-catalog-view";
import { AgentChatView, historyOf, type ChatMessage, type ChatSource, type Rating } from "./agent-chat-view";

type ChatResponse = { id: string; answer: string; sources: ChatSource[] };

const reason = (cause: unknown, fallback: string) => (cause instanceof Error ? cause.message : fallback);

/** Estado da conversa aberta. A conversa vive enquanto o agente está aberto: sair dele começa outra. */
export function AgentChat({ agent, scope, before, renderReady }: { agent: CatalogAgent; scope: AgentScope | null; before?: ReactNode; renderReady: (ready: ReadyKey) => ReactNode }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  /** Cada clique em pergunta pronta, mesmo repetido, mostra o começo do resultado (ele é alto). */
  const [shown, setShown] = useState<{ ready: ReadyKey; turn: number } | null>(null);

  // Rola para a fala que acabou de chegar. Quando a última é um resultado calculado, quem rola é o clique.
  const lastKey = messages.at(-1)?.key;
  useEffect(() => {
    if (lastKey && !lastKey.startsWith("ready-")) end.current?.scrollIntoView({ block: "nearest" });
  }, [lastKey, pending]);
  useEffect(() => {
    if (shown) document.getElementById(`agent-ready-${shown.ready}`)?.scrollIntoView({ block: "start" });
  }, [shown]);

  async function send(question: string) {
    const text = question.trim();
    const about = scope?.id ?? "";
    const history = historyOf(messages, about);
    const asked: ChatMessage = { key: crypto.randomUUID(), role: "user", text, about };
    setMessages((current) => [...current.map((message) => ({ ...message, fresh: false })), asked]); setDraft(""); setError(""); setPending(true);
    try {
      const reply = await requestJson<ChatResponse>("/api/agents/route-planner/chat", { method: "POST", body: JSON.stringify({ question: text, history, promoterId: isOnePromoter(scope) ? scope.id : undefined }) });
      setMessages((current) => [...current, { key: reply.id, role: "assistant", text: reply.answer, id: reply.id, sources: reply.sources, rating: null, fresh: true, about }]);
    } catch (cause) {
      // Sem resposta, a pergunta volta para o campo para a pessoa tentar de novo.
      setMessages((current) => current.filter((message) => message.key !== asked.key));
      setDraft(text); setError(reason(cause, "Não foi possível falar com o agente"));
    } finally { setPending(false); }
  }

  function ask(ready: ReadyKey) {
    setMessages((current) => withReadyQuestion<ChatMessage>(current, ready));
    setShown((previous) => ({ ready, turn: (previous?.turn ?? 0) + 1 }));
  }

  async function rate(message: ChatMessage, rating: Rating) {
    setError("");
    try {
      await requestJson(`/api/agents/route-planner/chat/${encodeURIComponent(message.id ?? "")}/rating`, { method: "PUT", body: JSON.stringify({ rating }) });
      setMessages((current) => current.map((item) => (item.key === message.key ? { ...item, rating } : item)));
    } catch (cause) { setError(reason(cause, "Não foi possível guardar a nota")); }
  }

  return (
    <>
      <AgentChatView agent={agent} messages={messages} draft={draft} pending={pending} error={error}
        onDraft={setDraft} onSend={(question) => void send(question)} onRate={(message, rating) => void rate(message, rating)}
        scope={scope} before={before} renderReady={renderReady} onReady={ask} />
      <div ref={end} />
    </>
  );
}
