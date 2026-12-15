/**
 * Regras do editor de Checklist no cliente (sem React): modelo inicial, conversão do que o servidor devolve,
 * validação do item e o texto de estado (rascunho x versão em uso). O servidor repete toda a validação.
 */
import { CHOICES_MAX, CHOICES_MIN, ITEM_TYPE_LABELS, isReleasedType, selectableItemTypes, unreleasedTypeMessage, validateChoices, type ChecklistItemType } from "./checklist-item-types";

export type EditorItem = {
  localId: string; label: string; required: boolean; active: boolean;
  answerType: ChecklistItemType; choices: string[]; photoRequired: boolean;
  /** Marca "pontua" na Nota: Pilar do Checklist (null = não pontua), Sim/Não que vale ponto e opções que valem ponto. */
  scoringPillarId: string | null; scoringCorrect: boolean | null; scoringChoices: string[];
  /** Só valem para o item de Foto. */
  minPhotos: number; maxPhotos: number;
};

export type ChecklistConfigResponse = {
  draft: { id: string; version_number: number } | null;
  current: { id: string; version_number: number; published_at?: string | null } | null;
  items: Array<{
    id: string; label: string; required: number; active: number; answer_type: ChecklistItemType;
    min_photos: number | null; max_photos: number | null; choices: string[] | null; photo_required: number;
    scoring_pillar_id?: string | null; scoring_correct?: boolean | string[] | null;
  }>;
  unsupportedItems: number;
  photoStorage?: { usedBytes: number; photoCount: number; capBytes: number };
};

export const MAX_PHOTOS_LIMIT = 30;

/**
 * Modelo inicial de uma Empresa que nunca salvou o checklist. A foto da fachada não entra aqui: é um item fixo do sistema
 * (ticket 09), sempre obrigatório e sempre o primeiro passo da Visita.
 */
const notScoring = (): Pick<EditorItem, "scoringPillarId" | "scoringCorrect" | "scoringChoices"> => ({ scoringPillarId: null, scoringCorrect: null, scoringChoices: [] });

export const initialChecklist: ReadonlyArray<Omit<EditorItem, "localId">> = [
  { label: "EXPOSIÇÃO DOS PRODUTOS", answerType: "photo", choices: [], photoRequired: false, ...notScoring(), minPhotos: 1, maxPhotos: 30, required: true, active: true },
  { label: "PESQUISA DE PREÇO", answerType: "photo", choices: [], photoRequired: false, ...notScoring(), minPhotos: 1, maxPhotos: 20, required: true, active: true },
  { label: "PRODUTO & VALIDADE", answerType: "photo", choices: [], photoRequired: false, ...notScoring(), minPhotos: 1, maxPhotos: 2, required: true, active: true },
];

/** Item novo do editor: Foto, obrigatório e ativo, como sempre foi. */
export function newEditorItem(localId: string): EditorItem {
  return { localId, label: "", required: true, active: true, answerType: "photo", choices: [], photoRequired: false, ...notScoring(), minPhotos: 1, maxPhotos: 1 };
}

/** Tipos que o seletor do editor lista: só os liberados, na lista única de `checklist-item-types`. */
export function editorTypeOptions(): Array<{ value: ChecklistItemType; label: string }> {
  return selectableItemTypes();
}

/** Opções da múltipla escolha no editor: troque o tipo e já aparecem as duas linhas mínimas, em branco. */
function withMinimumChoices(item: EditorItem): EditorItem {
  if (item.answerType !== "multiple_choice" || item.choices.length >= CHOICES_MIN) return item;
  return { ...item, choices: [...item.choices, ...Array.from({ length: CHOICES_MIN - item.choices.length }, () => "")] };
}

/** Item opcional não tem mínimo; item obrigatório tem pelo menos uma foto; o mínimo nunca passa do máximo. */
export function normalizeItem(item: EditorItem): EditorItem {
  const scored = normalizeScoring(item);
  if (scored.answerType === "multiple_choice") return withMinimumChoices(scored);
  if (scored.answerType !== "photo") return scored;
  item = scored;
  const maxPhotos = Number.isFinite(item.maxPhotos) ? item.maxPhotos : 1;
  const minPhotos = item.required ? Math.min(Math.max(Math.trunc(item.minPhotos) || 1, 1), Math.max(Math.trunc(maxPhotos), 1)) : 0;
  // O item de Foto não usa a marca "exige foto": a foto é a própria resposta.
  return { ...item, photoRequired: false, minPhotos, maxPhotos };
}

/** A marca "pontua" só guarda o que o tipo usa: texto nunca pontua, Foto não tem resposta certa, Sim/Não e escolha têm a sua. */
function normalizeScoring(item: EditorItem): EditorItem {
  if (item.answerType === "text" || !item.scoringPillarId) return { ...item, ...notScoring() };
  if (item.answerType === "yes_no") return { ...item, scoringChoices: [] };
  if (item.answerType === "multiple_choice") return { ...item, scoringCorrect: null, scoringChoices: item.scoringChoices.filter((choice) => item.choices.some((own) => own.trim() === choice)) };
  return { ...item, scoringCorrect: null, scoringChoices: [] };
}

/** O que impede a marca "pontua" de valer, em português, ou null. Espelha o servidor. */
export function scoringProblem(item: EditorItem): string | null {
  if (!item.scoringPillarId) return null;
  if (item.answerType === "yes_no" && item.scoringCorrect === null) return "Diga qual resposta vale ponto: Sim ou Não.";
  if (item.answerType !== "multiple_choice") return null;
  const options = item.choices.map((choice) => choice.trim()).filter(Boolean);
  const marked = item.scoringChoices.filter((choice) => options.includes(choice));
  if (marked.length === 0) return "Escolha ao menos uma opção que vale ponto.";
  if (marked.length >= options.length) return "Nem todas as opções podem valer ponto: assim a pergunta não distingue nada.";
  return null;
}

/** Explica a marca "a resposta exige foto" ao Admin (só os tipos que não são Foto a têm). */
export const PHOTO_REQUIRED_HINT = "Uma foto, tirada pela câmera no mesmo cartão do item. A Visita só encerra com a resposta e a foto. Se o item for opcional e o Promotor responder, a foto passa a ser exigida; se ele não responder, nada trava.";

/** Texto da linha do item na lista do editor: o tipo (com as opções) e, quando vale, "exige foto". */
export function itemListSummary(item: EditorItem): string {
  if (item.answerType === "photo") return `${item.required ? `Mín. ${item.minPhotos} · ` : ""}Máx. ${item.maxPhotos} ${item.maxPhotos === 1 ? "foto" : "fotos"}`;
  const base = item.answerType === "multiple_choice" ? `${ITEM_TYPE_LABELS[item.answerType]} · ${item.choices.length} opções` : ITEM_TYPE_LABELS[item.answerType];
  return item.photoRequired ? `${base} · exige foto` : base;
}

/** O que a marca "pontua" significa para cada tipo (o Admin configura sem testar no celular). */
export const SCORING_HINT: Readonly<Record<ChecklistItemType, string>> = {
  photo: "Pontua se o Promotor enviar ao menos uma foto neste item. Sem foto, o item vale 0.",
  yes_no: "Pontua se o Promotor responder o que você marcou. Sem resposta ou resposta diferente, o item vale 0, mesmo que seja opcional. O Promotor não vê qual resposta vale ponto.",
  multiple_choice: "Pontua se o Promotor escolher uma das opções marcadas. Sem resposta ou outra opção, o item vale 0, mesmo que seja opcional. O Promotor não vê quais valem ponto. Marque ao menos uma e não todas.",
  text: "",
};
export const SCORING_TEXT_HINT = "Texto curto nunca pontua na Nota. Para pontuar, use um item de Sim/Não ou de Múltipla escolha.";

/** Linha de resumo na lista: o resumo do tipo e, quando o item pontua, o nome do Pilar. */
export function itemScoringSummary(item: EditorItem, pillars: ReadonlyArray<{ id: string; name: string }>): string {
  const base = itemListSummary(item);
  if (!item.scoringPillarId) return base;
  const name = pillars.find((pillar) => pillar.id === item.scoringPillarId)?.name;
  return `${base} · pontua${name ? ` em ${name}` : ""}`;
}

/** O item como será guardado ao concluir a edição: descrição e opções sem espaços nas pontas. */
export function finalizeItem(item: EditorItem): EditorItem {
  const label = item.label.trim();
  return normalizeItem(item.answerType === "multiple_choice" ? { ...item, label, choices: item.choices.map((choice) => choice.trim()) } : { ...item, label });
}

/** Lista de opções: cada função devolve uma lista nova, sem alterar a recebida. */
export function setChoice(choices: readonly string[], index: number, value: string): string[] {
  return choices.map((choice, position) => position === index ? value : choice);
}
export function addChoice(choices: readonly string[]): string[] {
  return choices.length >= CHOICES_MAX ? [...choices] : [...choices, ""];
}
export function removeChoice(choices: readonly string[], index: number): string[] {
  return choices.length <= CHOICES_MIN ? [...choices] : choices.filter((_, position) => position !== index);
}
export function moveChoice(choices: readonly string[], index: number, direction: -1 | 1): string[] {
  const target = index + direction;
  if (index < 0 || index >= choices.length || target < 0 || target >= choices.length) return [...choices];
  const next = [...choices];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}
/** O que impede as opções de valer, em português, ou null. */
export function choicesProblem(choices: readonly string[]): string | null {
  return validateChoices([...choices]).error ?? null;
}

export function validateEditorItem(item: EditorItem): string | null {
  if (!item.label.trim() || item.label.trim().length > 240) return "Informe a descrição do item (até 240 caracteres).";
  if (!isReleasedType(item.answerType)) return unreleasedTypeMessage(item.answerType);
  if (item.answerType === "multiple_choice") return validateChoices(item.choices).error ?? scoringProblem(item);
  if (item.answerType === "yes_no") return scoringProblem(item);
  if (item.answerType !== "photo") return null;
  if (!Number.isInteger(item.maxPhotos) || item.maxPhotos < 1 || item.maxPhotos > MAX_PHOTOS_LIMIT) return `Informe um máximo de 1 a ${MAX_PHOTOS_LIMIT} fotos.`;
  if (!Number.isInteger(item.minPhotos) || item.minPhotos < 0 || item.minPhotos > item.maxPhotos) return `O mínimo de fotos deve ficar entre 0 e o máximo (${item.maxPhotos}).`;
  if (item.required && item.minPhotos < 1) return "Item obrigatório precisa de pelo menos 1 foto.";
  return null;
}

export function itemsFromConfig(config: ChecklistConfigResponse, newId: () => string): EditorItem[] {
  return config.items.map((item) => normalizeItem({
    localId: item.id || newId(), label: item.label, required: Boolean(item.required), active: Boolean(item.active),
    answerType: item.answer_type, choices: item.choices ?? [], photoRequired: Boolean(item.photo_required),
    scoringPillarId: item.scoring_pillar_id ?? null, scoringCorrect: typeof item.scoring_correct === "boolean" ? item.scoring_correct : null,
    scoringChoices: Array.isArray(item.scoring_correct) ? item.scoring_correct : [],
    minPhotos: item.min_photos ?? 1, maxPhotos: item.max_photos ?? 1,
  }));
}

export function templateItems(newId: () => string): EditorItem[] {
  return initialChecklist.map((item) => ({ ...item, localId: newId() }));
}

export type DraftPayloadItem = {
  label: string; required: boolean; active: boolean; answerType: ChecklistItemType;
  minPhotos?: number; maxPhotos?: number; choices?: string[]; photoRequired?: boolean;
  scoring?: { pillarId: string; correct?: boolean | string[] };
};

/** A marca "pontua" como o servidor a recebe: Pilar e, conforme o tipo, a resposta certa. Item que não pontua não manda nada. */
function scoringPayload(item: EditorItem): Pick<DraftPayloadItem, "scoring"> {
  if (!item.scoringPillarId || item.answerType === "text") return {};
  const { scoringPillarId: pillarId } = item;
  if (item.answerType === "yes_no") return { scoring: { pillarId, correct: item.scoringCorrect ?? false } };
  if (item.answerType === "multiple_choice") return { scoring: { pillarId, correct: item.scoringChoices } };
  return { scoring: { pillarId } };
}

/** O que vai ao servidor: a Foto manda mínimo e máximo; os outros tipos mandam a marca "exige foto" (e as opções, na escolha). */
export function toDraftPayload(items: readonly EditorItem[]): { items: DraftPayloadItem[] } {
  return {
    items: items.map((item): DraftPayloadItem => {
      const { label, required, active, answerType } = item;
      if (answerType === "photo") return { label, required, active, answerType, minPhotos: item.minPhotos, maxPhotos: item.maxPhotos, ...scoringPayload(item) };
      return {
        label, required, active, answerType, photoRequired: item.photoRequired, ...scoringPayload(item),
        ...(answerType === "multiple_choice" ? { choices: item.choices } : {}),
      };
    }),
  };
}

export type ChecklistStatus = { title: string; detail: string; canPublish: boolean };

export function checklistStatus(config: ChecklistConfigResponse | null, input: { dirty: boolean; itemCount: number }): ChecklistStatus {
  if (!config) return { title: "Carregando...", detail: "", canPublish: false };
  const inUse = config.current ? `versão ${config.current.version_number} em uso` : "nenhuma versão publicada ainda";
  if (config.draft) {
    return {
      title: `Rascunho ${config.draft.version_number}`,
      detail: input.dirty ? `Alterações ainda não salvas · ${inUse}` : `Salvo, ainda não publicado · ${inUse}`,
      canPublish: !input.dirty && input.itemCount > 0,
    };
  }
  if (config.current) {
    return {
      title: `Versão ${config.current.version_number} em uso`,
      detail: input.dirty ? "Alterações ainda não salvas: ao salvar, vira o rascunho da próxima versão" : "Sem rascunho. Edite e salve para preparar a próxima versão",
      canPublish: false,
    };
  }
  return { title: "Modelo inicial", detail: input.dirty ? "Ainda não salvo · nenhuma versão publicada ainda" : "Nenhuma versão publicada ainda", canPublish: false };
}
