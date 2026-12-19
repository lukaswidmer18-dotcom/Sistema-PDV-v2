/**
 * Armazenamento persistente do navegador (spec fila-offline, tarefa 01): o app pede ao abrir, para o navegador não apagar a
 * fila quando faltar espaço, e mostra se o pedido foi negado. Instalar o app na tela inicial costuma ajudar o navegador a conceder.
 */
import { browserStorage, type StorageLike } from "./promoter-drafts";

export type PersistentStorageStatus = "granted" | "denied" | "unsupported";

type StorageManagerLike = { persisted?: () => Promise<boolean>; persist?: () => Promise<boolean> };

/** Confirma que o armazenamento já é persistente ou pede ao navegador. Nunca lança: erro conta como pedido negado. */
export async function ensurePersistentStorage(environment: Pick<Navigator, "storage"> = navigator): Promise<PersistentStorageStatus> {
  const manager = environment.storage as StorageManagerLike | undefined;
  if (!manager?.persist) return "unsupported";
  try {
    if (manager.persisted && (await manager.persisted())) return "granted";
  } catch { /* sem resposta sobre o estado atual: tenta pedir */ }
  try {
    return (await manager.persist()) ? "granted" : "denied";
  } catch {
    return "denied";
  }
}

export const PERSIST_ASKED_KEY = "primor:persist-asked:v1";
/** Quanto esperar para pedir de novo depois de um pedido negado; o navegador pode passar a conceder com o app instalado. */
const REASK_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Pedido feito ao abrir o app. Já persistente: só confirma. Pedido negado há menos de 7 dias: só consulta, porque alguns
 * navegadores (Firefox) mostram um aviso a cada pedido. O botão do Perfil sempre pede (`ensurePersistentStorage`).
 */
export async function ensurePersistentStorageOnOpen(environment: Pick<Navigator, "storage"> = navigator, storage: StorageLike = browserStorage(), nowMs: number = Date.now()): Promise<PersistentStorageStatus> {
  const manager = environment.storage as StorageManagerLike | undefined;
  if (!manager?.persist) return "unsupported";
  try {
    if (manager.persisted && (await manager.persisted())) return "granted";
  } catch { /* sem resposta sobre o estado atual: segue para decidir se pede */ }
  try {
    const askedAt = Number(storage.getItem(PERSIST_ASKED_KEY));
    if (askedAt > 0 && nowMs - askedAt >= 0 && nowMs - askedAt < REASK_AFTER_MS) return "denied";
  } catch { /* sem armazenamento local: pede */ }
  const status = await ensurePersistentStorage(environment);
  try { storage.setItem(PERSIST_ASKED_KEY, String(nowMs)); } catch { /* sem espaço: pede de novo na próxima abertura */ }
  return status;
}

export function describePersistentStorage(status: PersistentStorageStatus | null): string {
  if (status === null) return "Verificando armazenamento do navegador...";
  if (status === "granted") return "Armazenamento persistente ativado.";
  if (status === "unsupported") return "Este navegador não oferece armazenamento persistente. O que está a enviar fica guardado, mas pode ser apagado se faltar espaço.";
  return "O navegador negou o armazenamento persistente. O que está a enviar fica guardado, mas o navegador pode apagar se faltar espaço; instale o Primor na tela inicial e tente de novo.";
}
