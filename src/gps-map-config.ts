import type { HistoryEventType } from "./gps-points";

/**
 * Configuração do mapa do painel. Sem Leaflet aqui: dá para testar em Node.
 *
 * TROCAR O PROVEDOR DE TILES: altere TILE_URL_TEMPLATE e TILE_ATTRIBUTION (as duas andam juntas, a atribuição é obrigatória)
 * e confira docs/runbooks/mapa-gps.md. Stadia e MapTiler exigem chave e restrição por domínio; a política do OSM exige que o
 * navegador envie o Referer, por isso a política abaixo não pode ser "no-referrer".
 */
export const TILE_URL_TEMPLATE = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer noopener">OpenStreetMap</a> contributors';
export const TILE_MAX_ZOOM = 19;
/** Envia só a origem (https://painel...) como Referer, nunca o caminho nem a query. */
export const TILE_REFERRER_POLICY = "strict-origin-when-cross-origin";
/** Pedido de imagem sem credenciais: nenhum cookie do tile server entra no pedido. */
export const TILE_CROSS_ORIGIN = "anonymous";
export const LEAFLET_ATTRIBUTION_PREFIX = '<a href="https://leafletjs.com" target="_blank" rel="noreferrer noopener">Leaflet</a>';

/** Vista inicial (Brasil) enquanto não há ponto para enquadrar. */
export const DEFAULT_MAP_CENTER: readonly [number, number] = [-14.235, -51.925];
export const DEFAULT_MAP_ZOOM = 4;
export const FIT_MAX_ZOOM = 17;
export const FOCUS_MIN_ZOOM = 16;

/** Intervalo do Ao vivo; o PWA do Promotor envia a cada 30 s. */
export const LIVE_REFRESH_MS = 15_000;

export const MARKER_COLORS = {
  liveFresh: "#F97316",
  liveStale: "#8A90A8",
  pdv: "#0B1230",
  outline: "#0B1230",
  accuracy: "#1E3A8A",
  line: "#0B1230",
} as const;

export const EVENT_COLORS: Record<HistoryEventType, string> = {
  journey_start: "#16A34A",
  journey_end: "#1E3A8A",
  visit_end: "#F97316",
};

export type TileHealth = "unknown" | "ok" | "failing";

/** Conta de tiles carregados e com erro desde que o mapa abriu. Falha = pelo menos 3 erros e mais erros que acertos. */
export function evaluateTileHealth(counts: { loaded: number; failed: number }): TileHealth {
  if (counts.failed >= 3 && counts.failed > counts.loaded) return "failing";
  return counts.loaded > 0 ? "ok" : "unknown";
}

export function tileUrlIsHttps(template: string): boolean {
  return /^https:\/\//i.test(template) && template.includes("{z}") && template.includes("{x}") && template.includes("{y}");
}
