/**
 * Relatório de Validade da área Conteúdo (spec conteudo-do-painel, ticket 02).
 * Módulo puro, usado pelo servidor e pela tela: filtros, colunas ordenáveis e a situação de vencimento.
 *
 * A situação de cada registro é calculada contra o dia de hoje no fuso da Região do PDV:
 *   vencido     data de vencimento anterior a hoje (quem vence hoje ainda não está vencido);
 *   até 30 dias de hoje até hoje + 30 dias (o dia 30 conta, o 31 não);
 *   depois      além disso.
 * A janela é a mesma constante da Nota de Execução Perfeita (Pilar de Validade): não há segunda definição.
 */
import { parseReportFilters, reportSearchParams, shiftDay, type ContentFilters, type ReportSpec } from "./content-report-domain";
import { VALIDITY_WARNING_DAYS } from "./execution-score";

export type ValidityView = "products" | "pdvs" | "records";
export type ValidityExpiry = "all" | "expired" | "soon" | "later";
export type ValiditySituation = Exclude<ValidityExpiry, "all">;

export const VALIDITY_EXPIRIES: readonly ValidityExpiry[] = ["all", "expired", "soon", "later"];

export const VALIDITY_EXPIRY_LABELS: Record<ValiditySituation, string> = {
  expired: "Vencido",
  soon: `Vence em até ${VALIDITY_WARNING_DAYS} dias`,
  later: "Vence depois",
};

/** Colunas ordenáveis de cada visão. A primeira é o padrão: por nome, ou pelo vencimento mais próximo na lista de registros. */
export const VALIDITY_SORTS: Record<ValidityView, { default: string; dir: "asc" | "desc"; keys: readonly string[] }> = {
  products: { default: "name", dir: "asc", keys: ["name", "expired", "soon", "later", "pdvs"] },
  pdvs: { default: "name", dir: "asc", keys: ["name", "clifor", "expired", "soon", "later", "products"] },
  records: { default: "expiration", dir: "asc", keys: ["expiration", "day", "product", "pdv", "quantity", "expiry"] },
};

export const VALIDITY_SPEC: ReportSpec<ValidityView> = { defaultView: "products", views: VALIDITY_SORTS };

export type ValidityFilters = ContentFilters<ValidityView> & { expiry: ValidityExpiry };
export type ValidityFiltersResult = { ok: true; value: ValidityFilters } | { ok: false; error: string };

/** Fronteiras da situação para um "hoje": vence antes de `today` é vencido; até `soonLimit` (inclusive) é "até 30 dias". */
export function validityBounds(today: string): { today: string; soonLimit: string } {
  return { today, soonLimit: shiftDay(today, VALIDITY_WARNING_DAYS) };
}

/** Situação de um vencimento (AAAA-MM-DD) contra o dia de hoje (AAAA-MM-DD) do PDV. */
export function validitySituation(expirationDate: string, today: string): ValiditySituation {
  const bounds = validityBounds(today);
  if (expirationDate < bounds.today) return "expired";
  return expirationDate <= bounds.soonLimit ? "soon" : "later";
}

export function parseValidityFilters(query: Readonly<Record<string, string | undefined>>, today: string): ValidityFiltersResult {
  const common = parseReportFilters(query, today, VALIDITY_SPEC);
  if (!common.ok) return common;
  const expiry = query.expiry ?? "all";
  if (!VALIDITY_EXPIRIES.includes(expiry as ValidityExpiry)) return { ok: false, error: "Situação de vencimento inválida." };
  return { ok: true, value: { ...common.value, expiry: expiry as ValidityExpiry } };
}

/** Endereço dos filtros de Validade: só o que difere do padrão. */
export function validitySearchParams(filters: ValidityFilters, today: string): URLSearchParams {
  const params = reportSearchParams(filters, today, VALIDITY_SPEC);
  if (filters.expiry !== "all") params.set("expiry", filters.expiry);
  return params;
}
