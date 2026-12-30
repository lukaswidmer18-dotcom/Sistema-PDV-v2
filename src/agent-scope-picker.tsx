/** A primeira pergunta do agente: sobre quem o Admin quer ver. O resto da tela segue a escolha. */
import { ALL_PROMOTERS, type AgentScope } from "./agent-questions";

interface AgentScopePickerProps {
  promoters: ReadonlyArray<{ id: string; name: string }>;
  scope: AgentScope | null;
  onScope: (scope: AgentScope) => void;
}

export function AgentScopePicker({ promoters, scope, onScope }: AgentScopePickerProps) {
  const choose = (id: string) => {
    const chosen = id === ALL_PROMOTERS.id ? ALL_PROMOTERS : promoters.find((promoter) => promoter.id === id);
    if (chosen) onScope({ id: chosen.id, name: chosen.name });
  };
  return (
    <div className="agent-scope">
      <label htmlFor="agent-scope">Sobre quem você quer ver?</label>
      <select id="agent-scope" value={scope?.id ?? ""} onChange={(event) => choose(event.target.value)}>
        {scope ? null : <option value="">Escolha...</option>}
        <option value={ALL_PROMOTERS.id}>Todos os Promotores (varredura geral)</option>
        {promoters.map((promoter) => <option key={promoter.id} value={promoter.id}>{promoter.name}</option>)}
      </select>
    </div>
  );
}
