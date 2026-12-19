/**
 * Cartões dos itens de resposta da central de etapas (Sim/Não e texto curto). O estado "respondido" aparece em texto,
 * nunca só por cor. A resposta de texto vive como texto simples: o React o escreve escapado, sem interpretar marcação.
 */
import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent } from "react";
import { CheckCircle2, CircleHelp, CloudOff, LockKeyhole } from "lucide-react";
import { TEXT_ANSWER_MAX, textAnswerProblem, textCounterLabel } from "./checklist-item-types";
import { browserDraftStorage, clearTextDraft, loadTextDraft, saveTextDraft } from "./checklist-text-draft";
import type { ChecklistAnswers } from "./use-checklist-answers";
import { useRisingEdge, useShake } from "./use-motion-cues";
import { AnswerPhoto, type PhotoUi, type StepPhotos } from "./visit-photo-attachment";
import { describeAnswer, type AnswerStepProgress } from "./visit-photos-model";

/** As peças para a foto que a resposta exige: as fotos do item e o que a tela de fotos oferece. */
export type AnswerPhotoProps = { photos: StepPhotos; ui: PhotoUi };
type CardProps = { step: AnswerStepProgress; answers: ChecklistAnswers; photo?: AnswerPhotoProps };

/** A foto que a resposta exige, no fim do cartão (nada quando o item não a exige). */
function PhotoSlot({ step, photo }: { step: AnswerStepProgress; photo?: AnswerPhotoProps }) {
  return photo && step.photo ? <AnswerPhoto step={step} photos={photo.photos} ui={photo.ui} /> : null;
}

function answerHint(step: AnswerStepProgress): string {
  if (step.locked) return "Libera depois da foto da fachada.";
  if (!step.supported) return "Este tipo de item ainda não pode ser respondido neste aparelho.";
  const kind = step.required ? "Obrigatório" : "Opcional";
  const photo = step.photo ? " A resposta exige foto." : "";
  if (step.type === "text") return `${kind}: escreva até ${TEXT_ANSWER_MAX} caracteres.${photo}`;
  return (step.type === "multiple_choice" ? `${kind}: escolha uma opção.` : `${kind}: responda Sim ou Não.`) + photo;
}

function StepIcon({ step }: { step: AnswerStepProgress }) {
  return <span className="vs-step-icon" aria-hidden="true">{step.locked ? <LockKeyhole size={18} /> : step.answered ? <CheckCircle2 size={18} /> : <CircleHelp size={18} />}</span>;
}

function QueuedNote({ step }: { step: AnswerStepProgress }) {
  return step.queued ? <p className="form-note" role="status"><CloudOff size={15} aria-hidden="true" /> Resposta guardada neste aparelho. Ela será enviada quando houver conexão.</p> : null;
}

/** Item Sim/Não: dois botões grandes. */
function YesNoCard({ step, answers, photo }: CardProps) {
  const justDone = useRisingEdge(step.answered);
  const busy = answers.busyItems.has(step.itemId);
  const disabled = step.locked || !step.supported || busy;
  const choose = (value: boolean) => { if (!disabled && step.value !== value) void answers.submit({ id: step.itemId, label: step.label }, value); };
  return <article className={`vs-step vs-answer${step.answered ? " is-complete" : ""}${justDone ? " is-just-done" : ""}${step.locked ? " is-locked" : ""}`} aria-label={step.label}>
    <header className="vs-step-head">
      <StepIcon step={step} />
      <div><h4>{step.label}</h4><p>{answerHint(step)}</p></div>
      <span className="vs-progress">{step.answered ? `Respondido: ${describeAnswer(step.value)}` : "Sem resposta"}</span>
    </header>
    <div className="vs-answer-buttons" role="group" aria-label={`Resposta de ${step.label}`}>
      {([[true, "Sim"], [false, "Não"]] as const).map(([value, text]) => <button key={text} type="button" className={`vs-answer-button${step.answered && step.value === value ? " is-selected" : ""}`}
        aria-pressed={step.answered && step.value === value} disabled={disabled} onClick={() => choose(value)}>{text}</button>)}
    </div>
    <QueuedNote step={step} />
    {answers.errors[step.itemId] ? <p className="form-error" role="alert">{answers.errors[step.itemId]}</p> : null}
    <PhotoSlot step={step} photo={photo} />
  </article>;
}

/** Item de texto curto: campo com contador e rascunho no aparelho até a resposta ser enviada. */
function TextCard({ step, answers, visitId, photo }: CardProps & { visitId: string }) {
  const justDone = useRisingEdge(step.answered);
  const storage = useMemo(browserDraftStorage, []);
  const saved = typeof step.value === "string" ? step.value : "";
  const [text, setText] = useState(() => loadTextDraft(storage, visitId, step.itemId) ?? saved);
  const [touched, setTouched] = useState(() => (loadTextDraft(storage, visitId, step.itemId) ?? saved) !== saved);
  // Enquanto a pessoa não mexeu, o campo acompanha a resposta confirmada (por exemplo, depois da recarga).
  useEffect(() => { if (!touched) setText(saved); }, [saved, touched]);

  const busy = answers.busyItems.has(step.itemId);
  const disabled = step.locked || !step.supported || busy;
  const filled = text.trim().length > 0;
  const problem = filled ? textAnswerProblem(text) : null;
  const unsent = filled && text.trim() !== saved;
  const canSend = !disabled && filled && !problem && unsent;
  const counterId = `vs-counter-${step.itemId}`;
  const shaker = useShake();

  function change(event: ChangeEvent<HTMLTextAreaElement>) {
    const next = event.target.value;
    // Sacode só no instante em que o texto passa do limite digitando, nunca por um rascunho que já abre acima dele.
    if (next.trim().length > 0 && textAnswerProblem(next) && !problem) shaker.shake();
    setText(next);
    setTouched(true);
    if (next.trim() === saved) clearTextDraft(storage, visitId, step.itemId);
    else saveTextDraft(storage, visitId, step.itemId, next);
  }

  async function send() {
    if (!canSend) return;
    const value = text.trim();
    if (await answers.submit({ id: step.itemId, label: step.label }, value)) {
      clearTextDraft(storage, visitId, step.itemId);
      setText(value);
      setTouched(false);
    }
  }

  return <article className={`vs-step vs-answer${step.answered ? " is-complete" : ""}${justDone ? " is-just-done" : ""}${step.locked ? " is-locked" : ""}`} aria-label={step.label}>
    <header className="vs-step-head">
      <StepIcon step={step} />
      <div><h4>{step.label}</h4><p>{answerHint(step)}</p></div>
      <span className="vs-progress">{step.answered ? "Respondido" : "Sem resposta"}</span>
    </header>
    <textarea className={`vs-text-input ${shaker.props.className}`} data-shake={shaker.props["data-shake"]} rows={3} value={text} disabled={disabled} onChange={change} aria-label={`Resposta de ${step.label}`}
      aria-describedby={counterId} aria-invalid={problem ? true : undefined} />
    <p id={counterId} className={`vs-counter${problem ? " is-over" : ""}`} aria-live="polite">{textCounterLabel(text)}</p>
    {problem ? <p className="form-error" role="alert">{problem}</p> : null}
    {unsent && !problem && !busy ? <p className="form-note" role="status">Texto ainda não enviado. Toque em Salvar resposta.</p> : null}
    <button className="primary-button" type="button" disabled={!canSend} onClick={() => void send()}>{busy ? "Enviando..." : step.answered ? "Atualizar resposta" : "Salvar resposta"}</button>
    <QueuedNote step={step} />
    {answers.errors[step.itemId] ? <p className="form-error" role="alert">{answers.errors[step.itemId]}</p> : null}
    <PhotoSlot step={step} photo={photo} />
  </article>;
}

/** Item de múltipla escolha: lista de seleção única, na ordem do Admin; tocar numa opção envia a resposta. */
function ChoiceCard({ step, answers, photo }: CardProps) {
  const justDone = useRisingEdge(step.answered);
  const busy = answers.busyItems.has(step.itemId);
  const disabled = step.locked || !step.supported || busy;
  const choose = (value: string) => { if (!disabled && step.value !== value) void answers.submit({ id: step.itemId, label: step.label }, value); };
  return <article className={`vs-step vs-answer${step.answered ? " is-complete" : ""}${justDone ? " is-just-done" : ""}${step.locked ? " is-locked" : ""}`} aria-label={step.label}>
    <header className="vs-step-head">
      <StepIcon step={step} />
      <div><h4>{step.label}</h4><p>{answerHint(step)}</p></div>
      <span className="vs-progress">{step.answered ? "Respondido" : "Sem resposta"}</span>
    </header>
    <div className="vs-choice-list" role="radiogroup" aria-label={`Resposta de ${step.label}`}>
      {step.choices.map((choice) => {
        const selected = step.answered && step.value === choice;
        return <button key={choice} type="button" role="radio" aria-checked={selected} className={`vs-choice${selected ? " is-selected" : ""}`} disabled={disabled} onClick={() => choose(choice)}>
          <span className="vs-choice-mark" aria-hidden="true" />{choice}{selected ? <span className="vs-choice-state"> · escolhida</span> : null}
        </button>;
      })}
    </div>
    <QueuedNote step={step} />
    {answers.errors[step.itemId] ? <p className="form-error" role="alert">{answers.errors[step.itemId]}</p> : null}
    <PhotoSlot step={step} photo={photo} />
  </article>;
}

export function AnswerCard({ step, answers, visitId, photo }: CardProps & { visitId: string }) {
  if (step.type === "text" && step.supported) return <TextCard step={step} answers={answers} visitId={visitId} photo={photo} />;
  if (step.type === "multiple_choice" && step.supported) return <ChoiceCard step={step} answers={answers} photo={photo} />;
  return <YesNoCard step={step} answers={answers} photo={photo} />;
}
