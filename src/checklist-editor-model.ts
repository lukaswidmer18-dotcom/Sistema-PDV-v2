/**
 * Regras do editor de Checklist no cliente (sem React): modelo inicial, conversão do que o servidor devolve,
 * validação do item e o texto de estado (rascunho x versão em uso). O servidor repete toda a validação.
 */
export type EditorItem = { localId: string; label: string; required: boolean; active: boolean; minPhotos: number; maxPhotos: number };

export type ChecklistConfigResponse = {
  draft: { id: string; version_number: number } | null;
  current: { id: string; version_number: number; published_at?: string | null } | null;
  items: Array<{ id: string; label: string; required: number; active: number; min_photos: number | null; max_photos: number | null }>;
  unsupportedItems: number;
  photoStorage?: { usedBytes: number; photoCount: number; capBytes: number };
};

export const MAX_PHOTOS_LIMIT = 30;

/**
 * Modelo inicial de uma Empresa que nunca salvou o checklist. A foto da fachada não entra aqui: é um item fixo do sistema
 * (ticket 09), sempre obrigatório e sempre o primeiro passo da Visita.
 */
export const initialChecklist: ReadonlyArray<Omit<EditorItem, "localId">> = [
  { label: "EXPOSIÇÃO DOS PRODUTOS", minPhotos: 1, maxPhotos: 30, required: true, active: true },
  { label: "PESQUISA DE PREÇO", minPhotos: 1, maxPhotos: 20, required: true, active: true },
  { label: "PRODUTO & VALIDADE", minPhotos: 1, maxPhotos: 2, required: true, active: true },
];

/** Item opcional não tem mínimo; item obrigatório tem pelo menos uma foto; o mínimo nunca passa do máximo. */
export function normalizeItem(item: EditorItem): EditorItem {
  const maxPhotos = Number.isFinite(item.maxPhotos) ? item.maxPhotos : 1;
  const minPhotos = item.required ? Math.min(Math.max(Math.trunc(item.minPhotos) || 1, 1), Math.max(Math.trunc(maxPhotos), 1)) : 0;
  return { ...item, minPhotos, maxPhotos };
}

export function validateEditorItem(item: EditorItem): string | null {
  if (!item.label.trim() || item.label.trim().length > 240) return "Informe a descrição do item (até 240 caracteres).";
  if (!Number.isInteger(item.maxPhotos) || item.maxPhotos < 1 || item.maxPhotos > MAX_PHOTOS_LIMIT) return `Informe um máximo de 1 a ${MAX_PHOTOS_LIMIT} fotos.`;
  if (!Number.isInteger(item.minPhotos) || item.minPhotos < 0 || item.minPhotos > item.maxPhotos) return `O mínimo de fotos deve ficar entre 0 e o máximo (${item.maxPhotos}).`;
  if (item.required && item.minPhotos < 1) return "Item obrigatório precisa de pelo menos 1 foto.";
  return null;
}

export function itemsFromConfig(config: ChecklistConfigResponse, newId: () => string): EditorItem[] {
  return config.items.map((item) => normalizeItem({
    localId: item.id || newId(), label: item.label, required: Boolean(item.required), active: Boolean(item.active),
    minPhotos: item.min_photos ?? 1, maxPhotos: item.max_photos ?? 1,
  }));
}

export function templateItems(newId: () => string): EditorItem[] {
  return initialChecklist.map((item) => ({ ...item, localId: newId() }));
}

export function toDraftPayload(items: readonly EditorItem[]): { items: Array<Omit<EditorItem, "localId">> } {
  return { items: items.map(({ label, required, active, minPhotos, maxPhotos }) => ({ label, required, active, minPhotos, maxPhotos })) };
}

/** A foto da fachada é fixa; um item com esse nome só duplicaria a primeira etapa. */
export function looksLikeFacade(label: string): boolean {
  return /fachada/i.test(label);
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
