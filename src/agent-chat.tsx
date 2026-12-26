import { useEffect, useRef, useState } from "react";
import { requestJson } from "./api-client";
import type { CatalogAgent } from "./agent-catalog-view";
import { AgentChatView, historyOf, type ChatMessage, type ChatSource, type Rating } from "./agent-chat-view";

type ChatResponse = { id: string; answer: string; sources: ChatSource[] };

const reason = (cause: unknown, fallback: string) => (cause instanceof Error ? cause.message : fallback);

/** Estado da conversa aberta. A conversa vive só nesta tela: sair da aba começa outra. */
export function AgentChat({ agent, onBack }: { agent: CatalogAgent; onBack: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages.length, pending]);

  async function send(question: string) {
    const text = question.trim();
    const history = historyOf(messages);
    const asked: ChatMessage = { key: crypto.randomUUID(), role: "user", text };
    setMessages((current) => [...current.map((message) => ({ ...message, fresh: false })), asked]); setDraft(""); setError(""); setPending(true);
    try {
      const reply = await requestJson<ChatResponse>("/api/agents/route-planner/chat", { method: "POST", body: JSON.stringify({ question: text, history }) });
      setMessages((current) => [...current, { key: reply.id, role: "assistant", text: reply.answer, id: reply.id, sources: reply.sources, rating: null, fresh: true }]);
    } catch (cause) {
      // Sem resposta, a pergunta volta para o campo para a pessoa tentar de novo.
      setMessages((current) => current.filter((message) => message.key !== asked.key));
      setDraft(text); setError(reason(cause, "Não foi possível falar com o agente"));
    } finally { setPending(false); }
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
        onDraft={setDraft} onSend={(question) => void send(question)} onRate={(message, rating) => void rate(message, rating)} onBack={onBack} />
      <div ref={end} />
    </>
  );
}
