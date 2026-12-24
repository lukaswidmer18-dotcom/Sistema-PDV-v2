/**
 * Custo estimado de uma Rota pelo Planejador, por Promotor (ticket 32, decisão 15; spec agentes-planejador-de-rotas, ficha 08). Módulo puro.
 *
 * Quem gasta combustível (carro, moto) usa os valores dele; sem transporte cadastrado usa o padrão da Empresa (ficha 01), se houver;
 * transporte público paga uma passagem por trecho entre paradas consecutivas, com ou sem coordenada (ônibus não depende dela); a pé não tem custo.
 * "Não se aplica" (ficha 09) também não tem custo, e não cai no padrão da Empresa: foi uma escolha do Admin, não falta de cadastro.
 * A pé, "não se aplica" e sem cadastro nunca viram "zero": viram aviso.
 * Os totais só somam: não guardam nem devolvem nada por Promotor, para não virar ranking de deslocamento (ADR 0007).
 */
import type { RouteCostSettings } from "./route-cost-settings";
import { fuelSettingsOf, type PromoterTransport, type TransportMode } from "./promoter-transport";
import { fuelCost, type FuelEstimate } from "./route-planner-analysis";

export const ON_FOOT_NOTICE = "a pé: sem custo de deslocamento";
export const NOT_APPLICABLE_NOTICE = "transporte não se aplica a este Promotor: sem custo de deslocamento";
export const NOT_REGISTERED_NOTICE = "transporte do Promotor não cadastrado: custo não calculado. Cadastre o transporte dele ou o padrão da Empresa";

export type CostBasis = "promotor" | "empresa";
export type RouteCost =
  | { kind: "fuel"; basis: CostBasis; mode: TransportMode | null; settings: RouteCostSettings; meters: number; fuel: FuelEstimate }
  | { kind: "fare"; fareCents: number; legs: number; costCents: number }
  | { kind: "none"; reason: "a_pe" | "nao_se_aplica" | "nao_cadastrado"; notice: string };

/** Uma passagem por trecho entre paradas (3 PDVs são 2 passagens). */
export const fareCost = (legs: number, fareCents: number): number => legs * fareCents;

export type RouteCostInput = {
  /** Distância exata da Rota; `null` quando não dá para calcular. */
  totalMeters: number | null;
  /** Paradas da Rota, com ou sem coordenada: a passagem conta os trechos entre elas. */
  stopCount: number;
  transport: PromoterTransport | null;
  companyDefault: RouteCostSettings | null;
};

/**
 * Custo de uma Rota. A passagem só depende das paradas, e "não se aplica" não depende de nada. Combustível e "a pé" dependem da
 * distância: sem km calculado, `null` (não há custo para mostrar). Rota sem paradas não tem custo nenhum.
 */
export function routeCost({ totalMeters, stopCount, transport, companyDefault }: RouteCostInput): RouteCost | null {
  if (transport?.mode === "transporte_publico") {
    if (stopCount <= 0) return null;
    const legs = stopCount - 1;
    return { kind: "fare", fareCents: transport.fareCents, legs, costCents: fareCost(legs, transport.fareCents) };
  }
  if (transport?.mode === "nao_se_aplica") return { kind: "none", reason: "nao_se_aplica", notice: NOT_APPLICABLE_NOTICE };
  if (totalMeters === null) return null;
  if (transport?.mode === "a_pe") return { kind: "none", reason: "a_pe", notice: ON_FOOT_NOTICE };
  if (transport) {
    const settings = fuelSettingsOf(transport);
    return { kind: "fuel", basis: "promotor", mode: transport.mode, settings, meters: totalMeters, fuel: fuelCost(totalMeters, settings) };
  }
  if (companyDefault) {
    return { kind: "fuel", basis: "empresa", mode: null, settings: companyDefault, meters: totalMeters, fuel: fuelCost(totalMeters, companyDefault) };
  }
  return { kind: "none", reason: "nao_cadastrado", notice: NOT_REGISTERED_NOTICE };
}

export type CostedRoute = { promoterId: string; cost: RouteCost | null };
export type CostTotals = {
  fuel: FuelEstimate | null;
  fare: { costCents: number; legs: number; routes: number } | null;
  /** Promotores (não Rotas) sem custo, por motivo. */
  withoutCost: { onFoot: number; notRegistered: number; notApplicable: number };
};

/**
 * Soma o custo das Rotas. O combustível agrupa por (preço, consumo): cada grupo soma os metros e arredonda uma vez, como antes
 * da ficha 08, quando todos usavam o padrão da Empresa.
 */
export function totalCosts(routes: readonly CostedRoute[]): CostTotals {
  const fuelGroups = new Map<string, { settings: RouteCostSettings; meters: number }>();
  const fareTotals = { costCents: 0, legs: 0, routes: 0 };
  const onFoot = new Set<string>();
  const notRegistered = new Set<string>();
  const notApplicable = new Set<string>();

  for (const { promoterId, cost } of routes) {
    if (!cost) continue;
    if (cost.kind === "fuel") {
      const key = `${cost.settings.fuelPriceCents}:${cost.settings.kmPerLiterTenths}`;
      const group = fuelGroups.get(key) ?? { settings: cost.settings, meters: 0 };
      fuelGroups.set(key, { settings: group.settings, meters: group.meters + cost.meters });
    } else if (cost.kind === "fare") {
      fareTotals.costCents += cost.costCents;
      fareTotals.legs += cost.legs;
      fareTotals.routes += 1;
    } else if (cost.reason === "a_pe") onFoot.add(promoterId);
    else if (cost.reason === "nao_se_aplica") notApplicable.add(promoterId);
    else notRegistered.add(promoterId);
  }

  const fuel = [...fuelGroups.values()].map(({ settings, meters }) => fuelCost(meters, settings))
    .reduce<FuelEstimate | null>((sum, item) => ({ millilitres: (sum?.millilitres ?? 0) + item.millilitres, costCents: (sum?.costCents ?? 0) + item.costCents }), null);
  const fare = fareTotals.routes > 0 ? fareTotals : null;
  return { fuel, fare, withoutCost: { onFoot: onFoot.size, notRegistered: notRegistered.size, notApplicable: notApplicable.size } };
}

const promotersText = (count: number, singular: string, plural: string) => `${count} ${count === 1 ? singular : plural}`;

/** Aviso do resumo: quantos Promotores ficaram sem custo e por quê. `null` quando todos têm custo. "Não se aplica" é informação, não pendência. */
export function withoutCostNotice({ onFoot, notRegistered, notApplicable }: CostTotals["withoutCost"]): string | null {
  const parts = [
    notRegistered > 0 ? `${promotersText(notRegistered, "Promotor sem transporte cadastrado", "Promotores sem transporte cadastrado")}: custo não calculado` : null,
    onFoot > 0 ? `${promotersText(onFoot, "Promotor anda", "Promotores andam")} a pé: sem custo de deslocamento` : null,
    notApplicable > 0 ? `${promotersText(notApplicable, "Promotor com transporte", "Promotores com transporte")} não se aplica: sem custo de deslocamento` : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join("; ") : null;
}
