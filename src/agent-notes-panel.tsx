/** "Informações importantes" do agente (ticket 32, decisão 5; ficha 05): o Admin escreve uma vez e o agente lê em toda conversa. */
import { useState, type FormEvent } from "react";
import { MAX_AGENT_NOTES_LENGTH, type AgentNotesRecord } from "./agent-catalog";
import { formatWhen } from "./route-planner-settings-panel";

export function AgentNotesPanel({ record, saving, saved, error, onSave }: {
  record: AgentNotesRecord;
  saving: boolean;
  saved: boolean;
  error: string;
  onSave: (notes: string) => void;
}) {
  const [notes, setNotes] = useState(record.notes);
  const submit = (event: FormEvent) => { event.preventDefault(); onSave(notes); };

  return <section className="route-planner-panel" aria-labelledby="agent-notes-title">
    <div><p className="eyebrow">O que o agente deve saber</p><h2 id="agent-notes-title">Informações importantes</h2></div>
    <p className="route-planner-help">Escreva uma vez o que vale para a sua Empresa e o agente lê em toda conversa. Exemplo: “Rota acima de 120 km por dia é alta”.</p>
    <p className="route-planner-help">Este texto vai ao modelo de IA junto com cada pergunta. Nomes de Promotores e PDVs do cadastro são trocados por códigos; não escreva telefone, documento nem outro dado pessoal.</p>
    <form className="agent-notes-form" onSubmit={submit}>
      <label htmlFor="agent-notes">Informações da Empresa</label>
      <textarea id="agent-notes" rows={6} maxLength={MAX_AGENT_NOTES_LENGTH} value={notes} disabled={saving} onChange={(event) => setNotes(event.target.value)} />
      <small className="route-planner-trail">{`${notes.length} de ${MAX_AGENT_NOTES_LENGTH} caracteres`}</small>
      <button className="primary-button" type="submit" disabled={saving}>{saving ? "Salvando..." : "Salvar informações"}</button>
    </form>
    {record.updatedAt && record.updatedBy ? <small className="route-planner-trail">{`Alterado por ${record.updatedBy} em ${formatWhen(record.updatedAt)}.`}</small> : null}
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    {saved && !error ? <p className="success-banner" role="status">Informações salvas. O agente já lê o texto novo.</p> : null}
  </section>;
}
