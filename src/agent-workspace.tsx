/** Um agente aberto: uma conversa só. O agente pergunta o que falta, e as perguntas prontas são respondidas pelo sistema, sem IA. */
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { CatalogAgent } from "./agent-catalog-view";
import { AgentChat } from "./agent-chat";
import { AgentKnowledge } from "./agent-knowledge";
import { isOnePromoter, type AgentScope, type ReadyKey } from "./agent-questions";
import { RoutePlannerAnalysisPanel } from "./route-planner-analysis-panel";
import { RoutePlannerSummaryPanel } from "./route-planner-summary-panel";
import { RoutePlannerSweepPanel } from "./route-planner-sweep-panel";

export function AgentWorkspace({ agent, onBack }: { agent: CatalogAgent; onBack: () => void }) {
  /** Sobe a cada resposta salva que muda número: os resultados já na tela são refeitos. */
  const [refreshKey, setRefreshKey] = useState(0);
  const [scope, setScope] = useState<AgentScope | null>(null);
  /** "" = todos. A `key` faz o resultado na tela recomeçar quando a escolha muda. */
  const chosen = isOnePromoter(scope) ? scope.id : "";
  const renderReady = (ready: ReadyKey) => {
    if (ready === "summary") return <RoutePlannerSummaryPanel key={chosen} promoterId={chosen} refreshKey={refreshKey} />;
    return chosen ? <RoutePlannerAnalysisPanel key={chosen} promoterId={chosen} refreshKey={refreshKey} /> : <RoutePlannerSweepPanel refreshKey={refreshKey} />;
  };

  return (
    <div className="agent-workspace">
      <header className="agent-workspace-header">
        <button type="button" className="agent-back" onClick={onBack}><ArrowLeft size={18} aria-hidden="true" /> Agentes</button>
        <h1>{agent.name}</h1>
        <p className="route-planner-help">Distância e custo são estimativas. Nada muda em Rota sem você confirmar, e o Promotor não vê.</p>
      </header>
      <AgentChat agent={agent} scope={scope} renderReady={renderReady}
        before={<AgentKnowledge scope={scope} onScope={setScope} onSaved={() => setRefreshKey((key) => key + 1)} />} />
    </div>
  );
}
