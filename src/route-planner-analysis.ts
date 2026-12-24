/**
 * Análise de uma Rota pelo Planejador (spec agentes-planejador-de-rotas, ficha 02). Módulo puro: sem banco e sem rede.
 *
 * A distância vem da interface `DistanceProvider`. A primeira (e por ora única) implementação é a estimativa própria:
 * linha reta (`haversineMeters`) vezes `ROUTE_CIRCUITY_FACTOR`. Todo número daqui é estimativa e leva o `source` do provedor.
 * Sem horas, sem salário, sem custo por Visita (ADR 0007).
 */
import { haversineMeters, type LatLng } from "./gps-points";
import type { RouteCostSettings } from "./route-cost-settings";
import { validateCoordinates } from "./visit-domain";

/** Fator que transforma linha reta em distância de estrada. Constante a calibrar com dado real (spec, "Constantes"). */
export const ROUTE_CIRCUITY_FACTOR = 1.3;

export interface DistanceProvider {
  /** Rótulo mostrado ao lado de todo km e custo. */
  readonly source: string;
  distanceMeters(from: LatLng, to: LatLng): number;
}

export class StraightLineProvider implements DistanceProvider {
  readonly source = "estimativa";
  distanceMeters(from: LatLng, to: LatLng): number {
    return haversineMeters(from, to) * ROUTE_CIRCUITY_FACTOR;
  }
}

export type AnalysisStop = { pdvId: string; name: string; latitude: number | null; longitude: number | null };
export type RouteLeg = { fromPdvId: string; toPdvId: string; fromName: string; toName: string; meters: number };
export type MissingStop = { pdvId: string; name: string };

export type RouteKmEstimate = {
  /** Soma exata das pernas, sem arredondar; `null` quando não dá para calcular (veja `reason`). */
  totalMeters: number | null;
  legs: RouteLeg[];
  missing: MissingStop[];
  /** `true` quando alguma parada ficou de fora por falta de coordenada. */
  partial: boolean;
  reason: string | null;
  source: string;
};

export type LocatedStop = AnalysisStop & { latitude: number; longitude: number };

export function isLocated(stop: AnalysisStop): stop is LocatedStop {
  const { latitude, longitude } = stop;
  return typeof latitude === "number" && typeof longitude === "number" && validateCoordinates({ latitude, longitude }).length === 0;
}

/** Km perna a perna na ordem recebida. Parada sem coordenada sai do cálculo; as vizinhas com coordenada se ligam. */
export function estimateRouteKm(stops: readonly AnalysisStop[], provider: DistanceProvider): RouteKmEstimate {
  const located = stops.filter(isLocated);
  const missing = stops.filter((stop) => !isLocated(stop)).map(({ pdvId, name }) => ({ pdvId, name }));
  const partial = missing.length > 0;
  const base = { legs: [] as RouteLeg[], missing, partial, source: provider.source };

  if (stops.length === 0) return { ...base, totalMeters: null, reason: "A Rota não tem paradas" };
  if (located.length === 0) return { ...base, totalMeters: null, reason: "Nenhuma parada da Rota tem coordenada" };
  if (located.length === 1 && partial) return { ...base, totalMeters: null, reason: "Menos de duas paradas com coordenada" };

  const legs = located.slice(1).map((to, index): RouteLeg => {
    const from = located[index];
    return {
      fromPdvId: from.pdvId, toPdvId: to.pdvId, fromName: from.name, toName: to.name,
      meters: provider.distanceMeters([from.latitude, from.longitude], [to.latitude, to.longitude]),
    };
  });
  const totalMeters = legs.reduce((sum, leg) => sum + leg.meters, 0);
  return { ...base, legs, totalMeters, reason: null };
}

export type FuelEstimate = { millilitres: number; costCents: number };

/** Combustível em inteiros. O custo sai da distância exata e arredonda uma vez, no fim: nunca dos litros já arredondados. */
export function fuelCost(totalMeters: number, settings: RouteCostSettings): FuelEstimate {
  const { fuelPriceCents, kmPerLiterTenths } = settings;
  // km / (tenths/10) litros = meters / (100 × tenths) litros.
  const millilitres = Math.round((totalMeters * 10) / kmPerLiterTenths);
  const costCents = Math.round((totalMeters * fuelPriceCents) / (100 * kmPerLiterTenths));
  return { millilitres, costCents };
}
