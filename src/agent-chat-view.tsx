/** A conversa com um agente: só apresentação. O estado e as chamadas ficam em src/agent-chat.tsx. */
import type { CSSProperties, FormEvent, KeyboardEvent, ReactNode } from "react";
import { Send, ThumbsDown, ThumbsUp } from "lucide-react";
import type { CatalogAgent } from "./agent-catalog-view";
import { AgentCharacter, type AgentMood } from "./agent-character";
import { READY_QUESTIONS, readyLabel, type AgentScope, type ReadyKey } from "./agent-questions";

export type ChatSource = { tool: string; label: string; source: string; calculatedAt: string };
export type Rating = "bom" | "ruim";
export type ChatMessage = { key: string; role: "user" | "assistant"; text: string; id?: string; sources?: ChatSource[]; rating?: Rating | null; fresh?: boolean; ready?: ReadyKey; /** Sobre quem a tela estava quando a fala aconteceu. */ about?: string };

const HISTORY_TURNS = 6;
/** Atraso máximo da "escrita": resposta longa não pode demorar a aparecer. */
const MAX_WRITE_DELAY_STEPS = 60;

/**
 * O que volta ao modelo: só a conversa feita sobre a mesma escolha de "Sobre quem?" (ADR 0007: número de um Promotor não
 * acompanha a pergunta sobre outro). Pergunta pronta e resultado calculado ficam só na tela.
 */
export const historyOf = (messages: readonly ChatMessage[], about = "") => messages
  .filter((message) => !message.ready && (message.about ?? "") === about)
  .slice(-HISTORY_TURNS).map(({ role, text }) => ({ role, text }));

const calculated = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

/** O modelo marca negrito com ** e nome com crase: o negrito vira negrito e os sinais não aparecem. */
const wordsOfAnswer = (text: string) => text.replaceAll("`", "").split(/\*\*(.+?)\*\*/)
  .flatMap((segment, part) => segment.split(/(\s+)/).map((word) => ({ word, bold: part % 2 === 1 })));

/** Cada palavra entra um instante depois da outra; sem animação (reduzir movimento), o texto já está inteiro. */
function WrittenText({ text }: { text: string }) {
  return <>{wordsOfAnswer(text).map(({ word, bold }, index) => (/^\s*$/.test(word)
    ? word
    : <span key={index} className="agent-word" style={{ "--agent-word": Math.min(index / 2, MAX_WRITE_DELAY_STEPS) } as CSSProperties}>{bold ? <strong>{word}</strong> : word}</span>))}</>;
}

function Answer({ agent, message, latest, onRate }: { agent: CatalogAgent; message: ChatMessage; latest: boolean; onRate: (message: ChatMessage, rating: Rating) => void }) {
  return (
    <>
      {latest ? <span className="agent-thinking-face"><AgentCharacter agent={agent.key} mood={message.fresh ? "talking" : "idle"} /></span> : null}
      <p className="agent-text"><WrittenText text={message.text} /></p>
      {message.sources?.length ? (
        <ul className="agent-sources" aria-label="De onde vieram os números">
          {message.sources.map((source, index) => (
            <li key={index}><strong>{source.label}</strong> · {source.source} · calculado em {calculated(source.calculatedAt)}</li>
          ))}
        </ul>
      ) : null}
      {message.id ? (
        <div className="agent-rating">
          <button type="button" aria-pressed={message.rating === "bom"} onClick={() => onRate(message, "bom")}><ThumbsUp size={16} aria-hidden="true" /> Resposta boa</button>
          <button type="button" aria-pressed={message.rating === "ruim"} onClick={() => onRate(message, "ruim")}><ThumbsDown size={16} aria-hidden="true" /> Resposta ruim</button>
        </div>
      ) : null}
    </>
  );
}

interface AgentChatViewProps {
  agent: CatalogAgent;
  messages: readonly ChatMessage[];
  draft: string;
  pending: boolean;
  error: string;
  onDraft: (value: string) => void;
  onSend: (question: string) => void;
  onRate: (message: ChatMessage, rating: Rating) => void;
  /** Sobre quem o Admin escolheu ver; sem escolha, as perguntas prontas esperam. */
  scope: AgentScope | null;
  onReady: (ready: ReadyKey) => void;
  renderReady: (ready: ReadyKey) => ReactNode;
  /** O que o agente já sabe e a próxima pergunta dele, acima da conversa. */
  before?: ReactNode;
}

export function AgentChatView({ agent, messages, draft, pending, error, onDraft, onSend, onRate, onReady, renderReady, scope, before }: AgentChatViewProps) {
  /** Sem IA (desligada, sem modelo ou no limite do dia) sobram as perguntas do agente e as prontas. */
  const canAsk = agent.status === "available";
  const canSend = !pending && draft.trim() !== "";
  const submit = (event: FormEvent) => { event.preventDefault(); if (canSend) onSend(draft); };
  const keyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (canSend) onSend(draft);
  };

  const last = messages.filter((message) => !message.ready).at(-1);
  const mood: AgentMood = pending ? "thinking" : last?.fresh ? "talking" : "idle";
  /** A lista não é região viva: um resultado calculado seria lido inteiro, tabela e filtros junto. */
  const announcement = pending ? "Pensando" : last?.role === "assistant" && last.fresh ? last.text.replace(/[*`]/g, "") : "";

  return (
    <section className="agent-chat">
      <header className="agent-chat-header">
        <div className="agent-chat-title">
          {/* A chave recomeça o movimento a cada resposta nova. */}
          <span className="agent-avatar"><AgentCharacter key={last?.key} agent={agent.key} mood={mood} /></span>
          <p>Agente de IA: pode errar. Confira os números na fonte de cada resposta.</p>
        </div>
      </header>
      {before}
      <p className="agent-announcer" aria-live="polite">{announcement}</p>
      <ol className="agent-messages">
        {canAsk && messages.length === 0 ? (
          <li className="agent-examples">
            <p>Pergunte, por exemplo:</p>
            {agent.examples.map((example) => <button type="button" key={example} onClick={() => onDraft(example)}>{example}</button>)}
          </li>
        ) : null}
        {messages.map((message) => (message.ready && message.role === "assistant" ? (
          <li key={message.key} id={`agent-${message.key}`} className="agent-result">{renderReady(message.ready)}</li>
        ) : (
          <li key={message.key} className={`agent-message is-${message.role}`}>
            {message.role === "assistant" ? <Answer agent={agent} message={message} latest={message === last} onRate={onRate} /> : <p className="agent-text">{message.ready ? readyLabel(message.ready, scope) : message.text}</p>}
          </li>
        )))}
        {pending ? (
          <li className="agent-message is-assistant agent-thinking">
            <span className="agent-thinking-face"><AgentCharacter agent={agent.key} mood="thinking" /></span>
            <span className="agent-dots" aria-hidden="true"><i /><i /><i /></span> Pensando
          </li>
        ) : null}
      </ol>
      <div className="agent-ready" role="group" aria-label="Perguntas prontas">
        <p>{scope ? "Perguntas prontas, calculadas pelo sistema sem IA:" : "Escolha acima sobre quem, para abrir as perguntas prontas."}</p>
        {(Object.keys(READY_QUESTIONS) as ReadyKey[]).map((key) => <button type="button" key={key} disabled={!scope} onClick={() => onReady(key)}>{readyLabel(key, scope)}</button>)}
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {canAsk ? (
        <form className="agent-compose" onSubmit={submit}>
          <label htmlFor="agent-question">Sua pergunta</label>
          <textarea id="agent-question" rows={2} maxLength={1000} value={draft} onChange={(event) => onDraft(event.target.value)} onKeyDown={keyDown} placeholder="Escreva e aperte Enter" />
          <button type="submit" className="primary-button" disabled={!canSend}><Send size={16} aria-hidden="true" /> Enviar</button>
        </form>
      ) : <p className="route-planner-notice" role="status">{`${agent.reason} As perguntas prontas funcionam mesmo assim.`}</p>}
    </section>
  );
}
