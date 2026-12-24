import { useCallback, useEffect, useState } from "react";
import { Compass } from "lucide-react";
import { requestJson } from "./api-client";
import type { RouteCostSettings } from "./route-cost-settings";
import { RoutePlannerAnalysisPanel } from "./route-planner-analysis-panel";
import { RoutePlannerSummaryPanel } from "./route-planner-summary-panel";
import { RoutePlannerSettingsPanel, type RoutePlannerSettingsResponse } from "./route-planner-settings-panel";
import { RoutePlannerTransportPanel, type TransportListResponse } from "./route-planner-transport-panel";
import "./route-planner-screen.css";

const SETTINGS_URL = "/api/route-planner/settings";
const TRANSPORT_URL = "/api/route-planner/promoters";

/** Planejador de Rotas (ticket 32). Padrão de combustível da Empresa (ficha 01), análise de uma Rota (ficha 02), resumo do período (ficha 03), fora do caminho e ordem mais curta (ficha 04) e transporte de cada Promotor (ficha 08). */
export function RoutePlannerScreen() {
  const [record, setRecord] = useState<RoutePlannerSettingsResponse | null>(null);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  /** Sobe a cada cadastro salvo nesta tela: o resumo e a análise usam esses valores e precisam ser refeitos. */
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(async () => {
    try { setRecord(await requestJson<RoutePlannerSettingsResponse>(SETTINGS_URL)); setLoadError(""); }
    catch (cause) { setLoadError(cause instanceof Error ? cause.message : "Não foi possível ler os parâmetros do Planejador"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const [transport, setTransport] = useState<TransportListResponse | null>(null);
  const [transportError, setTransportError] = useState("");
  const [savingTransportId, setSavingTransportId] = useState<string | null>(null);
  const [savedTransport, setSavedTransport] = useState<string | null>(null);

  const loadTransport = useCallback(async () => {
    try { setTransport(await requestJson<TransportListResponse>(`${TRANSPORT_URL}/transport`)); setTransportError(""); }
    catch (cause) { setTransportError(cause instanceof Error ? cause.message : "Não foi possível ler o transporte dos Promotores"); }
  }, []);
  useEffect(() => { void loadTransport(); }, [loadTransport]);

  async function saveTransport(promoterId: string, body: Record<string, unknown>) {
    setSavingTransportId(promoterId); setTransportError("");
    try {
      await requestJson(`${TRANSPORT_URL}/${encodeURIComponent(promoterId)}/transport`, { method: "PUT", body: JSON.stringify(body) });
      setRefreshKey((key) => key + 1);
      await loadTransport();
      setSavedTransport(`${promoterId}#${Date.now()}`);
    } catch (cause) { setTransportError(cause instanceof Error ? cause.message : "Não foi possível salvar o transporte do Promotor"); }
    finally { setSavingTransportId(null); }
  }

  async function save(settings: RouteCostSettings) {
    setSaving(true); setSaveError(""); setSaved(false);
    try { await requestJson(SETTINGS_URL, { method: "PUT", body: JSON.stringify(settings) }); setSaved(true); setRefreshKey((key) => key + 1); await load(); }
    catch (cause) { setSaveError(cause instanceof Error ? cause.message : "Não foi possível salvar os parâmetros"); }
    finally { setSaving(false); }
  }

  return <section className="route-planner-page">
    <header className="route-planner-header"><span className="route-planner-icon"><Compass size={24} aria-hidden="true" /></span><div><p className="eyebrow">Indicadores</p><h1>Planejador de Rotas</h1>
      <p>Ajuda o Admin a ver se as Rotas fazem sentido: distância e custo de deslocamento estimados. Só estimativa, não muda Rota nem bloqueia nada; o Promotor não vê esta tela.</p></div></header>
    <RoutePlannerSummaryPanel refreshKey={refreshKey} />
    <RoutePlannerAnalysisPanel refreshKey={refreshKey} />
    {transport ? <RoutePlannerTransportPanel data={transport} error={transportError} savingId={savingTransportId} savedId={savedTransport} onSave={(promoterId, body) => { void saveTransport(promoterId, body); }} /> : transportError ? <p className="form-error" role="alert">{transportError} <button type="button" className="ghost-button compact-button" onClick={() => { void loadTransport(); }}>Tentar de novo</button></p> : null}
    {loadError ? <p className="form-error" role="alert">{loadError} <button type="button" className="ghost-button compact-button" onClick={() => { void load(); }}>Tentar de novo</button></p> : null}
    {record ? <RoutePlannerSettingsPanel key={record.updatedAt ?? "novo"} record={record} saving={saving} saved={saved} error={saveError} onSave={(settings) => { void save(settings); }} /> : loadError ? null : <p className="route-planner-help" role="status">Carregando...</p>}
  </section>;
}
