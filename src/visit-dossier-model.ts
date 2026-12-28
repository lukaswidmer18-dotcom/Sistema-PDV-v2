/**
 * Dossiê da Visita (spec pendencias-e-paineis, ticket 09): o que `GET /api/visits/:id/dossier` devolve e a geometria do
 * diagrama de posição. O diagrama é um desenho em escala, sem mapa de terceiro (ticket 23 dos tickets de decisão).
 */
import type { StartJustificationKind } from "./route-order";

export type DossierPoint = { latitude: number; longitude: number };
export type DossierReading = DossierPoint & { accuracy: number | null };

export type DossierLocation = {
  pdv: DossierPoint | null;
  start: DossierReading | null;
  end: DossierReading | null;
  startDistanceMeters: number | null;
  endDistanceMeters: number | null;
};

export type DossierTrailEntry = { reason: string; createdAt: string; resolvedAt: string | null; resolvedByName: string | null; note: string | null };

export type VisitDossier = {
  companyName: string;
  regionName: string | null;
  generatedAt: string;
  generatedBy: string;
  /** Mais de 12 meses: foto e coordenada não entram. */
  expired: boolean;
  visit: {
    id: string;
    status: string;
    promoterName: string;
    pdvName: string;
    clifor: string | null;
    address: string;
    city: string;
    state: string;
    startedAt: string | null;
    completedAt: string | null;
    boxesGenerated: number | null;
    incompleteReason: string | null;
    sequenceMark: StartJustificationKind | null;
    sequenceJustification: string | null;
    annulledAt: string | null;
    annulmentReason: string | null;
    annulledByName: string | null;
  };
  location: DossierLocation | null;
  /** Por que não há posição: mais de 12 meses, localização desligada na Empresa ou nenhuma leitura. */
  locationNote: "expired" | "disabled" | "none" | null;
  trail: DossierTrailEntry[];
};

export type DiagramPoint = { x: number; y: number };
export type DiagramReading = DiagramPoint & { radius: number };

export type PositionDiagram = {
  pdv: DiagramPoint | null;
  start: DiagramReading | null;
  end: DiagramReading | null;
  scale: { meters: number; pixels: number };
};

const METERS_PER_DEGREE = 111_195;
const MIN_EXTENT_METERS = 50;
const SCALE_STEPS = [1, 2, 5] as const;

/** Maior valor "redondo" (1, 2 ou 5 vezes uma potência de 10) que não passa do limite. */
function roundDistance(limit: number): number {
  const power = 10 ** Math.floor(Math.log10(limit));
  return [...SCALE_STEPS].reverse().map((step) => step * power).find((value) => value <= limit) ?? power;
}

/** `size` é o lado do quadro. O PDV fica no centro; sem coordenada dele, a primeira leitura. `null` sem leitura nenhuma. */
export function buildPositionDiagram(pdv: DossierPoint | null, start: DossierReading | null, end: DossierReading | null, size: number): PositionDiagram | null {
  const first = start ?? end;
  if (!first) return null;
  const center = pdv ?? first;
  const shrink = Math.cos((center.latitude * Math.PI) / 180);
  // Metros a leste e ao sul do centro (o eixo vertical da tela cresce para baixo).
  const offset = (point: DossierPoint) => ({
    east: (point.longitude - center.longitude) * METERS_PER_DEGREE * shrink,
    south: (center.latitude - point.latitude) * METERS_PER_DEGREE,
  });
  const reach = (reading: DossierReading) => {
    const { east, south } = offset(reading);
    return Math.max(Math.abs(east), Math.abs(south)) + (reading.accuracy ?? 0);
  };
  const extent = Math.max(MIN_EXTENT_METERS, ...[start, end].filter((reading): reading is DossierReading => reading !== null).map(reach)) * 1.15;
  const pixelsPerMeter = size / 2 / extent;
  const place = (point: DossierPoint): DiagramPoint => {
    const { east, south } = offset(point);
    return { x: size / 2 + east * pixelsPerMeter, y: size / 2 + south * pixelsPerMeter };
  };
  const reading = (value: DossierReading | null): DiagramReading | null => (value ? { ...place(value), radius: (value.accuracy ?? 0) * pixelsPerMeter } : null);
  const meters = roundDistance(extent * 0.6);
  return { pdv: pdv ? place(pdv) : null, start: reading(start), end: reading(end), scale: { meters, pixels: meters * pixelsPerMeter } };
}
