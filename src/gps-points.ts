import { isValidTimeZone, validateCoordinates } from "./visit-domain";

/** Transforma as linhas da API de GPS e a lista de PDVs em feições do mapa. Puro: sem React, sem Leaflet, sem rede. */

export const LIVE_FRESH_SECONDS = 120;
export const DEFAULT_MAX_PDV_PINS = 1500;
const EARTH_RADIUS_METERS = 6_371_008.8;

export type HistoryEventType = "journey_start" | "journey_end" | "visit_end";

export type LiveRow = {
  user_id: string; username: string; latitude: number; longitude: number; accuracy: number | null; received_at: string; journey_started_at: string | null;
  region_id: string | null; region_name: string | null; region_time_zone: string | null;
  visit_id: string | null; visit_started_at: string | null;
  pdv_id: string | null; pdv_name: string | null; pdv_clifor: string | null; pdv_latitude: number | null; pdv_longitude: number | null;
};

export type HistoryRow = {
  id: string; user_id: string; username: string; event_type: HistoryEventType; event: string; captured_at: string;
  latitude: number | null; longitude: number | null; accuracy: number | null;
  region_id: string | null; region_name: string | null; region_time_zone: string | null;
  visit_id: string | null; visit_status: string | null;
  pdv_id: string | null; pdv_name: string | null; pdv_clifor: string | null; pdv_latitude: number | null; pdv_longitude: number | null;
};

export type PdvRow = {
  id: string; name: string; clifor: string; active: number; latitude?: number | null; longitude?: number | null;
  region_id?: string | null; region_name?: string | null; region_time_zone?: string | null;
};

export type LatLng = readonly [number, number];
export type Bounds = readonly [LatLng, LatLng];

export type PdvLink = { pdvId: string; name: string; clifor: string | null; latitude: number | null; longitude: number | null; distanceMeters: number | null };
type PointBase = { id: string; latitude: number; longitude: number; accuracy: number | null; regionName: string | null; timeZone: string | null };

export type LiveFeature = PointBase & {
  kind: "live"; userId: string; name: string; receivedAt: string; ageSeconds: number | null; fresh: boolean; visitStartedAt: string | null; pdv: PdvLink | null;
};
export type EvidenceFeature = PointBase & {
  kind: "evidence"; userId: string; name: string; eventType: HistoryEventType; eventLabel: string; capturedAt: string; visitStatus: string | null; pdv: PdvLink | null;
};
export type PdvFeature = { kind: "pdv"; id: string; name: string; clifor: string | null; latitude: number; longitude: number; regionName: string | null; linked: boolean };
export type LinkLine = { id: string; from: LatLng; to: LatLng; distanceMeters: number };

export type MapModel = {
  live: LiveFeature[];
  evidence: EvidenceFeature[];
  pdvs: PdvFeature[];
  lines: LinkLine[];
  skippedWithoutCoordinates: number;
  pdvsWithoutCoordinates: number;
  truncatedPdvs: number;
  bounds: Bounds | null;
};

export type MapModelInput = {
  mode: "live" | "history";
  live: readonly LiveRow[];
  history: readonly HistoryRow[];
  pdvs: readonly PdvRow[];
  showPdvs: boolean;
  promoterId: string | null;
  regionId: string | null;
  now: number;
  maxPdvPins?: number;
};

const EVENT_LABELS: Record<HistoryEventType, string> = { journey_start: "Início da Jornada", journey_end: "Fim da Jornada", visit_end: "Fim da Visita" };
export function eventLabel(type: HistoryEventType): string { return EVENT_LABELS[type] ?? type; }

/** O banco grava "YYYY-MM-DD HH:MM:SS" em UTC. Devolve milissegundos, ou NaN se o texto não for uma data. */
export function parseDbTimestamp(value: string | null | undefined): number {
  if (!value) return Number.NaN;
  const iso = value.includes("T") ? value : value.replace(" ", "T");
  return Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/i.test(iso) ? iso : `${iso}Z`);
}

export function formatEventTime(value: string | null | undefined, timeZone?: string | null): string {
  const ms = parseDbTimestamp(value);
  if (!Number.isFinite(ms)) return "—";
  const zone = timeZone && isValidTimeZone(timeZone) ? { timeZone } : {};
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "short", ...zone }).format(new Date(ms));
}

export function formatAccuracy(accuracy: number | null | undefined): string {
  return accuracy === null || accuracy === undefined || !Number.isFinite(accuracy) ? "—" : `±${Math.round(accuracy)} m`;
}

export function formatDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) return "—";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;
}

export function formatAge(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "—";
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `há ${total} s`;
  if (total < 3600) return `há ${Math.floor(total / 60)} min`;
  return `há ${Math.floor(total / 3600)} h ${Math.floor((total % 3600) / 60)} min`;
}

export function haversineMeters(from: LatLng, to: LatLng): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLatitude = toRadians(to[0] - from[0]);
  const deltaLongitude = toRadians(to[1] - from[1]);
  const a = Math.sin(deltaLatitude / 2) ** 2 + Math.cos(toRadians(from[0])) * Math.cos(toRadians(to[0])) * Math.sin(deltaLongitude / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a)));
}

function validPoint(latitude: number | null | undefined, longitude: number | null | undefined): latitude is number {
  return typeof latitude === "number" && typeof longitude === "number" && validateCoordinates({ latitude, longitude }).length === 0;
}

function pdvLink(id: string | null, name: string | null, clifor: string | null, latitude: number | null, longitude: number | null, from: LatLng): PdvLink | null {
  if (!id) return null;
  const located = validPoint(latitude, longitude);
  return {
    pdvId: id, name: name ?? "PDV sem nome", clifor,
    latitude: located ? latitude : null, longitude: located ? (longitude as number) : null,
    distanceMeters: located ? haversineMeters(from, [latitude, longitude as number]) : null,
  };
}

function boundsOf(points: readonly LatLng[]): Bounds | null {
  if (!points.length) return null;
  let south = 90, north = -90, west = 180, east = -180;
  for (const [latitude, longitude] of points) {
    south = Math.min(south, latitude); north = Math.max(north, latitude);
    west = Math.min(west, longitude); east = Math.max(east, longitude);
  }
  return [[south, west], [north, east]];
}

function liveFeatures(rows: readonly LiveRow[], input: MapModelInput) {
  const features: LiveFeature[] = [];
  let skipped = 0;
  for (const row of rows) {
    if (input.promoterId && row.user_id !== input.promoterId) continue;
    if (input.regionId && row.region_id !== input.regionId) continue;
    if (!validPoint(row.latitude, row.longitude)) { skipped += 1; continue; }
    const received = parseDbTimestamp(row.received_at);
    const ageSeconds = Number.isFinite(received) ? (input.now - received) / 1000 : null;
    const from: LatLng = [row.latitude, row.longitude];
    features.push({
      kind: "live", id: `live:${row.user_id}`, userId: row.user_id, name: row.username, latitude: row.latitude, longitude: row.longitude, accuracy: row.accuracy,
      regionName: row.region_name, timeZone: row.region_time_zone, receivedAt: row.received_at, ageSeconds,
      fresh: ageSeconds !== null && ageSeconds <= LIVE_FRESH_SECONDS, visitStartedAt: row.visit_started_at,
      pdv: pdvLink(row.pdv_id, row.pdv_name, row.pdv_clifor, row.pdv_latitude, row.pdv_longitude, from),
    });
  }
  return { features, skipped };
}

function evidenceFeatures(rows: readonly HistoryRow[], input: MapModelInput) {
  const features: EvidenceFeature[] = [];
  let skipped = 0;
  for (const row of rows) {
    if (input.promoterId && row.user_id !== input.promoterId) continue;
    if (input.regionId && row.region_id !== input.regionId) continue;
    if (!validPoint(row.latitude, row.longitude)) { skipped += 1; continue; }
    const from: LatLng = [row.latitude, row.longitude as number];
    features.push({
      kind: "evidence", id: row.id, userId: row.user_id, name: row.username, latitude: row.latitude, longitude: row.longitude as number, accuracy: row.accuracy,
      regionName: row.region_name, timeZone: row.region_time_zone, eventType: row.event_type, eventLabel: eventLabel(row.event_type),
      capturedAt: row.captured_at, visitStatus: row.visit_status,
      pdv: pdvLink(row.pdv_id, row.pdv_name, row.pdv_clifor, row.pdv_latitude, row.pdv_longitude, from),
    });
  }
  return { features, skipped };
}

function linkedPdvPins(features: ReadonlyArray<LiveFeature | EvidenceFeature>): PdvFeature[] {
  const pins = new Map<string, PdvFeature>();
  for (const feature of features) {
    const pdv = feature.pdv;
    if (!pdv || pdv.latitude === null || pdv.longitude === null || pins.has(pdv.pdvId)) continue;
    pins.set(pdv.pdvId, { kind: "pdv", id: pdv.pdvId, name: pdv.name, clifor: pdv.clifor, latitude: pdv.latitude, longitude: pdv.longitude, regionName: null, linked: true });
  }
  return [...pins.values()];
}

/**
 * Pinos de PDV: os PDVs ligados às posições visíveis aparecem sempre (são o contexto da evidência); os demais, só com showPdvs,
 * ativos, com coordenada e dentro do filtro de Região, até maxPdvPins.
 */
function pdvPins(input: MapModelInput, linked: PdvFeature[]) {
  const pins = new Map(linked.map((pin) => [pin.id, pin]));
  let withoutCoordinates = 0;
  let truncated = 0;
  if (input.showPdvs) {
    const limit = input.maxPdvPins ?? DEFAULT_MAX_PDV_PINS;
    for (const row of input.pdvs) {
      if (!row.active || (input.regionId && row.region_id !== input.regionId)) continue;
      if (!validPoint(row.latitude, row.longitude)) { withoutCoordinates += 1; continue; }
      if (pins.has(row.id)) continue;
      if (pins.size >= limit) { truncated += 1; continue; }
      pins.set(row.id, { kind: "pdv", id: row.id, name: row.name, clifor: row.clifor, latitude: row.latitude, longitude: row.longitude as number, regionName: row.region_name ?? null, linked: false });
    }
  }
  return { pins: [...pins.values()], withoutCoordinates, truncated };
}

export function buildMapModel(input: MapModelInput): MapModel {
  const live = input.mode === "live" ? liveFeatures(input.live, input) : { features: [] as LiveFeature[], skipped: 0 };
  const evidence = input.mode === "history" ? evidenceFeatures(input.history, input) : { features: [] as EvidenceFeature[], skipped: 0 };
  const positioned: Array<LiveFeature | EvidenceFeature> = [...live.features, ...evidence.features];
  const linked = linkedPdvPins(positioned);
  const pdvs = pdvPins(input, linked);
  const lines: LinkLine[] = positioned.flatMap((feature) => feature.pdv?.latitude != null && feature.pdv.longitude != null && feature.pdv.distanceMeters !== null
    ? [{ id: `line:${feature.id}`, from: [feature.latitude, feature.longitude] as LatLng, to: [feature.pdv.latitude, feature.pdv.longitude] as LatLng, distanceMeters: feature.pdv.distanceMeters }]
    : []);
  const primary: LatLng[] = [...positioned.map((feature): LatLng => [feature.latitude, feature.longitude]), ...linked.map((pin): LatLng => [pin.latitude, pin.longitude])];
  const bounds = boundsOf(primary.length ? primary : pdvs.pins.map((pin): LatLng => [pin.latitude, pin.longitude]));
  return {
    live: live.features, evidence: evidence.features, pdvs: pdvs.pins, lines,
    skippedWithoutCoordinates: live.skipped + evidence.skipped, pdvsWithoutCoordinates: pdvs.withoutCoordinates, truncatedPdvs: pdvs.truncated, bounds,
  };
}

export type PopupContent = { title: string; rows: Array<{ label: string; value: string }> };

function pdvText(pdv: PdvLink | null): string {
  return pdv ? (pdv.clifor ? `${pdv.name} (Clifor ${pdv.clifor})` : pdv.name) : "—";
}

export function popupContent(feature: LiveFeature | EvidenceFeature | PdvFeature): PopupContent {
  if (feature.kind === "pdv") {
    return { title: feature.name, rows: [
      { label: "Tipo", value: "PDV (coordenada cadastrada)" },
      { label: "Clifor", value: feature.clifor ?? "—" },
      { label: "Região", value: feature.regionName ?? "—" },
    ] };
  }
  if (feature.kind === "live") {
    return { title: feature.name, rows: [
      { label: "Situação", value: feature.fresh ? "Posição atual" : `Desatualizada (${formatAge(feature.ageSeconds)})` },
      { label: "Recebida em", value: formatEventTime(feature.receivedAt, feature.timeZone) },
      { label: "Precisão", value: formatAccuracy(feature.accuracy) },
      { label: "Região", value: feature.regionName ?? "—" },
      { label: "Em visita no PDV", value: pdvText(feature.pdv) },
      { label: "Distância ao PDV", value: formatDistance(feature.pdv?.distanceMeters) },
    ] };
  }
  return { title: feature.name, rows: [
    { label: "Evento", value: feature.eventLabel },
    { label: "Registrado em", value: formatEventTime(feature.capturedAt, feature.timeZone) },
    { label: "Precisão", value: formatAccuracy(feature.accuracy) },
    { label: "Região", value: feature.regionName ?? "—" },
    { label: "PDV da Visita", value: pdvText(feature.pdv) },
    { label: "Distância ao PDV", value: formatDistance(feature.pdv?.distanceMeters) },
  ] };
}
