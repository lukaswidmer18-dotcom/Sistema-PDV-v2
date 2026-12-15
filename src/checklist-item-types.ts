/**
 * Tipos de item do Checklist e quais deles estão liberados (spec checklist-tipos-de-item, ticket 01).
 * Este é o ÚNICO lugar que diz quais tipos o Admin pode criar: o servidor (rascunho e bloqueio de edição) e o editor
 * (seletor de tipo) leem a mesma lista. Cada ticket seguinte libera um tipo, junto do que o Promotor precisa para
 * respondê-lo, para o Admin nunca publicar um item que o app não sabe responder.
 */

export const CHECKLIST_ITEM_TYPES = ["photo", "text", "yes_no", "multiple_choice"] as const;
export type ChecklistItemType = (typeof CHECKLIST_ITEM_TYPES)[number];

/** Tipos que o Admin já pode criar: os quatro (Foto, Sim/Não, Texto curto e Múltipla escolha). */
export const RELEASED_ITEM_TYPES: readonly ChecklistItemType[] = ["photo", "yes_no", "text", "multiple_choice"];

export const ITEM_TYPE_LABELS: Readonly<Record<ChecklistItemType, string>> = {
  photo: "Foto",
  yes_no: "Sim/Não",
  text: "Texto curto",
  multiple_choice: "Múltipla escolha",
};

export const CHOICES_MIN = 2;
export const CHOICES_MAX = 10;
export const CHOICE_MAX_LENGTH = 80;

/** Texto curto: de 1 a 500 caracteres depois de tirar os espaços das pontas (limite a confirmar com o dono do produto). */
export const TEXT_ANSWER_MAX = 500;

/** Caracteres como a pessoa os conta (emoji e letra acentuada valem 1), não unidades internas do JavaScript. */
export function textAnswerLength(text: string): number {
  return Array.from(text.trim()).length;
}

/** Problema do texto curto em português, ou null quando vale. A mesma regra vale no app e no servidor. */
export function textAnswerProblem(text: string): string | null {
  const length = textAnswerLength(text);
  if (length === 0) return "Escreva a resposta.";
  if (length > TEXT_ANSWER_MAX) return `A resposta passou de ${TEXT_ANSWER_MAX} caracteres (tem ${length}). Encurte o texto.`;
  return null;
}

/** Contador mostrado ao Promotor, por exemplo "120 de 500". */
export function textCounterLabel(text: string): string {
  return `${textAnswerLength(text)} de ${TEXT_ANSWER_MAX}`;
}

export function isChecklistItemType(value: unknown): value is ChecklistItemType {
  return typeof value === "string" && (CHECKLIST_ITEM_TYPES as readonly string[]).includes(value);
}

export function isReleasedType(type: string, released: readonly ChecklistItemType[] = RELEASED_ITEM_TYPES): boolean {
  return (released as readonly string[]).includes(type);
}

/** Lista de tipos para um `IN (...)` do SQL. Só aceita nomes de tipo conhecidos, nunca texto vindo de fora. */
export function typesForSql(types: readonly ChecklistItemType[] = RELEASED_ITEM_TYPES): string {
  return types.map((type) => {
    if (!isChecklistItemType(type)) throw new Error(`Tipo de item desconhecido: ${String(type)}`);
    return `'${type}'`;
  }).join(",");
}

export function unreleasedTypeMessage(type: ChecklistItemType): string {
  return `Este tipo de item ainda não está disponível (${ITEM_TYPE_LABELS[type]}).`;
}

/** Tipos que o seletor do editor lista, com o rótulo em português. */
export function selectableItemTypes(released: readonly ChecklistItemType[] = RELEASED_ITEM_TYPES): Array<{ value: ChecklistItemType; label: string }> {
  return CHECKLIST_ITEM_TYPES.filter((type) => released.includes(type)).map((type) => ({ value: type, label: ITEM_TYPE_LABELS[type] }));
}

function choiceKey(choice: string): string {
  return choice.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Opções da múltipla escolha: 2 a 10, de 1 a 80 caracteres, sem repetição ignorando caixa e acento. */
export function validateChoices(raw: unknown): { choices: string[]; error?: undefined } | { choices?: undefined; error: string } {
  if (!Array.isArray(raw)) return { error: `Informe de ${CHOICES_MIN} a ${CHOICES_MAX} opções.` };
  if (raw.length < CHOICES_MIN || raw.length > CHOICES_MAX) return { error: `Informe de ${CHOICES_MIN} a ${CHOICES_MAX} opções.` };
  const choices: string[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const choice = typeof entry === "string" ? entry.trim() : "";
    if (!choice) return { error: "Nenhuma opção pode ficar vazia." };
    if (choice.length > CHOICE_MAX_LENGTH) return { error: `Cada opção tem até ${CHOICE_MAX_LENGTH} caracteres.` };
    const key = choiceKey(choice);
    if (seen.has(key)) return { error: `A opção "${choice}" está repetida.` };
    seen.add(key);
    choices.push(choice);
  }
  return { choices };
}

/** O que o tipo significa para o Promotor, para o Admin configurar sem testar no celular. Vazio para os tipos sem explicação própria. */
export function itemTypeHint(type: ChecklistItemType): string {
  if (type === "yes_no") return "O Promotor responde Sim ou Não, com dois botões grandes. A pergunta aparece na Visita, na ordem desta lista.";
  if (type === "multiple_choice") return `O Promotor escolhe exatamente uma opção da lista, na ordem em que você a escreve (de ${CHOICES_MIN} a ${CHOICES_MAX} opções, até ${CHOICE_MAX_LENGTH} caracteres cada). Depois de publicada, a lista não muda: para mudar uma opção, salve um rascunho novo e publique outra versão.`;
  if (type === "text") return `O Promotor digita uma resposta de até ${TEXT_ANSWER_MAX} caracteres, com contador. O texto nunca pontua na Nota. A pergunta aparece na Visita, na ordem desta lista.`;
  return "";
}
