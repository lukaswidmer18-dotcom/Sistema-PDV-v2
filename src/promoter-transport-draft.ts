/**
 * Rascunho do formulário de transporte do Promotor (ticket 32, decisão 15; spec agentes-planejador-de-rotas, ficha 08).
 * Texto brasileiro digitado pelo Admin vira o corpo da API (`PUT /route-planner/promoters/:id/transport`) e o transporte guardado volta como texto.
 * Funções puras, sem tela e sem rede. Só despesa de deslocamento: nada de salário nem hora (ADR 0007).
 */
import {
  FARE_CENTS_MAX, FARE_CENTS_MIN, transportLabel,
  type FuelType, type PromoterTransport, type TransportMode,
} from "./promoter-transport";
import { formatFuelPrice, formatKmPerLiter, parseKmPerLiterText, parseMoneyText, parseReaisText } from "./route-cost-settings";

/** `mode: ""` é "não informar agora": o cadastro do Promotor segue sem transporte. */
export type TransportDraft = { mode: "" | TransportMode; fuelType: FuelType; consumption: string; price: string; fare: string };
export type DraftResult = { ok: true; body: Record<string, unknown> | null } | { ok: false; error: string };

export const emptyTransportDraft: TransportDraft = { mode: "", fuelType: "gasolina", consumption: "", price: "", fare: "" };

/** "5,50" ou "R$ 5,50" viram 550 centavos; fora de R$ 0,01 a R$ 100,00 ou mal formado vira null. */
export const parseFareText = (text: string): number | null => parseMoneyText(text, FARE_CENTS_MIN, FARE_CENTS_MAX);

const withoutSymbol = (cents: number): string => formatFuelPrice(cents).replace("R$ ", "");

export function draftToBody(draft: TransportDraft): DraftResult {
  const { mode } = draft;
  if (mode === "") return { ok: true, body: null };
  if (mode === "a_pe" || mode === "nao_se_aplica") return { ok: true, body: { mode } };
  if (mode === "transporte_publico") {
    const fareCents = parseFareText(draft.fare);
    if (fareCents === null) return { ok: false, error: "Informe o valor da passagem em reais, de R$ 0,01 a R$ 100,00 (exemplo: 5,50)." };
    return { ok: true, body: { mode, fareCents } };
  }
  const kmPerLiterTenths = parseKmPerLiterText(draft.consumption);
  if (kmPerLiterTenths === null) return { ok: false, error: "Informe o consumo em km por litro, de 1,0 a 40,0 (exemplo: 11,5)." };
  const fuelPriceCents = parseReaisText(draft.price);
  if (fuelPriceCents === null) return { ok: false, error: "Informe o preço do litro em reais, de R$ 0,01 a R$ 50,00 (exemplo: 6,19)." };
  return { ok: true, body: { mode, fuelType: draft.fuelType, kmPerLiterTenths, fuelPriceCents } };
}

export function draftFromTransport(transport: PromoterTransport | null): TransportDraft {
  if (!transport) return emptyTransportDraft;
  if (transport.mode === "a_pe" || transport.mode === "nao_se_aplica") return { ...emptyTransportDraft, mode: transport.mode };
  if (transport.mode === "transporte_publico") return { ...emptyTransportDraft, mode: "transporte_publico", fare: withoutSymbol(transport.fareCents) };
  return {
    ...emptyTransportDraft, mode: transport.mode, fuelType: transport.fuelType,
    consumption: `${Math.floor(transport.kmPerLiterTenths / 10)},${transport.kmPerLiterTenths % 10}`,
    price: withoutSymbol(transport.fuelPriceCents),
  };
}

/** Uma linha para a lista: meio de transporte e o que ele custa por unidade (nunca o custo de uma Rota). */
export function describeTransport(transport: PromoterTransport): string {
  if (transport.mode === "a_pe" || transport.mode === "nao_se_aplica") return `${transportLabel(transport.mode)}, sem custo de deslocamento`;
  if (transport.mode === "transporte_publico") return `${transportLabel(transport.mode)}, passagem de ${formatFuelPrice(transport.fareCents)}`;
  return `${transportLabel(transport.mode)}, ${transport.fuelType}, ${formatKmPerLiter(transport.kmPerLiterTenths)}, ${formatFuelPrice(transport.fuelPriceCents)} por litro`;
}
