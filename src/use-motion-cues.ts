/**
 * Sinais para os carimbos de confirmação e a sacudida de erro (ver "Movimento" em design/DESIGN.md): dizem à tela que algo
 * acabou de acontecer, para o CSS tocar a animação uma vez. O que já estava pronto quando a tela abriu nunca anima.
 * A lógica fica em funções puras (testadas); os ganchos só guardam o estado.
 */
import { useState } from "react";

/** Ids de `ids` que ainda não estão em `known`, na ordem da lista e sem repetir. Não altera `known`. */
export function newArrivals(known: ReadonlySet<string>, ids: readonly string[]): string[] {
  const fresh: string[] = [];
  for (const id of ids) {
    if (!known.has(id) && !fresh.includes(id)) fresh.push(id);
  }
  return fresh;
}

/** `known`: tudo o que já foi visto. `arrived`: o que chegou depois da primeira exibição e ainda está na lista. */
export type ArrivalState = { known: ReadonlySet<string>; arrived: ReadonlySet<string> };

/**
 * Próximo estado depois de a lista mudar, ou null se nada mudou para este controle. Quem saiu da lista deixa de estar em
 * `arrived`, mas continua em `known`: se voltar, já foi visto e não carimba de novo.
 */
export function nextArrivalState(state: ArrivalState, ids: readonly string[]): ArrivalState | null {
  const fresh = newArrivals(state.known, ids);
  const stillArrived = [...state.arrived].filter((id) => ids.includes(id));
  if (fresh.length === 0 && stillArrived.length === state.arrived.size) return null;
  return { known: new Set([...state.known, ...fresh]), arrived: new Set([...stillArrived, ...fresh]) };
}

/**
 * Ids que chegaram à lista depois da primeira exibição. Os que já estavam na primeira exibição não entram. Quem chegou
 * continua marcado enquanto estiver na lista (a animação só toca quando o elemento nasce).
 */
export function useArrivals(ids: readonly string[]): ReadonlySet<string> {
  const [state, setState] = useState<ArrivalState>(() => ({ known: new Set(ids), arrived: new Set() }));
  const next = nextArrivalState(state, ids);
  if (next) setState(next);
  return (next ?? state).arrived;
}

/** `previous`: o último valor visto. `fired`: já passou de falso para verdadeiro nesta exibição. */
export type EdgeState = { previous: boolean; fired: boolean };

/**
 * Próximo estado quando `value` muda, ou null se não mudou. `fired` liga na primeira passagem de falso para verdadeiro e
 * não desliga mais nesta exibição: uma queda passageira (resposta guardada que o servidor ainda não devolveu) não repete o carimbo.
 */
export function nextEdgeState(state: EdgeState, value: boolean): EdgeState | null {
  if (value === state.previous) return null;
  return { previous: value, fired: state.fired || value };
}

/** Verdadeiro depois que `value` passou de falso para verdadeiro. Se já abriu verdadeiro, nunca dispara. */
export function useRisingEdge(value: boolean): boolean {
  const [state, setState] = useState<EdgeState>({ previous: value, fired: false });
  const next = nextEdgeState(state, value);
  if (next) setState(next);
  return (next ?? state).fired;
}

/**
 * Fase da sacudida depois de `count` falhas: ausente antes da primeira (nada sacode ao abrir) e depois alterna "1" e "0".
 * O CSS usa um keyframe diferente para cada fase, então o nome da animação muda a cada falha e ela recomeça mesmo quando
 * o erro é igual ao anterior ou aparece no mesmo instante em que o campo é relido.
 */
export function shakePhase(count: number): "0" | "1" | undefined {
  if (count <= 0) return undefined;
  return count % 2 === 0 ? "0" : "1";
}

/** `shake()` a cada falha de envio; `props` vão no campo (`data-shake`) junto com a classe `field-shake`. */
export function useShake(): { shake: () => void; props: { className: string; "data-shake": "0" | "1" | undefined } } {
  const [count, setCount] = useState(0);
  return { shake: () => setCount((current) => current + 1), props: { className: "field-shake", "data-shake": shakePhase(count) } };
}
