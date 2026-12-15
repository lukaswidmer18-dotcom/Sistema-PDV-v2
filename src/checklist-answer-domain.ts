/**
 * Resposta de item do Checklist (spec checklist-tipos-de-item, ticket 02). Uma função só valida a resposta,
 * e a gravação e o encerramento da Visita usam a mesma: o app e o servidor nunca divergem.
 */
import { PHOTO_REQUIRED_MESSAGE, PHOTO_WITHOUT_ANSWER_MESSAGE, validateChecklistAnswer } from "./visit-domain";
import type { ChecklistItemType } from "./checklist-item-types";

/** O item como o banco o guarda (colunas de `checklist_items` que a validação precisa). */
export type StoredChecklistItem = {
  id: string;
  label: string;
  answer_type: ChecklistItemType;
  required: number;
  min_photos: number | null;
  max_photos: number | null;
  choices_json: string | null;
  photo_required: number;
};

export function parseStoredAnswer(json: string | null): unknown {
  if (json === null) return undefined;
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}

export function parseStoredChoices(json: string | null): string[] | undefined {
  if (json === null) return undefined;
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed) && parsed.every((choice) => typeof choice === "string") ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** Erros da resposta de um item, em português. Lista vazia: a resposta cobre o item (e a foto, quando ela é exigida). */
export function checklistItemErrors(item: StoredChecklistItem, answer: unknown, photoCount: number): string[] {
  return validateChecklistAnswer({
    definition: {
      id: item.id,
      type: item.answer_type,
      required: Boolean(item.required),
      minPhotos: item.min_photos ?? undefined,
      maxPhotos: item.max_photos ?? undefined,
      choices: parseStoredChoices(item.choices_json),
      photoRequired: Boolean(item.photo_required),
    },
    answer,
    photoCount,
  });
}

/** O erro é do vínculo entre a resposta e a foto que ela exige (não da resposta em si). */
export function isPhotoPairingError(error: string): boolean {
  return error === PHOTO_REQUIRED_MESSAGE || error === PHOTO_WITHOUT_ANSWER_MESSAGE;
}

/**
 * A resposta como será gravada: o texto curto perde os espaços das pontas (o contador e o limite valem para o texto
 * limpo). Os demais tipos seguem como chegaram.
 */
export function normalizeSubmittedAnswer(item: StoredChecklistItem, answer: unknown): unknown {
  return item.answer_type === "text" && typeof answer === "string" ? answer.trim() : answer;
}

/**
 * Erros de uma resposta que o Promotor está enviando agora. A resposta tem de existir (um item opcional também não
 * aceita resposta vazia: para "não responder", basta não enviar) e o item de Foto não recebe resposta, só fotos.
 * A foto que a resposta exige (ticket 05) é conferida no encerramento, não aqui.
 */
export function submittedAnswerErrors(item: StoredChecklistItem, answer: unknown): string[] {
  if (item.answer_type === "photo") return ["Este item pede foto: envie a foto, não uma resposta."];
  return checklistItemErrors({ ...item, required: 1, photo_required: 0 }, answer, 0);
}
