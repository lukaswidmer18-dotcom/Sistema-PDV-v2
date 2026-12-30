/** Catálogo da aba Agentes (ticket 32, decisão 16): o que cada agente faz e se dá para conversar agora. Os números abrem sempre. */
import type { AgentInfo, AgentStatus } from "./agent-catalog";
import { AgentCharacter } from "./agent-character";

export type CatalogAgent = AgentInfo & { status: AgentStatus; reason: string };

export const AGENT_STATUS_LABELS: Readonly<Record<AgentStatus, string>> = {
  available: "Disponível", off: "Conversa desligada", unavailable: "Conversa indisponível", limit: "Limite do dia",
};

export function AgentCatalogView({ agents, onOpen }: { agents: readonly CatalogAgent[]; onOpen: (agent: CatalogAgent) => void }) {
  return (
    <div className="agents-catalog">
      {agents.map((agent) => (
        <article key={agent.key} className={`agent-card is-${agent.status}`}>
          <span className="agent-avatar"><AgentCharacter agent={agent.key} mood={agent.status === "available" ? "idle" : "still"} /></span>
          <h2>{agent.name}</h2>
          <p className="agent-state"><span className="agent-dot" aria-hidden="true" />{AGENT_STATUS_LABELS[agent.status]}</p>
          <p>{agent.summary}</p>
          {agent.reason ? <p className="agent-reason">{agent.reason}</p> : null}
          <button type="button" className="primary-button" onClick={() => onOpen(agent)}>{agent.status === "available" ? "Conversar" : "Abrir perguntas prontas"}</button>
        </article>
      ))}
    </div>
  );
}
