import type { StorageLike } from "./promoter-drafts";

/**
 * Filtros e página das telas do painel, guardados no navegador por usuário para sobreviverem à troca de menu, ao F5, a uma
 * nova aba e a reabrir o navegador. Cada entrada leva a hora em que foi gravada e vale 12 h; entrada vencida, corrompida,
 * de formato antigo ou que não passa na validação da tela é descartada. O logout apaga os filtros do usuário.
 * Só guarda o que a pessoa escolheu em filtro (datas, ids, situação, texto de busca), nunca dado de Visita.
 */

export const FILTER_TTL_MS = 12 * 60 * 60 * 1000;

/** Toda tela que persiste filtro entra aqui: o logout apaga cada uma. */
export const FILTER_SCOPES = ["visitas-admin", "rotas-admin"] as const;
export type FilterScope = (typeof FILTER_SCOPES)[number];

export const filterKey = (userId: string, scope: FilterScope): string => `primor:filters:v1:${userId}:${scope}`;

type Envelope = { savedAt: number; value: unknown };

function isEnvelope(raw: unknown): raw is Envelope {
  return typeof raw === "object" && raw !== null && typeof (raw as Envelope).savedAt === "number" && Number.isFinite((raw as Envelope).savedAt) && "value" in raw;
}

function forget(storage: StorageLike, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    /* armazenamento negado: a entrada some sozinha ao vencer */
  }
}

/** O valor guardado, ou null quando não há, venceu, está corrompido ou não passa em `validate` (a entrada ruim é apagada). */
export function readPersistedFilter<T>(storage: StorageLike, key: string, now: number, validate: (raw: unknown) => T | null): T | null {
  try {
    const text = storage.getItem(key);
    if (!text) return null;
    const parsed: unknown = JSON.parse(text);
    if (isEnvelope(parsed) && parsed.savedAt <= now && now - parsed.savedAt < FILTER_TTL_MS) {
      const value = validate(parsed.value);
      if (value !== null) return value;
    }
  } catch {
    /* JSON corrompido ou armazenamento negado: trata como sem filtro guardado */
  }
  forget(storage, key);
  return null;
}

export function writePersistedFilter(storage: StorageLike, key: string, value: unknown, now: number): void {
  try {
    storage.setItem(key, JSON.stringify({ savedAt: now, value } satisfies Envelope));
  } catch {
    /* cota cheia ou navegação privada: o filtro vale só enquanto a tela está aberta */
  }
}

export function clearPersistedFilters(storage: StorageLike, userId: string): void {
  for (const scope of FILTER_SCOPES) forget(storage, filterKey(userId, scope));
}
