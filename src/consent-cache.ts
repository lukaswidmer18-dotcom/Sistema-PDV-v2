/**
 * Cópia local do estado do Termo de ciência do Promotor (ticket 06 da fila offline, parte 4). Abrir o app sem rede e iniciar a Jornada
 * depende de saber que o termo vigente já foi aceito; essa resposta só existe no servidor, então o app guarda a última que ele deu.
 * Quem decide de verdade continua sendo o servidor: se a versão mudou no meio do caminho, ele recusa o início quando ele chegar.
 */
import type { ConsentState } from "./consent-term-domain";
import type { StorageLike } from "./promoter-drafts";

const keyFor = (userId: string): string => `primor:consent-state:v1:${userId}`;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function readTerm(value: unknown): { id: string; versionNumber: number; title: string; body: string; publishedAt: string } | null {
  if (!isObject(value)) return null;
  const { id, versionNumber, title, body, publishedAt } = value;
  if (typeof id !== "string" || typeof versionNumber !== "number" || !Number.isInteger(versionNumber) || versionNumber < 1) return null;
  if (typeof title !== "string" || typeof body !== "string" || typeof publishedAt !== "string") return null;
  return { id, versionNumber, title, body, publishedAt };
}

/** Lê a cópia; devolve `null` se não houver ou se estiver ilegível (o app então pergunta ao servidor, como antes). */
export function readCachedConsent(storage: StorageLike, userId: string): ConsentState | null {
  try {
    const raw = storage.getItem(keyFor(userId));
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (!isObject(value)) return null;
    if (value.status === "missing") return { status: "missing" };
    const term = readTerm(value.term);
    if (!term) return null;
    if (value.status === "pending") return { status: "pending", term };
    if (value.status === "accepted" && typeof value.acceptedAt === "string") return { status: "accepted", term, acceptedAt: value.acceptedAt };
    return null;
  } catch {
    return null;
  }
}

/** Guarda a última resposta do servidor. Nunca falha: sem espaço, o app só perde a abertura da Jornada sem rede. */
export function saveCachedConsent(storage: StorageLike, userId: string, state: ConsentState): void {
  try { storage.setItem(keyFor(userId), JSON.stringify(state)); } catch { /* sem espaço: o servidor continua sendo consultado quando houver rede */ }
}
