import { useCallback, useEffect, useState } from "react";
import { Compass } from "lucide-react";
import { requestJson } from "./api-client";
import type { RouteCostSettings } from "./route-cost-settings";
import { RoutePlannerSettingsPanel, type RoutePlannerSettingsResponse } from "./route-planner-settings-panel";
import "./route-planner-screen.css";

const SETTINGS_URL = "/api/route-planner/settings";

/** Planejador de Rotas (ticket 32). Nesta primeira fatia só os parâmetros de combustível; a análise de Rotas entra nas fichas 02 a 04. */
export function RoutePlannerScreen() {
  const [record, setRecord] = useState<RoutePlannerSettingsResponse | null>(null);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    try { setRecord(await requestJson<RoutePlannerSettingsResponse>(SETTINGS_URL)); setLoadError(""); }
    catch (cause) { setLoadError(cause instanceof Error ? cause.message : "Não foi possível ler os parâmetros do Planejador"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save(settings: RouteCostSettings) {
    setSaving(true); setSaveError(""); setSaved(false);
    try { await requestJson(SETTINGS_URL, { method: "PUT", body: JSON.stringify(settings) }); setSaved(true); await load(); }
    catch (cause) { setSaveError(cause instanceof Error ? cause.message : "Não foi possível salvar os parâmetros"); }
    finally { setSaving(false); }
  }

  return <section className="route-planner-page">
    <header className="route-planner-header"><span className="route-planner-icon"><Compass size={24} aria-hidden="true" /></span><div><p className="eyebrow">Indicadores</p><h1>Planejador de Rotas</h1>
      <p>Ajuda o Admin a ver se as Rotas fazem sentido: distância e combustível estimados. Só estimativa, não muda Rota nem bloqueia nada; o Promotor não vê esta tela.</p></div></header>
    {loadError ? <p className="form-error" role="alert">{loadError} <button type="button" className="ghost-button compact-button" onClick={() => { void load(); }}>Tentar de novo</button></p> : null}
    {record ? <RoutePlannerSettingsPanel key={record.updatedAt ?? "novo"} record={record} saving={saving} saved={saved} error={saveError} onSave={(settings) => { void save(settings); }} /> : loadError ? null : <p className="route-planner-help" role="status">Carregando...</p>}
  </section>;
}
