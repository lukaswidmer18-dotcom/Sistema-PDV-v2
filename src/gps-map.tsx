import { useCallback, useEffect, useRef } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./gps-map.css";
import {
  DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM, EVENT_COLORS, FIT_MAX_ZOOM, FOCUS_MIN_ZOOM, LEAFLET_ATTRIBUTION_PREFIX, MARKER_COLORS, TILE_ATTRIBUTION,
  TILE_CROSS_ORIGIN, TILE_MAX_ZOOM, TILE_REFERRER_POLICY, TILE_URL_TEMPLATE, evaluateTileHealth, type TileHealth,
} from "./gps-map-config";
import { popupContent, type Bounds, type EvidenceFeature, type LiveFeature, type MapModel, type PdvFeature, type PopupContent } from "./gps-points";

/**
 * Mapa do painel (Leaflet + tiles do OpenStreetMap, ticket 23). Carregado sob demanda. Não usa os ícones PNG padrão do Leaflet
 * (quebram no Vite): marcadores são divIcon (CSS) ou circleMarker (canvas). Nomes e PDVs são texto digitado por usuários, então
 * os balões e os ícones são montados com textContent, nunca com innerHTML.
 */

export type GpsMapProps = {
  model: MapModel;
  mode: "live" | "history";
  /** Muda quando o enquadramento deve ser refeito. O refresh periódico mantém a chave e preserva o zoom do Admin. */
  fitKey: string;
  /** false enquanto a consulta da aba ou do filtro atual carrega: não enquadra com dados provisórios (vazios ou da consulta anterior). */
  settled: boolean;
  /** Pede para centralizar e abrir o balão de uma feição (id da feição); nonce repete o pedido para o mesmo id. */
  focus: { id: string; nonce: number } | null;
  onTileHealth: (health: TileHealth) => void;
  /**
   * Chave "Mapa de fundo (terceiro)" da Empresa. Falso: nenhum pedido sai para a OpenStreetMap e os pontos ficam sobre fundo em branco.
   * Vale só na criação do mapa; o chamador só desenha o mapa depois de saber o valor.
   */
  thirdPartyTiles: boolean;
};

type Tracked = { layer: L.Layer & { openPopup: () => unknown }; latlng: L.LatLngExpression };

function toLeafletBounds(bounds: Bounds): L.LatLngBounds {
  return L.latLngBounds([bounds[0][0], bounds[0][1]], [bounds[1][0], bounds[1][1]]);
}

function popupElement(content: PopupContent): HTMLElement {
  const root = document.createElement("div");
  root.className = "gps-popup";
  const title = document.createElement("strong");
  title.textContent = content.title;
  const list = document.createElement("dl");
  for (const row of content.rows) {
    const term = document.createElement("dt");
    term.textContent = row.label;
    const value = document.createElement("dd");
    value.textContent = row.value;
    list.appendChild(term);
    list.appendChild(value);
  }
  root.appendChild(title);
  root.appendChild(list);
  return root;
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
}

function promoterIcon(feature: LiveFeature): L.DivIcon {
  const badge = document.createElement("span");
  badge.className = `gps-pin gps-pin-live ${feature.fresh ? "is-fresh" : "is-stale"}`;
  badge.textContent = initials(feature.name);
  return L.divIcon({ className: "gps-pin-holder", html: badge, iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -16] });
}

function pdvIcon(feature: PdvFeature): L.DivIcon {
  const size = feature.linked ? 20 : 14;
  const square = document.createElement("span");
  square.className = `gps-pin gps-pin-pdv${feature.linked ? " is-linked" : ""}`;
  return L.divIcon({ className: "gps-pin-holder", html: square, iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -size / 2] });
}

function accuracyCircle(feature: LiveFeature | EvidenceFeature, color: string): L.Circle | null {
  if (feature.accuracy === null || !Number.isFinite(feature.accuracy) || feature.accuracy <= 0) return null;
  return L.circle([feature.latitude, feature.longitude], { radius: feature.accuracy, color, weight: 1, opacity: 0.7, fillColor: color, fillOpacity: 0.12, interactive: false });
}

export function GpsMap({ model, mode, fitKey, settled, focus, onTileHealth, thirdPartyTiles }: GpsMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const trackedRef = useRef(new Map<string, Tracked>());
  const fittedKeyRef = useRef<string | null>(null);
  const openIdRef = useRef<string | null>(null);
  const rebuildingRef = useRef(false);
  const modelRef = useRef(model);
  const healthRef = useRef(onTileHealth);
  const thirdPartyTilesRef = useRef(thirdPartyTiles);
  modelRef.current = model;
  healthRef.current = onTileHealth;

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return undefined;
    const map = L.map(element, { center: [DEFAULT_MAP_CENTER[0], DEFAULT_MAP_CENTER[1]], zoom: DEFAULT_MAP_ZOOM, preferCanvas: true, attributionControl: false });
    L.control.attribution({ prefix: LEAFLET_ATTRIBUTION_PREFIX }).addTo(map);
    if (thirdPartyTilesRef.current) {
      const tiles = L.tileLayer(TILE_URL_TEMPLATE, {
        attribution: TILE_ATTRIBUTION, maxZoom: TILE_MAX_ZOOM, referrerPolicy: TILE_REFERRER_POLICY, crossOrigin: TILE_CROSS_ORIGIN,
      });
      const counts = { loaded: 0, failed: 0 };
      let lastHealth: TileHealth = "unknown";
      const report = () => {
        const next = evaluateTileHealth(counts);
        if (next !== lastHealth) { lastHealth = next; healthRef.current(next); }
      };
      tiles.on("tileload", () => { counts.loaded += 1; report(); });
      tiles.on("tileerror", () => { counts.failed += 1; report(); });
      tiles.addTo(map);
    }
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    const settle = window.setTimeout(() => map.invalidateSize(), 0);
    const tracked = trackedRef.current;
    return () => {
      window.clearTimeout(settle);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      tracked.clear();
      fittedKeyRef.current = null;
      openIdRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    const reopenId = openIdRef.current;
    const tracked = trackedRef.current;
    rebuildingRef.current = true;
    layer.clearLayers();
    tracked.clear();
    const track = (id: string, target: L.Layer & { openPopup: () => unknown; bindPopup: (content: () => HTMLElement, options?: L.PopupOptions) => unknown }, latlng: L.LatLngExpression, content: PopupContent) => {
      target.bindPopup(() => popupElement(content), { maxWidth: 300 });
      target.on("popupopen", () => { openIdRef.current = id; });
      target.on("popupclose", () => { if (!rebuildingRef.current) openIdRef.current = null; });
      tracked.set(id, { layer: target, latlng });
      layer.addLayer(target);
    };

    for (const line of model.lines) {
      L.polyline([[line.from[0], line.from[1]], [line.to[0], line.to[1]]], { color: MARKER_COLORS.line, weight: 2, opacity: 0.65, dashArray: "4 6", interactive: false }).addTo(layer);
    }
    for (const feature of model.live) accuracyCircle(feature, feature.fresh ? MARKER_COLORS.liveFresh : MARKER_COLORS.liveStale)?.addTo(layer);
    for (const feature of model.evidence) accuracyCircle(feature, EVENT_COLORS[feature.eventType])?.addTo(layer);
    for (const feature of model.pdvs) {
      const marker = L.marker([feature.latitude, feature.longitude], { icon: pdvIcon(feature), title: `PDV ${feature.name}`, alt: `PDV ${feature.name}`, zIndexOffset: feature.linked ? 200 : 0 });
      track(`pdv:${feature.id}`, marker, [feature.latitude, feature.longitude], popupContent(feature));
    }
    for (const feature of model.evidence) {
      const color = EVENT_COLORS[feature.eventType];
      const marker = L.circleMarker([feature.latitude, feature.longitude], { radius: 7, color: MARKER_COLORS.outline, weight: 2, fillColor: color, fillOpacity: 0.95 });
      track(feature.id, marker, [feature.latitude, feature.longitude], popupContent(feature));
    }
    for (const feature of model.live) {
      const marker = L.marker([feature.latitude, feature.longitude], { icon: promoterIcon(feature), title: feature.name, alt: `Promotor ${feature.name}`, zIndexOffset: 1000 });
      track(feature.id, marker, [feature.latitude, feature.longitude], popupContent(feature));
    }
    rebuildingRef.current = false;

    if (settled && model.bounds && fittedKeyRef.current !== fitKey) {
      map.fitBounds(toLeafletBounds(model.bounds), { padding: [40, 40], maxZoom: FIT_MAX_ZOOM });
      fittedKeyRef.current = fitKey;
    }
    if (reopenId) tracked.get(reopenId)?.layer.openPopup();
  }, [model, fitKey, settled]);

  useEffect(() => {
    if (!focus) return;
    const map = mapRef.current;
    const target = trackedRef.current.get(focus.id);
    if (!map || !target) return;
    map.setView(target.latlng, Math.max(map.getZoom(), FOCUS_MIN_ZOOM));
    target.layer.openPopup();
  }, [focus]);

  const fitToContent = useCallback(() => {
    const map = mapRef.current;
    const bounds = modelRef.current.bounds;
    if (map && bounds) map.fitBounds(toLeafletBounds(bounds), { padding: [40, 40], maxZoom: FIT_MAX_ZOOM });
  }, []);

  return <div className="gps-map-wrap">
    <div className="gps-map-canvas" ref={containerRef} role="region" aria-label="Mapa de posições dos Promotores e dos PDVs. As mesmas informações estão nas tabelas abaixo do mapa." />
    <div className="gps-map-toolbar">
      <ul className="gps-legend" aria-label="Legenda do mapa">
        {mode === "live" ? <>
          <li><span className="gps-pin gps-pin-live is-fresh gps-legend-pin" aria-hidden="true">A</span>Promotor, posição atual (até 2 min)</li>
          <li><span className="gps-pin gps-pin-live is-stale gps-legend-pin" aria-hidden="true">A</span>Promotor, posição desatualizada</li>
        </> : <>
          <li><span className="gps-legend-dot" style={{ background: EVENT_COLORS.journey_start }} aria-hidden="true" />Início da Jornada</li>
          <li><span className="gps-legend-dot" style={{ background: EVENT_COLORS.journey_end }} aria-hidden="true" />Fim da Jornada</li>
          <li><span className="gps-legend-dot" style={{ background: EVENT_COLORS.visit_end }} aria-hidden="true" />Fim da Visita</li>
        </>}
        <li><span className="gps-pin gps-pin-pdv gps-legend-pin" aria-hidden="true" />PDV (coordenada cadastrada)</li>
        <li><span className="gps-legend-ring" aria-hidden="true" />Precisão da leitura</li>
        <li><span className="gps-legend-dash" aria-hidden="true" />Ligação com o PDV</li>
      </ul>
      <button className="ghost-button" type="button" onClick={fitToContent} disabled={!model.bounds}>Ajustar ao conteúdo</button>
    </div>
  </div>;
}
