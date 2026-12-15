import { SCORING_HINT, SCORING_TEXT_HINT } from "./checklist-editor-model";
import type { EditorItem } from "./checklist-editor-model";

export type PillarOption = { id: string; name: string };

/**
 * Bloco "Pontua na Nota" do editor do item: marca, Pilar e resposta que vale ponto. Texto nunca pontua (marca desabilitada).
 * A resposta certa só existe aqui, no painel do Admin: nem o pacote do dia nem o app do Promotor a recebem.
 */
export function ScoringFields({ item, pillars, onChange }: { item: EditorItem; pillars: readonly PillarOption[]; onChange: (patch: Partial<EditorItem>) => void }) {
  const isText = item.answerType === "text";
  const on = Boolean(item.scoringPillarId);
  const options = item.choices.map((choice) => choice.trim()).filter(Boolean);
  const toggleChoice = (choice: string, marked: boolean) => onChange({ scoringChoices: marked ? [...item.scoringChoices, choice] : item.scoringChoices.filter((own) => own !== choice) });
  return <fieldset className="photo-checklist-scoring">
    <label className="photo-checklist-check"><input type="checkbox" checked={on} disabled={isText || (!on && pillars.length === 0)}
      onChange={(event) => onChange({ scoringPillarId: event.target.checked ? pillars[0]?.id ?? null : null })} /> Este item pontua na Nota</label>
    {isText ? <p className="photo-checklist-note">{SCORING_TEXT_HINT}</p> : null}
    {!isText && !on && pillars.length === 0 ? <p className="photo-checklist-note">Ainda não há Pilar do Checklist. Crie um em Pesos da Nota (menu Indicadores) e volte aqui.</p> : null}
    {on ? <>
      <label className="photo-checklist-type"><span>Pilar</span><select value={item.scoringPillarId ?? ""} onChange={(event) => onChange({ scoringPillarId: event.target.value })}>
        {pillars.map((pillar) => <option key={pillar.id} value={pillar.id}>{pillar.name}</option>)}</select></label>
      {item.answerType === "yes_no" ? <div className="photo-checklist-correct" role="radiogroup" aria-label="Resposta que vale ponto">
        <span>Vale ponto:</span>
        <label><input type="radio" name="scoring-correct" checked={item.scoringCorrect === true} onChange={() => onChange({ scoringCorrect: true })} /> Sim</label>
        <label><input type="radio" name="scoring-correct" checked={item.scoringCorrect === false} onChange={() => onChange({ scoringCorrect: false })} /> Não</label>
      </div> : null}
      {item.answerType === "multiple_choice" ? <div className="photo-checklist-correct" role="group" aria-label="Opções que valem ponto">
        <span>Valem ponto:</span>
        {options.length === 0 ? <small>Escreva as opções acima.</small> : options.map((choice) => <label key={choice}><input type="checkbox" checked={item.scoringChoices.includes(choice)} onChange={(event) => toggleChoice(choice, event.target.checked)} /> {choice}</label>)}
      </div> : null}
      <p className="photo-checklist-note">{SCORING_HINT[item.answerType]}</p>
    </> : null}
  </fieldset>;
}
