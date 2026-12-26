/** Aba Agentes (ticket 32, decisões 16 e 17): catálogo e conversa. Só o Admin chega aqui. */
import { useEffect, useState } from "react";
import { requestJson } from "./api-client";
import { AgentCatalogView, type CatalogAgent } from "./agent-catalog-view";
import { AgentChat } from "./agent-chat";
import "./agents-screen.css";
import "./agent-character.css";

export function AgentsScreen() {
  const [agents, setAgents] = useState<CatalogAgent[] | null>(null);
  const [open, setOpen] = useState<CatalogAgent | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) return;
    let active = true;
    requestJson<{ agents: CatalogAgent[] }>("/api/agents")
      .then((result) => { if (active) { setAgents(result.agents); setError(""); } })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Não foi possível abrir os agentes"); });
    return () => { active = false; };
  }, [open]);

  if (open) return <div className="agents-page"><AgentChat agent={open} onBack={() => setOpen(null)} /></div>;
  return (
    <div className="agents-page">
      <header className="agents-header">
        <p className="eyebrow">Inteligência artificial</p>
        <h1>Agentes</h1>
        <p>Escolha um agente e pergunte com as suas palavras. Nenhum agente altera nada no sistema.</p>
      </header>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {agents ? <AgentCatalogView agents={agents} onOpen={setOpen} /> : error ? null : <p role="status">Carregando os agentes…</p>}
    </div>
  );
}
