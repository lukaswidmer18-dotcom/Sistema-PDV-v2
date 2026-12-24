/**
 * Fora do caminho e ordem mais curta (spec agentes-planejador-de-rotas, ficha 04). Módulo puro: sem banco e sem rede.
 *
 * Só sugere: nada aqui grava. Aplicar uma ordem é a edição de Rota que já existe (`PUT /routes/:id/stops`).
 * Parada sem coordenada fica fora das contas e mantém a posição na ordem sugerida. Todo km é estimativa do provedor.
 */
import { isLocated, type AnalysisStop, type DistanceProvider, type LocatedStop, type MissingStop } from "./route-planner-analysis";

/** Desvio mínimo, em km, para uma parada contar como "fora do caminho". Constante do sistema a calibrar (spec, "Constantes"). */
export const OUT_OF_WAY_MIN_KM = 5;
/** Fatia mínima do km da Rota que o desvio precisa ter. Constante do sistema a calibrar. */
export const OUT_OF_WAY_SHARE = 0.3;
/** Acima disso o Planejador não sugere ordem (a busca é pensada para Rotas pequenas). */
export const MAX_SUGGEST_STOPS = 40;
/** Economia abaixo disso (0,1 km, a resolução da tela) não vale uma troca de ordem. */
export const MIN_SAVING_METERS = 100;

export type OutOfWayStop = { pdvId: string; name: string; detourMeters: number; shareOfRoute: number };

type Dist = (a: LocatedStop, b: LocatedStop) => number;

function distanceOf(provider: DistanceProvider): Dist {
  return (a, b) => provider.distanceMeters([a.latitude, a.longitude], [b.latitude, b.longitude]);
}

function pathMeters(path: readonly LocatedStop[], dist: Dist): number {
  let total = 0;
  for (let index = 1; index < path.length; index += 1) total += dist(path[index - 1], path[index]);
  return total;
}

/**
 * Paradas "fora do caminho": desvio = d(anterior, parada) + d(parada, próxima) − d(anterior, próxima).
 * Marca desvio ≥ `OUT_OF_WAY_MIN_KM` e ≥ `OUT_OF_WAY_SHARE` do km da Rota. A primeira e a última medem pela perna única.
 * Do maior desvio para o menor. Com menos de três paradas com coordenada não há o que marcar.
 */
export function outOfWayStops(stops: readonly AnalysisStop[], provider: DistanceProvider): OutOfWayStop[] {
  const located = stops.filter(isLocated);
  if (located.length < 3) return [];
  const dist = distanceOf(provider);
  const total = pathMeters(located, dist);
  if (total <= 0) return [];
  const last = located.length - 1;
  const found: OutOfWayStop[] = [];
  located.forEach((stop, index) => {
    const detour = index === 0 ? dist(stop, located[1])
      : index === last ? dist(located[last - 1], stop)
        : dist(located[index - 1], stop) + dist(stop, located[index + 1]) - dist(located[index - 1], located[index + 1]);
    const detourMeters = Math.max(0, detour);
    if (detourMeters >= OUT_OF_WAY_MIN_KM * 1000 && detourMeters >= OUT_OF_WAY_SHARE * total) {
      found.push({ pdvId: stop.pdvId, name: stop.name, detourMeters, shareOfRoute: detourMeters / total });
    }
  });
  return found.sort((a, b) => b.detourMeters - a.detourMeters);
}

export type OrderSuggestion = {
  suggested: boolean;
  /** Por que não há sugestão (ou `null` quando há). */
  reason: string | null;
  /** Ids dos PDVs na ordem atual e na sugerida (todas as paradas, inclusive as sem coordenada). */
  currentOrder: string[];
  suggestedOrder: string[];
  /** Km estimado das paradas com coordenada, na ordem atual e na sugerida; `null` quando não dá para medir. */
  currentMeters: number | null;
  suggestedMeters: number | null;
  savedMeters: number;
  missing: MissingStop[];
  partial: boolean;
  source: string;
};

/** Vizinho mais próximo a partir da primeira parada; empate vai para a de menor posição na ordem atual. */
function nearestNeighbour(located: readonly LocatedStop[], dist: Dist): LocatedStop[] {
  const remaining = located.slice(1);
  const path = [located[0]];
  while (remaining.length > 0) {
    const from = path[path.length - 1];
    let best = 0;
    let bestDistance = dist(from, remaining[0]);
    for (let index = 1; index < remaining.length; index += 1) {
      const candidate = dist(from, remaining[index]);
      if (candidate < bestDistance) { best = index; bestDistance = candidate; }
    }
    path.push(remaining.splice(best, 1)[0]);
  }
  return path;
}

/** 2-opt para caminho aberto com a primeira parada fixa: inverte trechos enquanto isso encurtar. */
function twoOpt(start: readonly LocatedStop[], dist: Dist): LocatedStop[] {
  let path = [...start];
  const last = path.length - 1;
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < last; i += 1) {
      for (let j = i + 1; j <= last; j += 1) {
        const before = dist(path[i - 1], path[i]) + (j < last ? dist(path[j], path[j + 1]) : 0);
        const after = dist(path[i - 1], path[j]) + (j < last ? dist(path[i], path[j + 1]) : 0);
        if (after < before - 1e-9) {
          path = [...path.slice(0, i), ...path.slice(i, j + 1).reverse(), ...path.slice(j + 1)];
          improved = true;
        }
      }
    }
  }
  return path;
}

/**
 * Ordem de paradas mais curta (só sugestão): vizinho mais próximo a partir da primeira parada atual, melhorado por 2-opt.
 * No máximo `MAX_SUGGEST_STOPS` paradas. A sugerida nunca é pior que a atual: sem economia de pelo menos `MIN_SAVING_METERS`
 * devolve a ordem atual. Parada sem coordenada mantém a posição que tem hoje.
 */
export function shorterOrder(stops: readonly AnalysisStop[], provider: DistanceProvider): OrderSuggestion {
  const located = stops.filter(isLocated);
  const missing = stops.filter((stop) => !isLocated(stop)).map(({ pdvId, name }) => ({ pdvId, name }));
  const currentOrder = stops.map((stop) => stop.pdvId);
  const dist = distanceOf(provider);
  const currentMeters = located.length >= 2 ? pathMeters(located, dist) : null;
  const none = (reason: string): OrderSuggestion => ({
    suggested: false, reason, currentOrder, suggestedOrder: [...currentOrder], currentMeters, suggestedMeters: currentMeters,
    savedMeters: 0, missing, partial: missing.length > 0, source: provider.source,
  });

  if (stops.length > MAX_SUGGEST_STOPS) return none(`A Rota tem mais de ${MAX_SUGGEST_STOPS} paradas: o Planejador só sugere ordem até ${MAX_SUGGEST_STOPS}`);
  if (located.length < 3) return none("Menos de três paradas com coordenada: não há o que reordenar");

  const best = twoOpt(nearestNeighbour(located, dist), dist);
  const bestMeters = pathMeters(best, dist);
  const saved = (currentMeters ?? 0) - bestMeters;
  if (saved < MIN_SAVING_METERS) return none("A ordem atual já é a mais curta que o Planejador encontrou");

  // As paradas sem coordenada ficam onde estão; as outras posições recebem a nova ordem, em sequência.
  const queue = best.map((stop) => stop.pdvId);
  const suggestedOrder = stops.map((stop) => (isLocated(stop) ? queue.shift()! : stop.pdvId));
  return {
    suggested: true, reason: null, currentOrder, suggestedOrder, currentMeters, suggestedMeters: bestMeters,
    savedMeters: saved, missing, partial: missing.length > 0, source: provider.source,
  };
}
