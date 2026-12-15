/**
 * Lista de opções da múltipla escolha no editor do Checklist (ticket 04 de checklist-tipos-de-item).
 * A ordem aqui é a ordem em que o Promotor vê as opções. A lista vale por versão: depois de publicada, não muda.
 */
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { CHOICES_MAX, CHOICES_MIN, CHOICE_MAX_LENGTH } from "./checklist-item-types";
import { addChoice, choicesProblem, moveChoice, removeChoice, setChoice } from "./checklist-editor-model";

type Props = { choices: readonly string[]; onChange: (choices: string[]) => void };

export function ChoicesEditor({ choices, onChange }: Props) {
  const problem = choicesProblem(choices);
  return <fieldset className="photo-checklist-choices">
    <legend>Opções (na ordem em que o Promotor as vê)</legend>
    <ol>
      {choices.map((choice, index) => <li key={index}>
        <input value={choice} maxLength={CHOICE_MAX_LENGTH} placeholder={`Opção ${index + 1}`} aria-label={`Opção ${index + 1}`} onChange={(event) => onChange(setChoice(choices, index, event.target.value))} />
        <button type="button" aria-label={`Mover a opção ${index + 1} para cima`} disabled={index === 0} onClick={() => onChange(moveChoice(choices, index, -1))}><ArrowUp size={16} /></button>
        <button type="button" aria-label={`Mover a opção ${index + 1} para baixo`} disabled={index === choices.length - 1} onClick={() => onChange(moveChoice(choices, index, 1))}><ArrowDown size={16} /></button>
        <button type="button" aria-label={`Remover a opção ${index + 1}`} disabled={choices.length <= CHOICES_MIN} onClick={() => onChange(removeChoice(choices, index))}><Trash2 size={16} /></button>
      </li>)}
    </ol>
    <div className="photo-checklist-choices-footer">
      <button type="button" className="photo-checklist-choice-add" disabled={choices.length >= CHOICES_MAX} onClick={() => onChange(addChoice(choices))}><Plus size={16} aria-hidden="true" /> Adicionar opção</button>
      <small>{choices.length} de {CHOICES_MAX} opções (mínimo {CHOICES_MIN})</small>
    </div>
    {problem ? <p className="photo-checklist-note" role="status">{problem}</p> : null}
  </fieldset>;
}
