/**
 * Aviso do iPhone (spec fila-offline, tarefa 04): o iPhone não tem envio em segundo plano, então a fila só esvazia com o app aberto.
 * O app diz isso uma vez. Sem armazenamento para lembrar que já disse, não diz: melhor calar do que repetir a cada abertura.
 */
import type { StorageLike } from "./promoter-drafts";

export const IOS_NOTICE_KEY = "primor:ios-send-notice:v1";
export const IOS_NOTICE_TEXT = "No iPhone o envio só acontece com o Primor aberto. Depois de registrar, deixe o app aberto até o aviso de envios pendentes sumir.";

/** iPhone, iPod e iPad; o iPadOS se apresenta como Mac, e só o toque o denuncia. */
function isIos(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

export function shouldShowIosNotice(input: { userAgent: string; maxTouchPoints: number; storage: StorageLike }): boolean {
  if (!isIos(input.userAgent, input.maxTouchPoints)) return false;
  try { return input.storage.getItem(IOS_NOTICE_KEY) === null; } catch { return false; }
}

export function markIosNoticeShown(storage: StorageLike): void {
  try { storage.setItem(IOS_NOTICE_KEY, new Date().toISOString()); } catch { /* sem onde lembrar: shouldShowIosNotice já não mostra */ }
}
