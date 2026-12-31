import { Component, Suspense, lazy, useMemo, useState, type ReactNode } from "react";
import { MapPin, RefreshCw } from "lucide-react";
import "./gps-screen.css";
import { GpsAccessLog } from "./gps-access-log";
import { GpsFilterBar } from "./gps-filter-bar";
import { buildMapModel, formatEventTime, type MapModel } from "./gps-points";
import type { TileHealth } from "./gps-map-config";
import { defaultFilterState, fitKeyOf, validateFilterRange, type GpsFilterState, type GpsView } from "./gps-screen-model";
import { GPS_PAGE_SIZE, HISTORY_COLUMNS, HistoryTable, LIVE_COLUMNS, LiveTable } from "./gps-tables";
import { useColumnView } from "./use-column-view";
import { useGpsData, useGpsDirectories } from "./gps-use-data";
import { useCompanySwitches } from "./use-company-switches";

// Leaflet entra num bloco próprio: só baixa quando esta tela abre, e a tela (filtros e tabelas) funciona mesmo se o bloco falhar.
const GpsMap = lazy(() => import("./gps-map").then((module) => ({ default: module.GpsMap })));

const VIEWS: GpsView[] = ["Ao vivo", "Histórico"];

class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <p className="gps-notice is-warning" role="alert">Não foi possível carregar o mapa. As posições continuam nas tabelas abaixo. Recarregue a página para tentar de novo.</p>
      : this.props.children;
  }
}

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function summaryText(view: GpsView, model: MapModel): string {
  const subject = view === "Ao vivo" ? pluralize(model.live.length, "Promotor", "Promotores") : pluralize(model.evidence.length, "posição registrada", "posições registradas");
  const pins = model.pdvs.length ? ` · ${pluralize(model.pdvs.length, "PDV", "PDVs")} no mapa` : "";
  return `${subject}${pins}`;
}

export function GpsScreen() {
  const [view, setView] = useState<GpsView>("Ao vivo");
  const [filters, setFilters] = useState<GpsFilterState>(() => defaultFilterState(new Date()));
  const [tileHealth, setTileHealth] = useState<TileHealth>("unknown");
  const [focus, setFocus] = useState<{ id: string; nonce: number } | null>(null);
  const switches = useCompanySwitches();

  const rangeError = view === "Histórico" ? validateFilterRange(filters) : null;
  const directories = useGpsDirectories(filters.showPdvs);
  const { data, refresh, settled } = useGpsData(view, filters, rangeError !== null);

  const model = useMemo(() => buildMapModel({
    mode: view === "Ao vivo" ? "live" : "history", live: data.live, history: data.history, pdvs: directories.pdvs, showPdvs: filters.showPdvs,
    promoterId: filters.promoterId || null, regionId: filters.regionId || null, now: data.updatedAt ?? Date.now(),
  }), [view, data.live, data.history, data.updatedAt, directories.pdvs, filters.showPdvs, filters.promoterId, filters.regionId]);

  // O filtro por coluna mora aqui: sobrevive à atualização de 15 s, ao "Atualizar" e à troca de aba. O mapa não muda com ele.
  const liveTable = useColumnView(model.live, LIVE_COLUMNS, GPS_PAGE_SIZE);
  const historyTable = useColumnView(model.evidence, HISTORY_COLUMNS, GPS_PAGE_SIZE);
  const hasPoints = view === "Ao vivo" ? model.live.length > 0 : model.evidence.length > 0;
  const showEmpty = !data.loading && !data.error && !hasPoints && !rangeError;
  const locate = (id: string) => setFocus({ id, nonce: Date.now() });
  const change = (changes: Partial<GpsFilterState>) => setFilters((current) => ({ ...current, ...changes }));

  return <section className="panel data-panel gps-screen">
    <div className="panel-heading"><div className="panel-title"><span className="page-icon"><MapPin size={18} /></span><div><p className="eyebrow">Operação de campo</p><h2>Monitoramento GPS</h2></div></div>
      <button className="ghost-button gps-refresh" type="button" onClick={refresh} disabled={rangeError !== null}><RefreshCw size={15} aria-hidden="true" /> Atualizar</button></div>

    <div className="auth-tabs gps-tabs" role="tablist" aria-label="Tipo de consulta">{VIEWS.map((item) =>
      <button className={view === item ? "auth-tab active" : "auth-tab"} type="button" role="tab" aria-selected={view === item} key={item} onClick={() => { setView(item); setFocus(null); }}>{item}</button>)}</div>

    <p className="lede compact">{view === "Ao vivo"
      ? "Última posição recebida de cada Jornada aberta, com o PDV da Visita em andamento. O PWA envia a cada 30 segundos com a tela aberta; o navegador pode limitar a localização em segundo plano. A tela atualiza a cada 15 segundos enquanto esta aba está visível."
      : "Posições registradas no início e no fim da Jornada e no fim da Visita, no período escolhido (até 90 dias). As datas seguem o dia local da Região de cada Promotor."}</p>

    <GpsFilterBar view={view} filters={filters} promoters={directories.promoters} regions={directories.regions} rangeError={rangeError} onChange={change} />

    <div className="gps-status" aria-live="polite">
      <span>{data.loading ? "Carregando posições…" : summaryText(view, model)}</span>
      {data.updatedAt ? <span>Atualizado às {formatEventTime(new Date(data.updatedAt).toISOString(), null)}</span> : null}
    </div>
    {data.error ? <p className="gps-notice is-error" role="alert">{data.error} <button className="link-button" type="button" onClick={refresh}>Tentar de novo</button></p> : null}
    {directories.error ? <p className="gps-notice is-warning" role="status">{directories.error}. Os filtros e os pinos de PDV podem estar incompletos.</p> : null}
    {data.truncated ? <p className="gps-notice is-warning" role="status">Resultado cortado no limite de {view === "Ao vivo" ? "Promotores" : "posições"} por consulta. Refine o período, o Promotor ou a Região para ver o restante.</p> : null}
    {switches && !switches.location ? <p className="gps-notice is-warning" role="status">A localização está desligada para esta Empresa: o app não envia posição e o painel não mostra posições, mesmo as já guardadas. Quem liga é o Master.</p> : null}
    {switches && switches.location && !switches.thirdPartyMap ? <p className="gps-notice" role="status">O mapa de fundo de terceiro está desligado para esta Empresa: os pontos aparecem sobre fundo em branco, sem buscar nada fora do sistema.</p> : null}
    {tileHealth === "failing" ? <p className="gps-notice is-warning" role="status">Não foi possível carregar o mapa de fundo (OpenStreetMap). Os pontos continuam sobre o fundo em branco e todas as posições estão nas tabelas abaixo.</p> : null}
    {model.skippedWithoutCoordinates ? <p className="gps-notice" role="status">{pluralize(model.skippedWithoutCoordinates, "registro sem coordenada válida não aparece", "registros sem coordenada válida não aparecem")} no mapa.</p> : null}
    {filters.showPdvs && model.pdvsWithoutCoordinates ? <p className="gps-notice" role="status">{pluralize(model.pdvsWithoutCoordinates, "PDV ativo está sem coordenada e não aparece", "PDVs ativos estão sem coordenada e não aparecem")} no mapa. Cadastre a coordenada em PDVs.</p> : null}
    {model.truncatedPdvs ? <p className="gps-notice" role="status">O mapa mostra {model.pdvs.length} pinos de PDV; {model.truncatedPdvs} ficaram de fora. Filtre por Região para ver todos.</p> : null}

    <div className={`gps-map-area${data.loading ? " is-loading" : ""}`} aria-busy={data.loading}>
      <MapBoundary>
        <Suspense fallback={<div className="screen-skeleton" aria-label="Carregando mapa"><span className="skeleton-block large" /></div>}>
          {switches ? <GpsMap model={model} mode={view === "Ao vivo" ? "live" : "history"} fitKey={fitKeyOf(view, filters)} settled={settled} focus={focus} onTileHealth={setTileHealth} thirdPartyTiles={switches.thirdPartyMap} /> : <div className="screen-skeleton" aria-label="Carregando mapa"><span className="skeleton-block large" /></div>}
        </Suspense>
      </MapBoundary>
      {showEmpty ? <p className="gps-empty" role="status">{view === "Ao vivo"
        ? "Nenhum Promotor enviando localização agora. A posição aparece quando uma Jornada está aberta e o navegador consegue obtê-la."
        : "Nenhuma posição registrada neste período e filtro. Inícios e fins de Jornada e fins de Visita aparecem aqui quando têm coordenada."}</p> : null}
    </div>

    <section className="gps-tables" aria-labelledby="gps-tables-title">
      <h3 id="gps-tables-title">Posições em tabela</h3>
      {view === "Ao vivo" ? (model.live.length ? <LiveTable table={liveTable} onLocate={locate} /> : null) : (model.evidence.length ? <HistoryTable table={historyTable} onLocate={locate} /> : null)}
      {!hasPoints ? <p className="gps-empty-row">{data.loading ? "Carregando…" : "Sem posições para mostrar."}</p> : null}
    </section>

    <GpsAccessLog refreshKey={data.loads} />

    <p className="form-note gps-privacy">O mapa de fundo vem do OpenStreetMap: o servidor de mapas recebe o IP deste navegador e a área exibida, não o nome nem as coordenadas dos Promotores como dado. Cada consulta de posição individual é registrada no Registro de acessos acima.</p>
  </section>;
}
