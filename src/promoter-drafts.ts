/**
 * Rede de segurança de envio do Promotor (ticket 08, versão mínima): guarda neste aparelho o que foi digitado
 * e o que não chegou ao servidor, por Visita, para uma recarga ou uma sessão vencida não descartarem os dados.
 * Não é a fila offline completa do ticket 08 (ver docs/runbooks/promotor-offline.md).
 */
export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type PendingKind = "form-record" | "checklist-answer" | "finish" | "incomplete";
export type PendingItem = {
  id: string;
  kind: PendingKind;
  visitId: string;
  createdAt: string;
  /** Texto curto para a lista de envios, ex.: "Validade · Leite 1 L". */
  label: string;
  payload: Record<string, unknown>;
  attempts: number;
  /** Último motivo de falha em português. */
  error?: string;
  /** O servidor recusou de forma definitiva: não adianta reenviar sozinho, a pessoa decide descartar. */
  rejected?: boolean;
};

export type FormDraft = {
  productId: string;
  expirationDate: string;
  quantity: string;
  observation: string;
  observedPrice: string;
  competitorName: string;
  competitorPrice: string;
  extraValues: Record<string, string>;
  /** Identificador do envio; o servidor o usa para não duplicar o registro se o mesmo envio chegar duas vezes. */
  clientId: string;
};
export type FinishDraft = { boxes: string; noProducts: boolean; /** "Todos disponíveis" da etapa de Ruptura. */ allAvailable: boolean; incompleteReason: string };
type DraftsDocument = { version: 1; forms: Record<string, FormDraft>; finish: Record<string, FinishDraft> };

const PENDING_KINDS: readonly PendingKind[] = ["form-record", "checklist-answer", "finish", "incomplete"];
export const outboxKey = (userId: string) => `primor:outbox:v1:${userId}`;
export const draftsKey = (userId: string) => `primor:drafts:v1:${userId}`;

export function createMemoryStorage(): StorageLike {
  const values = new Map<string, string>();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); }, removeItem: (key) => { values.delete(key); } };
}

let fallbackStorage: StorageLike | undefined;
/** localStorage quando existe e funciona; memória (some ao recarregar) em navegação privada ou com cota cheia. */
export function browserStorage(): StorageLike {
  try {
    const storage = globalThis.localStorage;
    const probe = "primor:probe";
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return storage;
  } catch {
    fallbackStorage ??= createMemoryStorage();
    return fallbackStorage;
  }
}

function readJson(storage: StorageLike, key: string): unknown {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function writeJson(storage: StorageLike, key: string, value: unknown): boolean {
  try { storage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const asString = (value: unknown) => typeof value === "string" ? value : "";

function sanitizePending(value: unknown): PendingItem | null {
  if (!isRecord(value)) return null;
  const { id, kind, visitId, createdAt, label, payload, attempts, error, rejected } = value;
  if (typeof id !== "string" || !id || typeof visitId !== "string" || !visitId) return null;
  if (typeof kind !== "string" || !PENDING_KINDS.includes(kind as PendingKind) || !isRecord(payload)) return null;
  return {
    id, kind: kind as PendingKind, visitId, payload,
    createdAt: asString(createdAt) || new Date(0).toISOString(),
    label: asString(label) || "Envio guardado",
    attempts: typeof attempts === "number" && Number.isFinite(attempts) ? attempts : 0,
    ...(typeof error === "string" && error ? { error } : {}),
    ...(rejected === true ? { rejected: true } : {}),
  };
}

export function readOutbox(storage: StorageLike, userId: string): PendingItem[] {
  const document = readJson(storage, outboxKey(userId));
  if (!isRecord(document) || !Array.isArray(document.items)) return [];
  return document.items.map(sanitizePending).filter((item): item is PendingItem => item !== null);
}
export const writeOutbox = (storage: StorageLike, userId: string, items: readonly PendingItem[]): boolean => {
  if (items.length === 0) { try { storage.removeItem(outboxKey(userId)); return true; } catch { return false; } }
  return writeJson(storage, outboxKey(userId), { version: 1, items });
};

/** Encerrar e "não consegui concluir" são exclusivos por Visita: só um deles fica guardado. */
/** Uma resposta guardada por item e Visita: responder de novo antes de enviar troca a guardada. */
export const checklistAnswerPendingId = (visitId: string, itemId: string) => `checklist-answer:${visitId}:${itemId}`;

export const closingPendingId = (kind: "finish" | "incomplete", visitId: string) => `${kind}:${visitId}`;

export function upsertPending(items: readonly PendingItem[], item: PendingItem): PendingItem[] {
  const closing = item.kind === "finish" || item.kind === "incomplete";
  const kept = items.filter((existing) => existing.id !== item.id && !(closing && existing.visitId === item.visitId && (existing.kind === "finish" || existing.kind === "incomplete")));
  return [...kept, item];
}
export const removePending = (items: readonly PendingItem[], id: string): PendingItem[] => items.filter((item) => item.id !== id);
export const pendingForVisit = (items: readonly PendingItem[], visitId: string): PendingItem[] => items.filter((item) => item.visitId === visitId);
export const closingPendingForVisit = (items: readonly PendingItem[], visitId: string): PendingItem | undefined => items.find((item) => item.visitId === visitId && (item.kind === "finish" || item.kind === "incomplete"));

export function recordAttempt(items: readonly PendingItem[], id: string, result: { error: string; rejected?: boolean }): PendingItem[] {
  return items.map((item) => item.id === id ? { ...item, attempts: item.attempts + 1, error: result.error, ...(result.rejected ? { rejected: true } : {}) } : item);
}

/** Registros e respostas primeiro (do mais antigo ao mais novo) e o encerramento por último, senão o servidor recusa registros de Visita já encerrada. */
export function orderForSending(items: readonly PendingItem[]): PendingItem[] {
  const sendable = items.filter((item) => !item.rejected);
  const byAge = (a: PendingItem, b: PendingItem) => a.createdAt.localeCompare(b.createdAt);
  const isRecord = (item: PendingItem) => item.kind === "form-record" || item.kind === "checklist-answer";
  return [...sendable.filter(isRecord).sort(byAge), ...sendable.filter((item) => !isRecord(item)).sort(byAge)];
}

function readDrafts(storage: StorageLike, userId: string): DraftsDocument {
  const value = readJson(storage, draftsKey(userId));
  const forms: Record<string, FormDraft> = {};
  const finish: Record<string, FinishDraft> = {};
  if (isRecord(value) && isRecord(value.forms)) {
    for (const [key, raw] of Object.entries(value.forms)) {
      if (!isRecord(raw) || typeof raw.clientId !== "string") continue;
      const extraValues: Record<string, string> = {};
      if (isRecord(raw.extraValues)) for (const [name, extra] of Object.entries(raw.extraValues)) if (typeof extra === "string") extraValues[name] = extra;
      forms[key] = {
        productId: asString(raw.productId), expirationDate: asString(raw.expirationDate), quantity: asString(raw.quantity), observation: asString(raw.observation),
        observedPrice: asString(raw.observedPrice), competitorName: asString(raw.competitorName), competitorPrice: asString(raw.competitorPrice), extraValues, clientId: raw.clientId,
      };
    }
  }
  if (isRecord(value) && isRecord(value.finish)) {
    for (const [key, raw] of Object.entries(value.finish)) if (isRecord(raw)) finish[key] = { boxes: asString(raw.boxes), noProducts: raw.noProducts === true, allAvailable: raw.allAvailable === true, incompleteReason: asString(raw.incompleteReason) };
  }
  return { version: 1, forms, finish };
}
function writeDrafts(storage: StorageLike, userId: string, document: DraftsDocument): boolean {
  if (Object.keys(document.forms).length === 0 && Object.keys(document.finish).length === 0) { try { storage.removeItem(draftsKey(userId)); return true; } catch { return false; } }
  return writeJson(storage, draftsKey(userId), document);
}

const formKey = (visitId: string, kind: string) => `${visitId}:${kind}`;
export const emptyFormDraft = (clientId: string): FormDraft => ({
  productId: "", expirationDate: "", quantity: "", observation: "", observedPrice: "", competitorName: "", competitorPrice: "", extraValues: {}, clientId,
});
/** Rascunho sem nada digitado não precisa ser guardado (o clientId sozinho não conta). */
export const isFormDraftEmpty = (draft: FormDraft): boolean => !draft.productId && !draft.expirationDate && !draft.quantity && !draft.observation
  && !draft.observedPrice && !draft.competitorName && !draft.competitorPrice && Object.values(draft.extraValues).every((value) => value === "");

export const readFormDraft = (storage: StorageLike, userId: string, visitId: string, kind: string): FormDraft | null => readDrafts(storage, userId).forms[formKey(visitId, kind)] ?? null;
export function saveFormDraft(storage: StorageLike, userId: string, visitId: string, kind: string, draft: FormDraft): boolean {
  const document = readDrafts(storage, userId);
  const key = formKey(visitId, kind);
  const { [key]: _removed, ...forms } = document.forms;
  return writeDrafts(storage, userId, { ...document, forms: isFormDraftEmpty(draft) ? forms : { ...forms, [key]: draft } });
}
export function clearFormDraft(storage: StorageLike, userId: string, visitId: string, kind: string): boolean {
  const document = readDrafts(storage, userId);
  const { [formKey(visitId, kind)]: _removed, ...forms } = document.forms;
  return writeDrafts(storage, userId, { ...document, forms });
}

export const readFinishDraft = (storage: StorageLike, userId: string, visitId: string): FinishDraft | null => readDrafts(storage, userId).finish[visitId] ?? null;
export function saveFinishDraft(storage: StorageLike, userId: string, visitId: string, patch: Partial<FinishDraft>): boolean {
  const document = readDrafts(storage, userId);
  const base: FinishDraft = document.finish[visitId] ?? { boxes: "", noProducts: false, allAvailable: false, incompleteReason: "" };
  const next: FinishDraft = { ...base, ...patch };
  const untouched = (next.boxes === "" || next.boxes === "0") && !next.noProducts && !next.allAvailable && !next.incompleteReason;
  const { [visitId]: _removed, ...finish } = document.finish;
  return writeDrafts(storage, userId, { ...document, finish: untouched ? finish : { ...finish, [visitId]: next } });
}
export function clearFinishDraft(storage: StorageLike, userId: string, visitId: string): boolean {
  const document = readDrafts(storage, userId);
  const { [visitId]: _removed, ...finish } = document.finish;
  return writeDrafts(storage, userId, { ...document, finish });
}

/** Apaga rascunhos de Visitas que já não estão em andamento (o que não foi enviado fica na caixa de saída, não aqui). */
export function pruneDrafts(storage: StorageLike, userId: string, keepVisitIds: readonly string[]): boolean {
  const document = readDrafts(storage, userId);
  const keep = new Set(keepVisitIds);
  const forms = Object.fromEntries(Object.entries(document.forms).filter(([key]) => keep.has(key.split(":")[0])));
  const finish = Object.fromEntries(Object.entries(document.finish).filter(([visitId]) => keep.has(visitId)));
  return writeDrafts(storage, userId, { ...document, forms, finish });
}
