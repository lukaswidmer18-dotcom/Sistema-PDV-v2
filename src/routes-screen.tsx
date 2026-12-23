import { memo, useEffect, useMemo, useState } from "react";
import { CalendarOff, CalendarRange, ChevronLeft, ChevronRight, Circle, Copy, MapPin, Plus, Repeat, Route, Store, Users } from "lucide-react";
import { requestJson as sharedRequestJson } from "./api-client";
import { RouteSuggestions } from "./route-suggestions";
import { RepetitionEditor } from "./repetition-editor";
import { DayOffPanel } from "./day-off-panel";
import { RouteCopyPanel } from "./route-copy-panel";
import "./day-off-panel.css";
import { routeStopIsLate, routeStopStatus, type StopVisit } from "./route-stop-status";
import { RouteDeleteDialog, RouteEditDialog, RouteGroupActions, RouteHistoryDialog, type RouteSummary } from "./route-revision-panel";
import { RouteBuilderPolicyPanel, useRouteBuilderPolicy } from "./route-builder-policy-panel";

type Pdv = { id: string; name: string; clifor: string; address: string; city: string; state: string; active: number; region_id: string | null };
type Promoter = { id: string; username: string; role: string; region_id: string | null };
type RouteRow = { id: string; route_stop_id?: string; route_date: string; promoter_id: string; promoter_name: string; pdv_id: string; pdv_name: string; clifor: string; order_index: number };
type Visit = StopVisit;
type DayInfo = { key: string; short: string; name: string; date: Date };
type DayOffMark = { id: string; scope: "promoter" | "region"; targetId: string | null; targetName: string | null; regionId: string | null; startDate: string; endDate: string; reason: string | null };

/** Rótulos de Dia sem Rota que valem em `date`: do Promotor escolhido (ou da Região dele) ou, na visão geral, todos. */
function dayOffLabels(marks: DayOffMark[], date: string, promoter: Promoter | undefined): string[] {
  return marks
    .filter((mark) => date >= mark.startDate && date <= mark.endDate)
    .filter((mark) => !promoter || (mark.scope === "promoter" ? mark.targetId === promoter.id : mark.targetId === promoter.region_id))
    .map((mark) => `Dia sem Rota${promoter ? "" : `: ${mark.targetName ?? ""}`}${mark.reason ? ` (${mark.reason})` : ""}`);
}

const dayNames = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const dayShort = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> { return sharedRequestJson<T>(url, init); }
function dateKey(date: Date) { const y = date.getFullYear(); const m = String(date.getMonth() + 1).padStart(2, "0"); const d = String(date.getDate()).padStart(2, "0"); return `${y}-${m}-${d}`; }
function startOfWeek(date: Date) { const value = new Date(date.getFullYear(), date.getMonth(), date.getDate()); value.setDate(value.getDate() - value.getDay()); return value; }
function addDays(date: Date, amount: number) { const value = new Date(date); value.setDate(value.getDate() + amount); return value; }
function formatDay(date: Date) { return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); }
function formatWeek(start: Date) { return `Semana de ${formatDay(start)} a ${formatDay(addDays(start, 6))}`; }

function PageHeader() { return <section className="route-page-header"><span className="route-page-icon"><Route size={24} /></span><div><p className="eyebrow">Operação de campo</p><h1>Rotas de Visita</h1><p>Defina quais PDVs cada promotor visita em datas específicas.</p></div></section>; }
function StatusLegend() { return <section className="status-legend" aria-label="Status das paradas"><span className="eyebrow">Status das paradas</span><span className="legend-badge attended"><Circle size={9} fill="currentColor" />Atendido</span><span className="legend-badge working"><Circle size={9} fill="currentColor" />Em atendimento</span><span className="legend-badge missed"><Circle size={9} fill="currentColor" />Não atendido</span><span className="legend-badge pending"><Circle size={9} fill="currentColor" />Pendente</span><span className="legend-badge late"><Circle size={9} fill="currentColor" />Atrasado</span></section>; }
const RouteStopCard = memo(function RouteStopCard({ row, status, late }: { row: RouteRow; status: string; late: boolean }) { const thirdParty = row.promoter_name.toLocaleLowerCase().includes("terceir"); return <article className={`route-stop-card stop-${status.toLocaleLowerCase().replaceAll(" ", "-")}`}><div className="stop-topline"><span className="stop-order">{row.order_index}</span><span className="stop-clifor">Clifor {row.clifor}</span></div><h3>{row.pdv_name}</h3><div className="stop-address"><MapPin size={14} /><span>{row.pdv_name}{row.clifor ? ` · ${row.clifor}` : ""}</span></div><p className="stop-promoter"><Users size={14} />{row.promoter_name}</p><div className="stop-badges">{thirdParty ? <span className="mini-badge">Terceiro</span> : null}<span className="mini-badge status-mini">{status}</span>{late ? <span className="mini-badge late-mini">Atrasado</span> : null}</div></article>; });
const DayColumn = memo(function DayColumn({ day, rows, visits, today, groups, dayOffs, canBuild, onEdit, onHistory, onDelete, onBackToRepetition }: { day: DayInfo; dayOffs: string[]; canBuild: boolean; rows: RouteRow[]; visits: Visit[]; today: string; groups: RouteSummary[]; onEdit: (route: RouteSummary) => void; onHistory: (route: RouteSummary) => void; onDelete: (route: RouteSummary) => void; onBackToRepetition: (route: RouteSummary) => void }) { return <article className={`route-day-column ${day.key === today ? "is-today" : ""}`}><header className="route-day-header"><div><strong>{day.short}</strong><span>{formatDay(day.date)}</span><small>{day.name}</small></div>{day.key === today ? <span className="today-badge">Hoje</span> : null}</header>{dayOffs.map((label, index) => <p className="day-off-chip" key={`${index}-${label}`}><CalendarOff size={13} />{label}</p>)}{groups.map((group) => <RouteGroupActions key={group.id} route={group} canEdit={canBuild && day.key >= today} onEdit={() => onEdit(group)} onHistory={() => onHistory(group)} onDelete={() => onDelete(group)} onBackToRepetition={day.key > today ? () => onBackToRepetition(group) : undefined} />)}<div className="route-stop-list">{rows.length ? rows.sort((a, b) => a.order_index - b.order_index).map((row) => <RouteStopCard key={`${row.id}-${row.pdv_id}`} row={row} status={routeStopStatus(row, visits)} late={routeStopIsLate(row, visits, today)} />) : <div className="route-empty"><Circle size={14} /><span>{dayOffs.length ? "Dia sem Rota" : "Sem PDV nesse dia"}</span></div>}</div></article>; });

export function RoutesScreenDetailed() {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [activeDays, setActiveDays] = useState<Record<string, boolean>>(() => Object.fromEntries(dayShort.map((_, index) => [String(index), true])));
  const [selectedPromoter, setSelectedPromoter] = useState("");
  const [createPromoter, setCreatePromoter] = useState("");
  const [promoters, setPromoters] = useState<Promoter[]>([]);
  const [pdvs, setPdvs] = useState<Pdv[]>([]);
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [newPdvIds, setNewPdvIds] = useState<string[]>([]);
  const [showBuilder, setShowBuilder] = useState(false);
  const [builderDay, setBuilderDay] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<RouteSummary | null>(null);
  const [historyOf, setHistoryOf] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<RouteSummary | null>(null);
  const [showRepetition, setShowRepetition] = useState(false);
  const [showDayOff, setShowDayOff] = useState(false);
  const [showCopy, setShowCopy] = useState(false);
  const [dayOffs, setDayOffs] = useState<DayOffMark[]>([]);
  const [repetitionStates, setRepetitionStates] = useState<Record<string, "generated" | "exception">>({});
  const [error, setError] = useState("");
  const { policy, saving: policySaving, error: policyError, change: changePolicy, retry: retryPolicy } = useRouteBuilderPolicy();
  /** Só depois que o servidor responde: o servidor recusa de qualquer jeito, a tela só não oferece o que não vai funcionar. */
  const canBuild = policy?.canBuild === true;
  const days = useMemo<DayInfo[]>(() => Array.from({ length: 7 }, (_, index) => { const date = addDays(weekStart, index); return { key: dateKey(date), short: dayShort[index], name: dayNames[index], date }; }), [weekStart]);
  const visibleDays = days.filter((_, index) => activeDays[String(index)]);
  const today = dateKey(new Date());
  const selectedBuilderDay = visibleDays.some((day) => day.key === builderDay) ? builderDay : visibleDays[0]?.key ?? "";

  async function load() {
    setError("");
    setLoading(true);
    try {
    const [promoterData, pdvData, visitData, routeData, repetitionData, dayOffData] = await Promise.all([
      requestJson<{ promoters: Promoter[] }>("/api/promoters"),
      requestJson<{ pdvs: Pdv[] }>("/api/pdvs"),
      requestJson<{ visits: Visit[] }>("/api/visits"),
      requestJson<{ routes: RouteRow[] }>(`/api/routes?from=${days[0].key}&to=${days[6].key}`),
      requestJson<{ states: Record<string, "generated" | "exception"> }>(`/api/repetition-route-states?from=${days[0].key}&to=${days[6].key}`),
      requestJson<{ dayOffs: DayOffMark[] }>(`/api/day-offs?from=${days[0].key}&to=${days[6].key}`),
    ]);
    setPromoters(promoterData.promoters); setPdvs(pdvData.pdvs); setVisits(visitData.visits); setRoutes(routeData.routes); setRepetitionStates(repetitionData.states); setDayOffs(dayOffData.dayOffs);
    if (!createPromoter && promoterData.promoters[0]) setCreatePromoter(promoterData.promoters[0].id);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load().catch((requestError) => setError(requestError instanceof Error ? requestError.message : "Erro ao carregar rotas")); }, [weekStart]);

  const filteredRoutes = routes.filter((row) => !selectedPromoter || row.promoter_id === selectedPromoter);
  const routesByDay = useMemo(() => {
    const grouped = new Map<string, RouteRow[]>();
    for (const route of filteredRoutes) {
      const rows = grouped.get(route.route_date);
      if (rows) rows.push(route);
      else grouped.set(route.route_date, [route]);
    }
    return grouped;
  }, [filteredRoutes]);
  /** Uma entrada por Rota (Promotor e dia), com os PDVs ativos dela em ordem e os da Região do Promotor para incluir. */
  const groupsByDay = useMemo(() => {
    const activePdvs = new Map(pdvs.filter((pdv) => pdv.active).map((pdv) => [pdv.id, pdv]));
    const byRoute = new Map<string, RouteSummary>();
    for (const row of [...filteredRoutes].sort((a, b) => a.order_index - b.order_index)) {
      let group = byRoute.get(row.id);
      if (!group) {
        const regionId = promoters.find((promoter) => promoter.id === row.promoter_id)?.region_id;
        group = { id: row.id, promoterName: row.promoter_name, routeDate: row.route_date, pdvIds: [], regionPdvs: pdvs.filter((pdv) => pdv.active && pdv.region_id === regionId).map((pdv) => ({ id: pdv.id, name: pdv.name, clifor: pdv.clifor })), repetition: repetitionStates[row.id] };
        byRoute.set(row.id, group);
      }
      if (activePdvs.has(row.pdv_id)) group.pdvIds.push(row.pdv_id);
    }
    const grouped = new Map<string, RouteSummary[]>();
    for (const group of byRoute.values()) grouped.set(group.routeDate, [...(grouped.get(group.routeDate) ?? []), group]);
    return grouped;
  }, [filteredRoutes, pdvs, promoters, repetitionStates]);
  const builderPromoter = promoters.find((promoter) => promoter.id === createPromoter);
  const builderPdvs = pdvs.filter((pdv) => pdv.active && pdv.region_id === builderPromoter?.region_id);
  async function createRoute(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); const day = days.find((item) => item.key === (event.currentTarget.elements.namedItem("routeDate") as HTMLInputElement)?.value);
    try { await requestJson("/api/routes", { method: "POST", body: JSON.stringify({ promoterId: createPromoter, routeDate: day?.key, pdvIds: newPdvIds }) }); setNewPdvIds([]); setShowBuilder(false); setNotice("Rota salva com sucesso."); await load(); } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Erro ao salvar rota"); } finally { setSaving(false); }
  }
  async function backToRepetition(route: RouteSummary) {
    setError(""); setNotice("");
    try {
      await requestJson(`/api/routes/${route.id}/back-to-repetition`, { method: "POST", body: JSON.stringify({}) });
      setNotice(`A Rota de ${route.promoterName} voltou à Repetição.`);
      await load();
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Não foi possível voltar à Repetição"); }
  }
  if (showCopy) return <div className="routes-page"><RouteCopyPanel promoters={promoters} initialPromoterId={selectedPromoter} initialDate={dateKey(weekStart)} onClose={() => { setShowCopy(false); load().catch((requestError) => setError(requestError instanceof Error ? requestError.message : "Erro ao carregar rotas")); }} onChanged={setNotice} /></div>;
  if (showDayOff) return <div className="routes-page"><DayOffPanel promoters={promoters} onClose={() => { setShowDayOff(false); load().catch((requestError) => setError(requestError instanceof Error ? requestError.message : "Erro ao carregar rotas")); }} onChanged={setNotice} /></div>;
  if (showRepetition) return <div className="routes-page"><RepetitionEditor promoters={promoters} pdvs={pdvs} onClose={() => { setShowRepetition(false); load().catch((requestError) => setError(requestError instanceof Error ? requestError.message : "Erro ao carregar rotas")); }} onChanged={setNotice} /></div>;
  return <div className="routes-page"><PageHeader /><section className="route-control-card"><label className="route-control-label"><Users size={16} />Promotor<select value={selectedPromoter} onChange={(event) => setSelectedPromoter(event.target.value)}><option value="">Visão Geral (todos os promotores)</option>{promoters.map((promoter) => <option key={promoter.id} value={promoter.id}>{promoter.username}</option>)}</select><small>O promotor só consegue iniciar visita em PDV que estiver na rota do dia atual.</small></label></section><RouteBuilderPolicyPanel policy={policy} saving={policySaving} error={policyError} onChange={(enabled) => { void changePolicy(enabled); }} onRetry={retryPolicy} /><section className="week-control-card"><div className="week-toolbar"><button className="square-button" type="button" aria-label="Semana anterior" onClick={() => setWeekStart(addDays(weekStart, -7))}><ChevronLeft size={18} /></button><strong>{formatWeek(weekStart)}</strong><button className="square-button" type="button" aria-label="Próxima semana" onClick={() => setWeekStart(addDays(weekStart, 7))}><ChevronRight size={18} /></button></div><div className="week-actions"><button className="ghost-button compact-button" type="button" onClick={() => setWeekStart(startOfWeek(new Date()))}><CalendarRange size={15} />Semana atual</button>{canBuild ? <><button className="ghost-button compact-button" type="button" onClick={() => setShowCopy(true)}><Copy size={15} />Copiar Rota</button><button className="ghost-button compact-button" type="button" onClick={() => setShowRepetition(true)}><Repeat size={15} />Repetição</button><button className="ghost-button compact-button" type="button" onClick={() => setShowDayOff(true)}><CalendarOff size={15} />Dia sem Rota</button><button className="primary-button compact-button" type="button" onClick={() => setShowBuilder(!showBuilder)}><Plus size={15} />Nova rota</button></> : null}</div><div className="day-toggle-area"><span className="eyebrow">Dias com visita</span><div className="day-toggle-list">{days.map((day, index) => <button className={activeDays[String(index)] ? "day-toggle active" : "day-toggle"} key={day.key} type="button" aria-pressed={activeDays[String(index)]} onClick={() => setActiveDays({ ...activeDays, [String(index)]: !activeDays[String(index)] })}>{day.short}</button>)}</div><p>Esta rota vale somente para a semana selecionada. Use “Copiar Rota” para copiar a sequência; desmarcar um dia oculta a coluna.</p></div></section>{canBuild && showBuilder ? <form className="route-builder-card" onSubmit={createRoute}><div className="builder-heading"><div><p className="eyebrow">Nova parada</p><h2>Adicionar rota</h2></div><button className="modal-close" type="button" aria-label="Fechar" onClick={() => setShowBuilder(false)}>×</button></div><label>Promotor<select value={createPromoter} onChange={(event) => { setCreatePromoter(event.target.value); setNewPdvIds([]); }} required><option value="">Selecione</option>{promoters.map((promoter) => <option key={promoter.id} value={promoter.id}>{promoter.username}</option>)}</select></label><label>Dia<select name="routeDate" value={selectedBuilderDay} onChange={(event) => setBuilderDay(event.target.value)} required>{visibleDays.map((day) => <option key={day.key} value={day.key}>{day.name} · {formatDay(day.date)}</option>)}</select></label><RouteSuggestions promoterId={createPromoter} routeDate={selectedBuilderDay} selected={newPdvIds} onAdd={(pdvId) => setNewPdvIds((current) => current.includes(pdvId) ? current : [...current, pdvId])} /><div className="builder-pdvs"><span className="eyebrow">PDVs da Região</span>{builderPdvs.map((pdv) => <label className="check-row" key={pdv.id}><input type="checkbox" checked={newPdvIds.includes(pdv.id)} onChange={(event) => setNewPdvIds(event.target.checked ? [...newPdvIds, pdv.id] : newPdvIds.filter((id) => id !== pdv.id))} />{pdv.name}<small>{pdv.clifor}</small></label>)}{builderPromoter && !builderPdvs.length ? <p>Nenhum PDV ativo nesta Região.</p> : null}</div><button className="primary-button" disabled={saving || !createPromoter || !newPdvIds.length}>{saving ? "Salvando..." : "Salvar rota"}</button></form> : null}<StatusLegend /><section className="routes-grid" aria-label="Grade semanal">{loading ? days.filter((_, index) => activeDays[String(index)]).map((day) => <div className="route-day-skeleton" key={day.key} aria-hidden="true"><span className="skeleton-line short"/><span className="skeleton-block"/><span className="skeleton-block"/></div>) : visibleDays.map((day) => <DayColumn key={day.key} day={day} dayOffs={dayOffLabels(dayOffs, day.key, promoters.find((item) => item.id === selectedPromoter))} rows={routesByDay.get(day.key) ?? []} visits={visits} today={today} groups={groupsByDay.get(day.key) ?? []} onEdit={setEditing} onHistory={(group) => setHistoryOf(group.id)} canBuild={canBuild} onDelete={setDeleting} onBackToRepetition={backToRepetition} />)}</section>{deleting ? <RouteDeleteDialog route={deleting} onClose={() => setDeleting(null)} onDeleted={(message) => { setDeleting(null); setNotice(message); load().catch((requestError) => setError(requestError instanceof Error ? requestError.message : "Erro ao carregar rotas")); }} /> : null}{editing ? <RouteEditDialog route={editing} onClose={() => setEditing(null)} onSaved={(message) => { setEditing(null); setNotice(message); load().catch((requestError) => setError(requestError instanceof Error ? requestError.message : "Erro ao carregar rotas")); }} /> : null}{historyOf ? <RouteHistoryDialog routeId={historyOf} onClose={() => setHistoryOf(null)} /> : null}{notice ? <div className="success-banner" role="status">{notice}</div> : null}{error ? <div className="form-error" role="alert">{error}</div> : null}</div>;
}
