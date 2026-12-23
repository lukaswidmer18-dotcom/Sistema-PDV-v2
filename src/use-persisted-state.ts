import { useCallback, useRef, useState } from "react";
import { filterKey, readPersistedFilter, writePersistedFilter, type FilterScope } from "./persisted-filters";
import { browserStorage } from "./promoter-drafts";

/**
 * `useState` que lembra o valor no navegador (por usuário e tela) e o devolve na próxima abertura, dentro da validade.
 * Só grava quando a pessoa muda o valor: abrir a tela não renova a validade. `validate` recebe o que veio do armazenamento
 * e devolve o valor ou null (descartado, volta ao `initial`).
 */
export function usePersistedState<T>(
  userId: string,
  scope: FilterScope,
  initial: T,
  validate: (raw: unknown) => T | null,
): [T, (next: T | ((current: T) => T)) => void] {
  const key = filterKey(userId, scope);
  const [value, setValue] = useState<T>(() => readPersistedFilter(browserStorage(), key, Date.now(), validate) ?? initial);
  const latest = useRef(value);
  const update = useCallback(
    (next: T | ((current: T) => T)) => {
      const resolved = typeof next === "function" ? (next as (current: T) => T)(latest.current) : next;
      latest.current = resolved;
      writePersistedFilter(browserStorage(), key, resolved, Date.now());
      setValue(resolved);
    },
    [key],
  );
  return [value, update];
}
