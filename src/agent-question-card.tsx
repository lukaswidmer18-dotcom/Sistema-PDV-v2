/** Uma pergunta do agente por vez, respondida com botões e campos. Só apresentação: quem grava é src/agent-knowledge.tsx. */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { MAX_AGENT_NOTES_LENGTH } from "./agent-catalog";
import type { AgentQuestion } from "./agent-questions";
import { TRANSPORT_MODES, transportLabel } from "./promoter-transport";
import { draftToBody, emptyTransportDraft, type TransportDraft } from "./promoter-transport-draft";
import { PromoterTransportFields } from "./promoter-transport-fields";
import { parseKmPerLiterText, parseReaisText, type RouteCostSettings } from "./route-cost-settings";

type Answers = {
  onTransport: (promoterId: string, body: Record<string, unknown>) => void;
  onFuel: (settings: RouteCostSettings) => void;
  onNotes: (notes: string) => void;
};

export function AgentQuestionCard({ question, remaining, saving, error, takeFocus = false, onTransport, onFuel, onNotes, onSkip }: Answers & {
  question: AgentQuestion;
  remaining: number;
  saving: boolean;
  error: string;
  /** Depois de uma resposta ou de "Perguntar depois", o foco vai para a pergunta que entrou. */
  takeFocus?: boolean;
  onSkip: (key: string) => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  // Só ao montar: cada pergunta é um cartão novo.
  useEffect(() => { if (takeFocus) title.current?.focus(); }, []);
  const [draft, setDraft] = useState<TransportDraft>(emptyTransportDraft);
  const [price, setPrice] = useState("");
  const [consumption, setConsumption] = useState("");
  const [notes, setNotes] = useState("");
  const [localError, setLocalError] = useState("");

  function answer() {
    if (question.kind === "transport") {
      const result = draftToBody(draft);
      if (!result.ok) return setLocalError(result.error);
      if (result.body) onTransport(question.promoterId, result.body);
    } else if (question.kind === "fuel") {
      const fuelPriceCents = parseReaisText(price);
      const kmPerLiterTenths = parseKmPerLiterText(consumption);
      if (fuelPriceCents === null) return setLocalError("Informe o preço do litro em reais, de R$ 0,01 a R$ 50,00 (exemplo: 6,19).");
      if (kmPerLiterTenths === null) return setLocalError("Informe o consumo médio em km por litro, de 1,0 a 40,0 (exemplo: 11,5).");
      onFuel({ fuelPriceCents, kmPerLiterTenths });
    } else {
      if (!notes.trim()) return setLocalError("Escreva a regra ou clique em Perguntar depois.");
      onNotes(notes.trim());
    }
    setLocalError("");
  }
  const submit = (event: FormEvent) => { event.preventDefault(); answer(); };
  const message = localError || error;

  return (
    <section className="agent-question" aria-labelledby="agent-question-title">
      <p className="agent-question-count">{`Preciso saber · ${remaining === 1 ? "falta 1" : `faltam ${remaining}`}`}</p>
      <h2 id="agent-question-title" ref={title} tabIndex={-1}>
        {question.kind === "transport" ? `Como ${question.promoterName} se desloca?`
          : question.kind === "fuel" ? "Para quem não tem transporte informado, que preço e consumo eu uso?"
            : "Tem alguma regra da sua Empresa que eu deva lembrar?"}
      </h2>
      <form className="agent-question-form" onSubmit={submit}>
        {question.kind === "transport" ? (
          <>
            <div className="agent-question-options" role="group" aria-label="Meio de transporte">
              {TRANSPORT_MODES.map((mode) => <button type="button" key={mode} aria-pressed={draft.mode === mode} disabled={saving} onClick={() => { setDraft({ ...draft, mode }); setLocalError(""); }}>{transportLabel(mode)}</button>)}
            </div>
            {draft.mode ? <div className="route-planner-form"><PromoterTransportFields draft={draft} onChange={setDraft} disabled={saving} hideMode /></div> : null}
          </>
        ) : question.kind === "fuel" ? (
          <div className="route-planner-form">
            <label>Preço do litro (R$)<input type="text" inputMode="decimal" value={price} disabled={saving} placeholder="6,19" onChange={(event) => setPrice(event.target.value)} /></label>
            <label>Consumo médio (km por litro)<input type="text" inputMode="decimal" value={consumption} disabled={saving} placeholder="11,5" onChange={(event) => setConsumption(event.target.value)} /></label>
          </div>
        ) : (
          <div className="agent-notes-form">
            <label htmlFor="agent-question-notes">Regra da Empresa</label>
            <textarea id="agent-question-notes" rows={3} maxLength={MAX_AGENT_NOTES_LENGTH} value={notes} disabled={saving} placeholder="Rota acima de 120 km por dia é alta" onChange={(event) => setNotes(event.target.value)} />
            <p className="route-planner-help">Este texto vai ao modelo de IA junto com cada pergunta: não escreva telefone, documento nem outro dado pessoal.</p>
          </div>
        )}
        <div className="agent-question-actions">
          <button type="submit" className="primary-button" disabled={saving || (question.kind === "transport" && !draft.mode)}>{saving ? "Salvando..." : "Salvar resposta"}</button>
          <button type="button" className="ghost-button" disabled={saving} onClick={() => onSkip(question.key)}>Perguntar depois</button>
        </div>
      </form>
      {message ? <p className="form-error" role="alert">{message}</p> : null}
    </section>
  );
}
