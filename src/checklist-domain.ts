/**
 * Validação do rascunho do Checklist enviado pelo Admin. O item carrega tipo, opções e a marca "a resposta exige foto".
 * Só os tipos liberados em `checklist-item-types` são aceitos; os outros voltam 422 (spec checklist-tipos-de-item).
 */
import {
  RELEASED_ITEM_TYPES, isChecklistItemType, isReleasedType, unreleasedTypeMessage, validateChoices, type ChecklistItemType,
} from "./checklist-item-types";
import { validateItemScoring, type ItemScoring } from "./checklist-scoring";

export const CHECKLIST_MAX_ITEMS = 50;
export const CHECKLIST_MAX_PHOTOS_PER_ITEM = 30;
export const CHECKLIST_LABEL_MAX = 240;

export type DraftItemInput = {
  label: string;
  required: boolean;
  active: boolean;
  answerType: ChecklistItemType;
  /** Só o item de Foto tem mínimo e máximo de fotos; nos outros tipos ficam `null`. */
  minPhotos: number | null;
  maxPhotos: number | null;
  /** Só a múltipla escolha tem opções. */
  choices: string[] | null;
  /** "A resposta exige foto": vale para os tipos que não são Foto; no item de Foto é sempre `false`. */
  photoRequired: boolean;
  /** Marca "pontua" na Nota: Pilar e resposta certa. Texto nunca pontua. `null` quando o item não pontua. */
  scoring: ItemScoring | null;
};

export type ParsedDraft =
  | { items: DraftItemInput[]; error?: undefined; status?: undefined }
  | { items?: undefined; error: string; status: 400 | 422 };

/** Mínimo padrão quando o cliente antigo não envia `minPhotos`: obrigatório pede 1 foto, opcional pode ficar sem. */
export function defaultMinPhotos(required: boolean): number {
  return required ? 1 : 0;
}

const fail = (error: string, status: 400 | 422 = 400): ParsedDraft => ({ error, status });

export function parseDraftItems(raw: unknown, released: readonly ChecklistItemType[] = RELEASED_ITEM_TYPES, pillarIds: ReadonlySet<string> = new Set()): ParsedDraft {
  if (!Array.isArray(raw) || raw.length > CHECKLIST_MAX_ITEMS) return fail(`Informe até ${CHECKLIST_MAX_ITEMS} itens.`);
  const items: DraftItemInput[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") return fail("Item inválido.");
    const item = entry as Record<string, unknown>;
    const label = typeof item.label === "string" ? item.label.trim() : "";
    const { required, active } = item;
    if (!label || label.length > CHECKLIST_LABEL_MAX || typeof required !== "boolean" || typeof active !== "boolean") {
      return fail("Informe rótulo, estado e obrigatoriedade do item (descrição de até 240 caracteres).");
    }
    // Cliente antigo não manda o tipo: vale Foto, como sempre valeu.
    const answerType = item.answerType === undefined ? "photo" : item.answerType;
    if (!isChecklistItemType(answerType)) return fail(`Tipo de item inválido em "${label}".`);
    if (!isReleasedType(answerType, released)) return fail(unreleasedTypeMessage(answerType), 422);

    const choices = parseChoices(item.choices, answerType, label);
    if (choices.error !== undefined) return fail(choices.error);
    const photoRequired = item.photoRequired === undefined ? false : item.photoRequired;
    if (typeof photoRequired !== "boolean") return fail(`A marca "a resposta exige foto" é inválida em "${label}".`);

    const scoring = validateItemScoring(item.scoring, { answerType, label, choices: choices.value, pillarIds });
    if (scoring.error !== undefined) return fail(scoring.error, 422);

    if (answerType !== "photo") {
      items.push({ label, required, active, answerType, minPhotos: null, maxPhotos: null, choices: choices.value, photoRequired, scoring: scoring.scoring });
      continue;
    }
    const { maxPhotos } = item;
    if (typeof maxPhotos !== "number" || !Number.isInteger(maxPhotos) || maxPhotos < 1 || maxPhotos > CHECKLIST_MAX_PHOTOS_PER_ITEM) {
      return fail(`Informe rótulo, estado, obrigatoriedade e máximo de 1 a ${CHECKLIST_MAX_PHOTOS_PER_ITEM} fotos.`);
    }
    const minPhotos = item.minPhotos === undefined ? defaultMinPhotos(required) : item.minPhotos;
    if (typeof minPhotos !== "number" || !Number.isInteger(minPhotos) || minPhotos < 0 || minPhotos > maxPhotos) {
      return fail(`O mínimo de fotos deve ficar entre 0 e o máximo (${maxPhotos}) em "${label}".`);
    }
    if (required && minPhotos < 1) return fail(`"${label}" é obrigatório e precisa de pelo menos 1 foto.`);
    // O item de Foto não usa a marca "exige foto": a foto é a própria resposta.
    items.push({ label, required, active, answerType, minPhotos, maxPhotos, choices: null, photoRequired: false, scoring: scoring.scoring });
  }
  return { items };
}

function parseChoices(raw: unknown, type: ChecklistItemType, label: string): { value: string[] | null; error?: undefined } | { value?: undefined; error: string } {
  if (type === "multiple_choice") {
    const checked = validateChoices(raw);
    return checked.error === undefined ? { value: checked.choices } : { error: `${checked.error} (item "${label}")` };
  }
  const empty = raw === undefined || raw === null || (Array.isArray(raw) && raw.length === 0);
  return empty ? { value: null } : { error: `Só a múltipla escolha tem opções (item "${label}").` };
}
