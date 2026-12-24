/**
 * Parâmetros de combustível do Planejador de Rotas (ticket 32; spec agentes-planejador-de-rotas, ficha 01; migration 0053).
 * Um preço do litro e um consumo médio por Empresa, em inteiros: centavos por litro e décimos de km por litro (11,5 km/l = 115).
 * Só combustível: nada de salário, hora ou custo de pessoal (ADR 0007).
 */
export const FUEL_PRICE_CENTS_MIN = 1;
export const FUEL_PRICE_CENTS_MAX = 5000;
export const KM_PER_LITER_TENTHS_MIN = 10;
export const KM_PER_LITER_TENTHS_MAX = 400;

/** Número decimal brasileiro com até `decimals` casas (vírgula ou ponto), sem sinal nem milhar. Devolve o valor multiplicado por 10^decimals. */
function scaledDecimal(text: string, decimals: number): number | null {
  const match = new RegExp(`^(\\d{1,6})(?:[.,](\\d{1,${decimals}}))?$`).exec(text);
  if (!match) return null;
  return Number(match[1]) * 10 ** decimals + Number((match[2] ?? "").padEnd(decimals, "0") || 0);
}

/** "5,50", "5.5" ou "R$ 5,50" viram centavos; fora de `minCents` a `maxCents` ou mal formado vira null. */
export function parseMoneyText(text: string, minCents: number, maxCents: number): number | null {
  const cents = scaledDecimal(text.trim().replace(/^R\$\s*/i, ""), 2);
  return cents !== null && cents >= minCents && cents <= maxCents ? cents : null;
}

/** "6,19", "6.19" ou "R$ 6,19" viram 619 centavos; fora da faixa ou mal formado vira null. */
export function parseReaisText(text: string): number | null {
  return parseMoneyText(text, FUEL_PRICE_CENTS_MIN, FUEL_PRICE_CENTS_MAX);
}

/** "11,5" ou "8 km/l" viram décimos de km por litro (115, 80); fora da faixa ou mal formado vira null. */
export function parseKmPerLiterText(text: string): number | null {
  const tenths = scaledDecimal(text.trim().replace(/\s*km\s*\/\s*l$/i, ""), 1);
  return tenths !== null && tenths >= KM_PER_LITER_TENTHS_MIN && tenths <= KM_PER_LITER_TENTHS_MAX ? tenths : null;
}

export function formatFuelPrice(cents: number): string {
  return `R$ ${Math.floor(cents / 100)},${String(cents % 100).padStart(2, "0")}`;
}

export function formatKmPerLiter(tenths: number): string {
  return `${Math.floor(tenths / 10)},${tenths % 10} km/l`;
}

export type RouteCostSettings = { fuelPriceCents: number; kmPerLiterTenths: number };
export type RouteCostSettingsParse = { ok: true; value: RouteCostSettings } | { ok: false; error: string };
export type RouteCostSettingsRecord = { settings: RouteCostSettings | null; updatedAt: string | null; updatedBy: string | null };

function integerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

/** Valida o corpo do PUT. Só lê os dois campos conhecidos; qualquer outro é ignorado e nunca gravado. */
export function parseRouteCostSettings(input: unknown): RouteCostSettingsParse {
  const body = input !== null && typeof input === "object" ? input as Record<string, unknown> : {};
  if (!integerInRange(body.fuelPriceCents, FUEL_PRICE_CENTS_MIN, FUEL_PRICE_CENTS_MAX)) {
    return { ok: false, error: `Informe o preço do litro em centavos, inteiro, de ${FUEL_PRICE_CENTS_MIN} a ${FUEL_PRICE_CENTS_MAX}` };
  }
  if (!integerInRange(body.kmPerLiterTenths, KM_PER_LITER_TENTHS_MIN, KM_PER_LITER_TENTHS_MAX)) {
    return { ok: false, error: `Informe o consumo médio em décimos de km por litro, inteiro, de ${KM_PER_LITER_TENTHS_MIN} a ${KM_PER_LITER_TENTHS_MAX}` };
  }
  return { ok: true, value: { fuelPriceCents: body.fuelPriceCents, kmPerLiterTenths: body.kmPerLiterTenths } };
}

/** Parâmetros da Empresa, com quando e por quem (nome de quem gravou). Sem linha, `settings` é nulo. */
export async function loadRouteCostSettings(db: D1Database, companyId: string): Promise<RouteCostSettingsRecord> {
  const row = await db.prepare(`SELECT s.fuel_price_cents,s.km_per_liter_tenths,s.updated_at,u.username AS updated_by_name
    FROM route_cost_settings s LEFT JOIN users u ON u.id=s.updated_by AND u.company_id=s.company_id WHERE s.company_id=?1`)
    .bind(companyId).first<{ fuel_price_cents: number; km_per_liter_tenths: number; updated_at: string; updated_by_name: string | null }>();
  if (!row) return { settings: null, updatedAt: null, updatedBy: null };
  return { settings: { fuelPriceCents: row.fuel_price_cents, kmPerLiterTenths: row.km_per_liter_tenths }, updatedAt: row.updated_at, updatedBy: row.updated_by_name };
}

export async function saveRouteCostSettings(db: D1Database, companyId: string, settings: RouteCostSettings, actorId: string): Promise<void> {
  await db.prepare(`INSERT INTO route_cost_settings(company_id,fuel_price_cents,km_per_liter_tenths,updated_by,updated_at) VALUES (?1,?2,?3,?4,datetime('now'))
    ON CONFLICT(company_id) DO UPDATE SET fuel_price_cents=excluded.fuel_price_cents,km_per_liter_tenths=excluded.km_per_liter_tenths,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
    .bind(companyId, settings.fuelPriceCents, settings.kmPerLiterTenths, actorId).run();
}
