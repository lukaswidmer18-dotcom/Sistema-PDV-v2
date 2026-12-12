/**
 * Validação do rascunho do Checklist enviado pelo Admin. Só o tipo "foto" está no escopo do editor;
 * texto, Sim/Não e múltipla escolha (ticket 09, item 3) continuam como evolução futura.
 */
export const CHECKLIST_MAX_ITEMS = 50;
export const CHECKLIST_MAX_PHOTOS_PER_ITEM = 30;
export const CHECKLIST_LABEL_MAX = 240;

export type DraftItemInput = { label: string; required: boolean; active: boolean; minPhotos: number; maxPhotos: number };

/** Mínimo padrão quando o cliente antigo não envia `minPhotos`: obrigatório pede 1 foto, opcional pode ficar sem. */
export function defaultMinPhotos(required: boolean): number {
  return required ? 1 : 0;
}

export function parseDraftItems(raw: unknown): { items: DraftItemInput[]; error?: undefined } | { items?: undefined; error: string } {
  if (!Array.isArray(raw) || raw.length > CHECKLIST_MAX_ITEMS) return { error: `Informe até ${CHECKLIST_MAX_ITEMS} itens de foto.` };
  const items: DraftItemInput[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") return { error: "Item inválido." };
    const item = entry as Record<string, unknown>;
    const label = typeof item.label === "string" ? item.label.trim() : "";
    const { required, active, maxPhotos } = item;
    if (!label || label.length > CHECKLIST_LABEL_MAX || typeof required !== "boolean" || typeof active !== "boolean"
      || typeof maxPhotos !== "number" || !Number.isInteger(maxPhotos) || maxPhotos < 1 || maxPhotos > CHECKLIST_MAX_PHOTOS_PER_ITEM) {
      return { error: `Informe rótulo, estado, obrigatoriedade e máximo de 1 a ${CHECKLIST_MAX_PHOTOS_PER_ITEM} fotos.` };
    }
    const minPhotos = item.minPhotos === undefined ? defaultMinPhotos(required) : item.minPhotos;
    if (typeof minPhotos !== "number" || !Number.isInteger(minPhotos) || minPhotos < 0 || minPhotos > maxPhotos) {
      return { error: `O mínimo de fotos deve ficar entre 0 e o máximo (${maxPhotos}) em "${label}".` };
    }
    if (required && minPhotos < 1) return { error: `"${label}" é obrigatório e precisa de pelo menos 1 foto.` };
    items.push({ label, required, active, minPhotos, maxPhotos });
  }
  return { items };
}
