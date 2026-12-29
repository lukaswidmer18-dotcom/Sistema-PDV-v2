import { useEffect, useState, type FormEvent } from "react";
import { AlarmClock } from "lucide-react";
import { requestJson } from "./api-client";
import { ExportButtons } from "./export-buttons";
import "./overdue-screen.css";

type PdvClass = "A" | "B" | "C";
type ClassCounts = Record<PdvClass, { active: number; overdue: number }>;
type Settings = Record<PdvClass, number>;
type OverdueItem = {
  id: string; name: string; clifor: string; pdvClass: PdvClass; regionName: string | null;
  lastCompletedDate: string | null; neverVisited: boolean; anchorDate: string; daysSince: number; limit: number; overdueDays: number; status: string;
};
type OverdueReport = { items: OverdueItem[]; total: number; page: number; pageSize: number; activeTotal: number; overdueTotal: number; counts: ClassCounts };
type Summary = { active: number; overdue: number; overduePercent: number | null; counts: ClassCounts };
type SettingsResponse = { settings: Settings; custom: boolean; canEdit: boolean };
type Option = { id: string; name: string };

const CLASSES: PdvClass[] = ["A", "B", "C"];
const formatDay = (value: string | null) => (value ? value.split("-").reverse().join("/") : "—");
const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 1000) / 10}%`.replace(".", ",") : "—");

function ClassCards({ counts }: { counts: ClassCounts }) {
  return <div className="overdue-class-cards">{CLASSES.map((pdvClass) => <article className="overdue-class-card" key={pdvClass}>
    <span className={`overdue-class-badge class-${pdvClass}`}>Classe {pdvClass}</span>
    <strong>{counts[pdvClass].overdue}</strong>
    <small>em atraso de {counts[pdvClass].active} ativos ({percent(counts[pdvClass].overdue, counts[pdvClass].active)})</small>
  </article>)}</div>;
}

function FrequencySettings({ data, onSaved }: { data: SettingsResponse; onSaved: () => void }) {
  const [draft, setDraft] = useState<Record<PdvClass, string>>({ A: String(data.settings.A), B: String(data.settings.B), C: String(data.settings.C) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault(); setError(""); setSaved(false);
    const values = { A: Number(draft.A), B: Number(draft.B), C: Number(draft.C) };
    if (CLASSES.some((pdvClass) => !Number.isInteger(values[pdvClass]) || values[pdvClass] < 1 || values[pdvClass] > 365)) { setError("Informe dias inteiros entre 1 e 365 para cada Classe."); return; }
    setBusy(true);
    try { await requestJson("/api/frequency/settings", { method: "PUT", body: JSON.stringify(values) }); setSaved(true); onSaved(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar a Frequência"); }
    finally { setBusy(false); }
  }
  return <section className="overdue-panel" aria-labelledby="frequency-settings-title">
    <div className="overdue-panel-head"><div><p className="eyebrow">Configuração da Empresa</p><h2 id="frequency-settings-title">Frequência de visita por Classe</h2></div></div>
    <p className="overdue-help">Intervalo máximo, em dias corridos, entre Visitas completas de um PDV. {data.custom ? "Valores ajustados pela Empresa." : "Valores padrão do sistema (ponto de partida); ajuste conforme a operação."}</p>
    <form className="overdue-settings" onSubmit={save}>
      {CLASSES.map((pdvClass) => <label key={pdvClass}>Classe {pdvClass} (dias)
        <input type="number" min={1} max={365} step={1} inputMode="numeric" value={draft[pdvClass]} disabled={!data.canEdit || busy} onChange={(event) => setDraft({ ...draft, [pdvClass]: event.target.value })} />
      </label>)}
      {data.canEdit ? <button className="primary-button" type="submit" disabled={busy}>{busy ? "Salvando..." : "Salvar Frequência"}</button> : <p className="overdue-help">Somente o Admin ajusta esta tabela.</p>}
    </form>
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    {saved ? <p className="success-banner" role="status">Frequência salva. O relatório já usa os novos intervalos.</p> : null}
  </section>;
}

function OverdueTable({ items }: { items: OverdueItem[] }) {
  return <div className="overdue-table-wrap"><table><thead><tr><th>PDV</th><th>Região</th><th>Classe</th><th>Última Visita completa</th><th>Dias desde</th><th>Intervalo</th><th>Atraso</th></tr></thead>
    <tbody>{items.map((item) => <tr key={item.id}>
      <td data-label="PDV"><strong>{item.name}</strong><small>Clifor {item.clifor}</small></td>
      <td data-label="Região">{item.regionName ?? "—"}</td>
      <td data-label="Classe"><span className={`overdue-class-badge class-${item.pdvClass}`}>{item.pdvClass}</span></td>
      <td data-label="Última Visita completa">{item.neverVisited ? <><span className="overdue-never">Nunca visitado</span><small>contado desde {formatDay(item.anchorDate)}</small></> : formatDay(item.lastCompletedDate)}</td>
      <td data-label="Dias desde">{item.daysSince}</td>
      <td data-label="Intervalo">{item.limit} dias</td>
      <td data-label="Atraso"><span className="overdue-days">+{item.overdueDays} dias</span></td>
    </tr>)}</tbody></table></div>;
}

export function OverdueScreen({ aggregateOnly, canEdit }: { aggregateOnly: boolean; canEdit: boolean }) {
  const [report, setReport] = useState<OverdueReport | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [regions, setRegions] = useState<Option[]>([]);
  const [promoters, setPromoters] = useState<Option[]>([]);
  const [filters, setFilters] = useState({ regionId: "", pdvClass: "", promoterId: "" });
  const [page, setPage] = useState(1);
  /** Filtros da lista que está na tela (não os que ainda estão no formulário): é o que a exportação leva. */
  const [shownQuery, setShownQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadReport(nextFilters = filters, nextPage = page) {
    setLoading(true); setError("");
    try {
      if (aggregateOnly) { setSummary(await requestJson<Summary>("/api/frequency/summary")); return; }
      const query = new URLSearchParams({ page: String(nextPage) });
      for (const [key, value] of Object.entries(nextFilters)) if (value) query.set(key, value);
      setReport(await requestJson<OverdueReport>(`/api/frequency/overdue?${query}`));
      setShownQuery(query.toString());
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível carregar o relatório"); }
    finally { setLoading(false); }
  }
  async function loadSettings() {
    if (aggregateOnly) return;
    try { setSettings(await requestJson<SettingsResponse>("/api/frequency/settings")); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível carregar a Frequência"); }
  }
  useEffect(() => {
    void loadReport({ regionId: "", pdvClass: "", promoterId: "" }, 1); void loadSettings();
    if (canEdit) {
      requestJson<{ regions: Array<{ id: string; name: string; active: number }> }>("/api/regions").then((data) => setRegions(data.regions.filter((region) => region.active))).catch(() => setRegions([]));
      requestJson<{ promoters: Array<{ id: string; username: string }> }>("/api/promoters").then((data) => setPromoters(data.promoters.map((promoter) => ({ id: promoter.id, name: promoter.username })))).catch(() => setPromoters([]));
    }
  }, []);

  function apply(event: FormEvent) { event.preventDefault(); setPage(1); void loadReport(filters, 1); }
  function goTo(nextPage: number) { setPage(nextPage); void loadReport(filters, nextPage); }
  const pages = report ? Math.max(1, Math.ceil(report.total / report.pageSize)) : 1;
  const counts = aggregateOnly ? summary?.counts : report?.counts;
  const overdue = aggregateOnly ? summary?.overdue : report?.overdueTotal;
  const active = aggregateOnly ? summary?.active : report?.activeTotal;

  return <section className="overdue-page">
    <header className="overdue-header"><span className="overdue-icon"><AlarmClock size={24} aria-hidden="true" /></span><div><p className="eyebrow">Indicadores</p><h1>PDVs em atraso</h1>
      <p>PDVs ativos que passaram do intervalo de Frequência sem Visita completa. Não muda nota nem bloqueia nada; o Promotor não vê esta lista.</p></div></header>
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    {loading && !counts ? <div className="overdue-skeleton" aria-label="Carregando"><span /><span /><span /></div> : null}
    {counts && active !== undefined && overdue !== undefined ? <>
      <div className="overdue-totals"><article className="overdue-total"><span>PDVs em atraso</span><strong>{overdue}</strong><small>{percent(overdue, active)} dos {active} PDVs ativos</small></article></div>
      <ClassCards counts={counts} />
    </> : null}
    {aggregateOnly ? <><p className="overdue-help">A Diretoria vê só os números por Classe, sem lista de PDVs.</p>{summary ? <ExportButtons report="overdue_classes" query="" /> : null}</> : <>
      <form className="overdue-filters" onSubmit={apply} aria-label="Filtros do relatório">
        {canEdit ? <label>Região<select value={filters.regionId} onChange={(event) => setFilters({ ...filters, regionId: event.target.value })}><option value="">Todas</option>{regions.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}</select></label> : null}
        <label>Classe<select value={filters.pdvClass} onChange={(event) => setFilters({ ...filters, pdvClass: event.target.value })}><option value="">Todas</option>{CLASSES.map((pdvClass) => <option key={pdvClass} value={pdvClass}>Classe {pdvClass}</option>)}</select></label>
        {canEdit ? <label>Promotor<select value={filters.promoterId} onChange={(event) => setFilters({ ...filters, promoterId: event.target.value })}><option value="">Todos</option>{promoters.map((promoter) => <option key={promoter.id} value={promoter.id}>{promoter.name}</option>)}</select></label> : null}
        <button className="primary-button" type="submit" disabled={loading}>Aplicar filtros</button>
      </form>
      {canEdit ? <p className="overdue-help">O filtro de Promotor mostra os PDVs que ele visitou por último ou que estão nas Rotas dele de hoje em diante.</p> : null}
      <section className="overdue-panel" aria-live="polite">
        <div className="overdue-panel-head"><div><p className="eyebrow">Do mais atrasado ao menos atrasado</p><h2>Lista de PDVs</h2></div>{report ? <><small>{report.total} {report.total === 1 ? "PDV" : "PDVs"}</small><ExportButtons report="overdue" query={shownQuery} disabled={loading || !report.total} /></> : null}</div>
        {report && report.items.length ? <OverdueTable items={report.items} /> : null}
        {report && !report.items.length ? <p className="overdue-empty">{report.activeTotal ? "Nenhum PDV em atraso com estes filtros. Bom sinal." : "Nenhum PDV ativo com estes filtros."}</p> : null}
        {report && pages > 1 ? <div className="overdue-pager"><button className="ghost-button compact-button" type="button" disabled={page <= 1 || loading} onClick={() => goTo(page - 1)}>Anterior</button><span>Página {page} de {pages}</span><button className="ghost-button compact-button" type="button" disabled={page >= pages || loading} onClick={() => goTo(page + 1)}>Próxima</button></div> : null}
      </section>
      <p className="overdue-help">Contagem: dias corridos desde a última Visita completa (qualquer Promotor, dentro ou fora da Rota; incompleta e anulada não contam). PDV nunca visitado conta desde o cadastro; PDV reativado conta desde a reativação. Usa a Classe de hoje.</p>
      {settings ? <FrequencySettings data={settings} onSaved={() => { void loadSettings(); void loadReport(); }} /> : null}
    </>}
  </section>;
}
