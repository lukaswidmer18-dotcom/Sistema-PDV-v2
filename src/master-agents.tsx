/**
 * Célula da Central Master: liga ou desliga o agente de conversa de uma Empresa, define o limite diário e mostra o uso medido.
 */
import { useEffect, useState } from "react";
import { requestJson } from "./api-client";
import type { SystemDialogRequest } from "./system-dialog";

interface MasterAgentsProps {
  company: { id: string; name: string; d1_provisioned: number };
  ask: (request: SystemDialogRequest) => void;
}

type AgentRow = { key: string; name: string; enabled: boolean; dailyNeuronLimit: number; usage: { neuronsToday: number; neuronsLast30Days: number; questionsLast30Days: number } };
type AgentsResult = { agents: AgentRow[]; available: boolean };

const number = (value: number) => value.toLocaleString("pt-BR");

export function MasterAgents({ company, ask }: MasterAgentsProps) {
  const [result, setResult] = useState<AgentsResult | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const ready = Boolean(company.d1_provisioned);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    setLoadFailed(false);
    requestJson<AgentsResult>(`/api/master/companies/${company.id}/agents`)
      .then((value) => { if (alive) setResult(value); })
      .catch(() => { if (alive) setLoadFailed(true); });
    return () => { alive = false; };
  }, [company.id, ready, version]);

  if (!ready) return <td>Valide o banco da Empresa para configurar os agentes.</td>;
  if (loadFailed) return <td>Não foi possível ler os agentes desta Empresa.</td>;
  if (!result) return <td>Carregando…</td>;

  function configure(agent: AgentRow, enabled: boolean) {
    ask({
      title: `${enabled ? "Ligar" : "Desligar"} ${agent.name} · ${company.name}`,
      description: enabled
        ? "Os Admins desta Empresa passam a conversar com o agente. Perguntas e dados de Rota vão ao modelo no Workers AI, sem nomes de Promotor e PDV."
        : "Os Admins desta Empresa deixam de conversar com o agente. O registro de uso fica guardado.",
      fields: enabled ? [{ name: "limit", label: "Limite diário de Neurons", required: true }] : [],
      initialValues: enabled ? { limit: String(agent.dailyNeuronLimit) } : {},
      confirmLabel: enabled ? "Ligar" : "Desligar",
      onSubmit: async (values) => {
        const body = enabled ? { enabled, dailyNeuronLimit: Number(values.limit) } : { enabled };
        await requestJson(`/api/master/companies/${company.id}/agents/${agent.key}`, { method: "PUT", body: JSON.stringify(body) });
        setVersion((current) => current + 1);
      },
    });
  }

  return (
    <td>
      {result.agents.map((agent) => (
        <div key={agent.key}>
          <strong>{agent.name}: {agent.enabled ? "ligado" : "desligado"}</strong>
          <button type="button" className="link-button" aria-label={`${agent.enabled ? "Desligar" : "Ligar"} ${agent.name} de ${company.name}`} onClick={() => configure(agent, !agent.enabled)}>{agent.enabled ? "Desligar" : "Ligar"}</button>
          {agent.enabled ? <button type="button" className="link-button" onClick={() => configure(agent, true)}>Mudar limite</button> : null}
          <small>Hoje {number(agent.usage.neuronsToday)} de {number(agent.dailyNeuronLimit)} Neurons · 30 dias: {number(agent.usage.questionsLast30Days)} perguntas, {number(agent.usage.neuronsLast30Days)} Neurons</small>
        </div>
      ))}
      {result.available ? null : <small>Neste ambiente a conversa não responde: aguarda o parecer jurídico (ticket 19).</small>}
    </td>
  );
}
