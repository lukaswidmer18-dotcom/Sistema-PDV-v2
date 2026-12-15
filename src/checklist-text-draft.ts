/**
 * Rascunho local da resposta de texto curto (ticket 03 de checklist-tipos-de-item).
 * O que o Promotor digitou fica no aparelho até a resposta ser enviada ou guardada na caixa de saída; se a tela fechar
 * antes, o texto volta ao reabrir a Visita. Nada aqui vai ao servidor.
 */

/** O pedaço de `Storage` que usamos; assim a lógica roda nos testes sem navegador. */
export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const PREFIX = "primor:checklist-text:v1:";

export function textDraftKey(visitId: string, itemId: string): string {
  return `${PREFIX}${visitId}:${itemId}`;
}

export function loadTextDraft(storage: DraftStorage | null, visitId: string, itemId: string): string | null {
  if (!storage) return null;
  try {
    const value = storage.getItem(textDraftKey(visitId, itemId));
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

/** Guarda o texto digitado; texto vazio apaga o rascunho. Falha de armazenamento nunca atrapalha a digitação. */
export function saveTextDraft(storage: DraftStorage | null, visitId: string, itemId: string, text: string): void {
  if (!storage) return;
  try {
    if (text === "") storage.removeItem(textDraftKey(visitId, itemId));
    else storage.setItem(textDraftKey(visitId, itemId), text);
  } catch {
    // Sem espaço ou armazenamento bloqueado: o texto continua na tela, só não sobrevive ao fechar.
  }
}

export function clearTextDraft(storage: DraftStorage | null, visitId: string, itemId: string): void {
  if (!storage) return;
  try {
    storage.removeItem(textDraftKey(visitId, itemId));
  } catch {
    // Nada a fazer: um rascunho que sobra só reaparece na tela.
  }
}

export function browserDraftStorage(): DraftStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
