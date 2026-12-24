/**
 * Transporte do Promotor para o Planejador de Rotas (ticket 32, decisão 15; spec agentes-planejador-de-rotas, ficha 08; migration 0054).
 * Cada Promotor tem um meio de transporte: carro e moto gastam combustível (tipo, consumo em décimos de km por litro e preço do litro
 * em centavos, que varia por região); a pé não tem custo; transporte público tem o valor da passagem em centavos; "não se aplica"
 * (ficha 09, migration 0055) fica gravado sem custo e sem cair no padrão da Empresa.
 * Só despesa de deslocamento: nada de salário, hora ou custo de pessoal (ADR 0007). O dado é do Admin.
 */
import {
  FUEL_PRICE_CENTS_MAX, FUEL_PRICE_CENTS_MIN, KM_PER_LITER_TENTHS_MAX, KM_PER_LITER_TENTHS_MIN, type RouteCostSettings,
} from "./route-cost-settings";

export const TRANSPORT_MODES = ["carro", "moto", "a_pe", "transporte_publico", "nao_se_aplica"] as const;
export type TransportMode = (typeof TRANSPORT_MODES)[number];
export const FUEL_TYPES = ["gasolina", "etanol", "diesel"] as const;
export type FuelType = (typeof FUEL_TYPES)[number];
/** Valor da passagem em centavos: de R$ 0,01 a R$ 100,00. */
export const FARE_CENTS_MIN = 1;
export const FARE_CENTS_MAX = 10000;

export type FuelTransport = { mode: "carro" | "moto"; fuelType: FuelType; kmPerLiterTenths: number; fuelPriceCents: number };
export type OnFootTransport = { mode: "a_pe" };
export type PublicTransport = { mode: "transporte_publico"; fareCents: number };
export type NotApplicableTransport = { mode: "nao_se_aplica" };
export type PromoterTransport = FuelTransport | OnFootTransport | PublicTransport | NotApplicableTransport;
export type PromoterTransportParse = { ok: true; value: PromoterTransport } | { ok: false; error: string };
export type PromoterTransportRecord = { transport: PromoterTransport | null; updatedAt: string | null; updatedBy: string | null };

const LABELS: Record<TransportMode, string> = { carro: "Carro", moto: "Moto", a_pe: "A pé", transporte_publico: "Transporte público", nao_se_aplica: "Não se aplica" };
export const FUEL_LABELS: Record<FuelType, string> = { gasolina: "Gasolina", etanol: "Etanol", diesel: "Diesel" };

export const transportLabel = (mode: TransportMode): string => LABELS[mode];

const isMode = (value: unknown): value is TransportMode => typeof value === "string" && (TRANSPORT_MODES as readonly string[]).includes(value);
const isFuelType = (value: unknown): value is FuelType => typeof value === "string" && (FUEL_TYPES as readonly string[]).includes(value);
const integerInRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const present = (value: unknown): boolean => value !== undefined;

const fail = (error: string): PromoterTransportParse => ({ ok: false, error });

function parseFuel(mode: "carro" | "moto", body: Record<string, unknown>): PromoterTransportParse {
  if (present(body.fareCents)) return fail("Carro e moto não têm valor de passagem: informe só combustível, consumo e preço do litro");
  if (!isFuelType(body.fuelType)) return fail(`Informe o combustível: ${FUEL_TYPES.join(", ")}`);
  if (!integerInRange(body.kmPerLiterTenths, KM_PER_LITER_TENTHS_MIN, KM_PER_LITER_TENTHS_MAX)) {
    return fail(`Informe o consumo em décimos de km por litro, inteiro, de ${KM_PER_LITER_TENTHS_MIN} a ${KM_PER_LITER_TENTHS_MAX}`);
  }
  if (!integerInRange(body.fuelPriceCents, FUEL_PRICE_CENTS_MIN, FUEL_PRICE_CENTS_MAX)) {
    return fail(`Informe o preço do litro em centavos, inteiro, de ${FUEL_PRICE_CENTS_MIN} a ${FUEL_PRICE_CENTS_MAX}`);
  }
  return { ok: true, value: { mode, fuelType: body.fuelType, kmPerLiterTenths: body.kmPerLiterTenths, fuelPriceCents: body.fuelPriceCents } };
}

/** Valida o corpo do PUT por meio de transporte. Só lê os campos conhecidos; o que não pertence ao meio escolhido é recusado. */
export function parsePromoterTransport(input: unknown): PromoterTransportParse {
  const body = input !== null && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : null;
  if (!body || !isMode(body.mode)) return fail("Informe como o Promotor se desloca: carro, moto, a pé, transporte público ou não se aplica");
  const { mode } = body;
  if (mode === "carro" || mode === "moto") return parseFuel(mode, body);
  if (mode === "a_pe" || mode === "nao_se_aplica") {
    if (present(body.fuelType) || present(body.kmPerLiterTenths) || present(body.fuelPriceCents) || present(body.fareCents)) {
      return fail(mode === "a_pe"
        ? "Quem anda a pé não tem combustível nem passagem: informe só o meio de transporte"
        : "Transporte que não se aplica não tem combustível nem passagem: informe só o meio de transporte");
    }
    return { ok: true, value: { mode } };
  }
  if (present(body.fuelType) || present(body.kmPerLiterTenths) || present(body.fuelPriceCents)) {
    return fail("Transporte público não tem combustível: informe só o valor da passagem");
  }
  if (!integerInRange(body.fareCents, FARE_CENTS_MIN, FARE_CENTS_MAX)) {
    return fail(`Informe o valor da passagem em centavos, inteiro, de ${FARE_CENTS_MIN} a ${FARE_CENTS_MAX}`);
  }
  return { ok: true, value: { mode, fareCents: body.fareCents } };
}

/** Os dois parâmetros de combustível de quem gasta combustível, na forma que `fuelCost` recebe. */
export const fuelSettingsOf = (transport: FuelTransport): RouteCostSettings => ({ fuelPriceCents: transport.fuelPriceCents, kmPerLiterTenths: transport.kmPerLiterTenths });

type TransportRow = { mode: string; fuel_type: string | null; km_per_liter_tenths: number | null; fuel_price_cents: number | null; fare_cents: number | null };

function fromRow(row: TransportRow): PromoterTransport | null {
  const candidate = {
    mode: row.mode, fuelType: row.fuel_type ?? undefined, kmPerLiterTenths: row.km_per_liter_tenths ?? undefined,
    fuelPriceCents: row.fuel_price_cents ?? undefined, fareCents: row.fare_cents ?? undefined,
  };
  const parsed = parsePromoterTransport(candidate);
  return parsed.ok ? parsed.value : null;
}

const COLUMNS = "t.mode,t.fuel_type,t.km_per_liter_tenths,t.fuel_price_cents,t.fare_cents";

/** Transporte de um Promotor da Empresa, com quando e por quem (nome de quem gravou). Sem linha, `transport` é nulo. */
export async function loadPromoterTransport(db: D1Database, companyId: string, userId: string): Promise<PromoterTransportRecord> {
  const row = await db.prepare(`SELECT ${COLUMNS},t.updated_at,u.username AS updated_by_name
    FROM promoter_transport t LEFT JOIN users u ON u.id=t.updated_by AND u.company_id=t.company_id
    WHERE t.company_id=?1 AND t.user_id=?2`).bind(companyId, userId).first<TransportRow & { updated_at: string; updated_by_name: string | null }>();
  if (!row) return { transport: null, updatedAt: null, updatedBy: null };
  return { transport: fromRow(row), updatedAt: row.updated_at, updatedBy: row.updated_by_name };
}

/** Transporte de todos os Promotores da Empresa que têm cadastro, por id do usuário. Uma consulta só. */
export async function loadTransportByPromoter(db: D1Database, companyId: string): Promise<Map<string, PromoterTransport>> {
  const rows = await db.prepare(`SELECT t.user_id,${COLUMNS} FROM promoter_transport t WHERE t.company_id=?1`)
    .bind(companyId).all<TransportRow & { user_id: string }>();
  const byPromoter = new Map<string, PromoterTransport>();
  for (const row of rows.results) {
    const transport = fromRow(row);
    if (transport) byPromoter.set(row.user_id, transport);
  }
  return byPromoter;
}

export async function savePromoterTransport(db: D1Database, companyId: string, userId: string, transport: PromoterTransport, actorId: string): Promise<void> {
  const fuel = transport.mode === "carro" || transport.mode === "moto" ? transport : null;
  const fare = transport.mode === "transporte_publico" ? transport.fareCents : null;
  await db.prepare(`INSERT INTO promoter_transport(company_id,user_id,mode,fuel_type,km_per_liter_tenths,fuel_price_cents,fare_cents,updated_by,updated_at)
    VALUES (?1,?2,?3,?4,?5,?6,?7,?8,datetime('now'))
    ON CONFLICT(company_id,user_id) DO UPDATE SET mode=excluded.mode,fuel_type=excluded.fuel_type,km_per_liter_tenths=excluded.km_per_liter_tenths,
      fuel_price_cents=excluded.fuel_price_cents,fare_cents=excluded.fare_cents,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
    .bind(companyId, userId, transport.mode, fuel?.fuelType ?? null, fuel?.kmPerLiterTenths ?? null, fuel?.fuelPriceCents ?? null, fare, actorId).run();
}
