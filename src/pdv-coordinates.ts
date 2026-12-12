import { validateCoordinates } from "./visit-domain";

/** Coordenada do PDV: leitura do texto "latitude, longitude" colado e validação do corpo de POST/PATCH /pdvs. Sem chamada de rede. */

export type CoordinateParse =
  | { kind: "empty" }
  | { kind: "ok"; latitude: number; longitude: number }
  | { kind: "error"; message: string };

export type CoordinatePatch =
  | { kind: "keep" }
  | { kind: "set"; latitude: number | null; longitude: number | null };

export type CoordinatePayload =
  | { ok: true; patch: CoordinatePatch }
  | { ok: false; error: string };

const FORMAT_HINT = "Use o formato latitude, longitude (ex.: -23.55052, -46.63331).";
const NUMBER_TOKEN = /^[+-]?\d+(?:[.,]\d+)?$/;

/** 6 casas decimais (cerca de 0,1 m) bastam para um PDV e evitam ruído de ponto flutuante. */
export function roundCoordinate(value: number): number {
  const rounded = Math.round(value * 1e6) / 1e6;
  return rounded === 0 ? 0 : rounded;
}

function splitPair(text: string): string[] | null {
  if (text.includes(";")) {
    const parts = text.split(";").map((part) => part.trim());
    return parts.length === 2 ? parts : null;
  }
  const spaced = text.split(/\s*,\s+|\s+,\s*|\s+/);
  if (spaced.length === 2) return spaced;
  if (spaced.length === 1 && (text.match(/,/g) ?? []).length === 1) return text.split(",").map((part) => part.trim());
  return null;
}

export function parseLatLng(text: string): CoordinateParse {
  const cleaned = text
    .replace(/[−–—]/g, "-")
    .replace(/[°º]/g, "")
    .trim()
    .replace(/^[([{]+|[)\]}]+$/g, "")
    .trim();
  if (!cleaned) return { kind: "empty" };
  const parts = splitPair(cleaned);
  if (!parts || !parts.every((part) => NUMBER_TOKEN.test(part))) return { kind: "error", message: FORMAT_HINT };
  const [latitude, longitude] = parts.map((part) => roundCoordinate(Number(part.replace(",", "."))));
  if (Math.abs(latitude) > 90 && Math.abs(longitude) <= 90) {
    return { kind: "error", message: "Latitude fora do intervalo de -90 a 90. Confira se a ordem é latitude, longitude." };
  }
  if (validateCoordinates({ latitude, longitude }).length) return { kind: "error", message: "Coordenadas fora do intervalo válido (latitude de -90 a 90, longitude de -180 a 180)." };
  return { kind: "ok", latitude, longitude };
}

export function formatLatLng(latitude: number, longitude: number): string {
  return `${roundCoordinate(latitude)}, ${roundCoordinate(longitude)}`;
}

/** Link de conferência do PDV. Só leva a coordenada cadastrada do PDV, nunca a leitura de um Promotor (ticket 23, item 2). */
export function openStreetMapPointUrl(latitude: number, longitude: number): string {
  if (validateCoordinates({ latitude, longitude }).length) throw new Error("Coordenadas inválidas");
  const lat = roundCoordinate(latitude);
  const lng = roundCoordinate(longitude);
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
}

function coordinateValue(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  return typeof value === "number" ? value : Number.NaN;
}

/** Lê latitude/longitude do corpo: ausentes = manter; as duas null = limpar; só uma = erro (tudo ou nada). */
export function readCoordinatePayload(body: Record<string, unknown>): CoordinatePayload {
  const hasLatitude = Object.prototype.hasOwnProperty.call(body, "latitude");
  const hasLongitude = Object.prototype.hasOwnProperty.call(body, "longitude");
  if (!hasLatitude && !hasLongitude) return { ok: true, patch: { kind: "keep" } };
  const latitude = coordinateValue(body.latitude);
  const longitude = coordinateValue(body.longitude);
  const errors = validateCoordinates({ latitude, longitude });
  if (errors.length) return { ok: false, error: errors[0] };
  return {
    ok: true,
    patch: { kind: "set", latitude: latitude === null ? null : roundCoordinate(latitude), longitude: longitude === null ? null : roundCoordinate(longitude) },
  };
}
