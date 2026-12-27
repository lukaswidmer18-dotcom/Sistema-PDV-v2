import { useEffect, useMemo, useState } from "react";
import { CalendarOff, CalendarRange, ChevronLeft, ChevronRight, Circle, Copy, Plus, Repeat, Route, Users } from "lucide-react";
import { requestJson as sharedRequestJson } from "./api-client";
import { RouteSuggestions } from "./route-suggestions";
import { RepetitionEditor } from "./repetition-editor";
import { DayOffPanel } from "./day-off-panel";
import { RouteCopyPanel } from "./route-copy-panel";
import "./day-off-panel.css";
import type { StopVisit } from "./route-stop-status";
import { buildBoard, moveStop, parseStoredRouteFilters, planStopAddition, routeStopOrder, type RouteFilters, openDays } from "./route-board-model";
import { usePersistedState } from "./use-persisted-state";
import { RouteKanban, type BoardDay } from "./route-board";
import { RouteAddStop } from "./route-add-stop";
import { changeStops } from "./route-stop-save";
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
const defaultFilters: RouteFilters = { promoterId: "", activeDays: Object.fromEntries(dayShort.map((_, index) => [String(index), true])) };

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> { return sharedRequestJson<T>(url, init); }
function dateKey(date: Date) { const y = date.getFullYear(); const m = String(date.getMonth() + 1).padStart(2, "0"); const d = String(date.getDate()).padStart(2, "0"); return `${y}-${m}-${d}`; }
function startOfWeek(date: Date) { const value = new Date(date.getFullYear(), date.getMonth(), date.getDate()); value.setDate(value.getDate() - value.getDay()); return value; }
function addDays(date: Date, amount: number) { const value = new Date(date); value.setDate(value.getDate() + amount); return value; }
function formatDay(date: Date) { return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); }
function formatWeek(start: Date) { return `Semana de ${formatDay(start)} a ${formatDay(addDays(start, 6))}`; }

function PageHeader() { return <section className="route-page-header"><span className="route-page-icon"><Route size={24} /></span><div><p className="eyebrow">Operação de campo</p><h1>Rotas de Visita</h1><p>Defina quais PDVs cada promotor visita em datas específicas.</p></div></section>; }
function StatusLegend() { return <section className="status-legend" aria-label="Status das paradas"><span className="eyebrow">Status das paradas</span><span className="legend-badge attended"><Circle size={9} fill="currentColor" />Atendido</span><span className="legend-badge working"><Circle size={9} fill="currentColor" />Em atendimento</span><span className="legend-badge missed"><Circle size={9} fill="currentColor" />Não atendido</span><span className="legend-badge pending"><Circle size={9} fill="currentColor" />Pendente</span><span className="legend-badge late"><Circle size={9} fill="currentColor" />Atrasado</span></section>; }
export function RoutesScreenDetailed({ userId }: { userId: string }) {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [filters, setFilters] = usePersistedState<RouteFilters>(userId, "rotas-admin", defaultFilters, parseStoredRouteFilters);
  const { activeDays } = filters;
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
  const [changingStops, setChangingStops] = useState(false);
  const [dayOffs, setDayOffs] = useState<DayOffMark[]>([]);
  const [repetitionStates, setRepetitionStates] = useState<Record<string, "generated" | "exception">>({});
  const [error, setError] = useState("");
  const { policy, saving: policySaving, error: policyError, change: changePolicy, retry: retryPolicy } = useRouteBuilderPolicy();
  /** Só depois que o servidor responde: o servidor recusa de qualquer jeito, a tela só não oferece o que não vai funcionar. */
  const canBuild = policy?.canBuild === true;
  const days = useMemo<DayInfo[]>(() => Array.from({ length: 7 }, (_, index) => { const date = addDays(weekStart, index); return { key: dateKey(date), short: dayShort[index], name: dayNames[index], date }; }), [weekStart]);
  const visibleDays = days.filter((_, index) => activeDays[String(index)]);
  const today = dateKey(new Date());
  const builderDays = openDays(visibleDays, today);
  const selectedBuilderDay = builderDays.some((day) => day.key === builderDay) ? builderDay : builderDays[0]?.key ?? "";

  /** `quiet`: recarrega por trás, sem esqueleto nem limpar a mensagem, para a tela não piscar depois de arrastar. */
  async function load({ quiet = false }: { quiet?: boolean } = {}) {
    if (!quiet) { setError(""); setLoading(true); }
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

  /** O Promotor lembrado só vale se ainda está na lista (saiu da Empresa, ou o Master trocou de Empresa). */
  const selectedPromoter = promoters.some((promoter) => promoter.id === filters.promoterId) ? filters.promoterId : "";
  const filteredRoutes = routes.filter((row) => !selectedPromoter || row.promoter_id === selectedPromoter);
  /** Uma entrada por Rota (Promotor e dia), com os PDVs ativos dela em ordem e os da Região do Promotor para incluir. */
  const summaries = useMemo(() => {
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
    return byRoute;
  }, [filteredRoutes, pdvs, promoters, repetitionStates]);
  const boardDays = visibleDays.map((day) => ({ key: day.key, short: day.short, name: day.name, date: formatDay(day.date) }));
  const lines = buildBoard({ rows: filteredRoutes, visits, today, dates: boardDays.map((day) => day.key), pdvs, promoters: promoters.filter((promoter) => !selectedPromoter || promoter.id === selectedPromoter) });
  const promoterFilter = promoters.find((promoter) => promoter.id === selectedPromoter);
  /** X de apagar, editar, histórico e voltar à Repetição de uma Rota. */
  function routeActions(routeId: string) {
    const route = summaries.get(routeId);
    if (!route) return null;
    return <RouteGroupActions route={route} canEdit={canBuild && route.routeDate >= today} onEdit={() => setEditing(route)} onHistory={() => setHistoryOf(route.id)} onDelete={() => setDeleting(route)} onBackToRepetition={route.routeDate > today ? () => { void backToRepetition(route); } : undefined} />;
  }
  function canReorder(routeId: string) {
    const route = summaries.get(routeId);
    return Boolean(route && canBuild && !changingStops && route.routeDate >= today && routeStopOrder(routes, routeId).length > 1);
  }
  /** Arrastar salva na hora: a tela já mostra a ordem nova e o servidor responde com a ordem que ficou. */
  async function reorderStops(routeId: string, draggedPdvId: string, targetPdvId: string) {
    const next = moveStop(routeStopOrder(routes, routeId), draggedPdvId, targetPdvId);
    if (!next) return;
    const date = summaries.get(routeId)?.routeDate;
    if (!date) return;
    setRoutes((current) => current.map((row) => row.id === routeId ? { ...row, order_index: next.indexOf(row.pdv_id) + 1 } : row));
    await saveStops(date, (rows) => {
      const pdvIds = moveStop(routeStopOrder(rows, routeId), draggedPdvId, targetPdvId);
      return pdvIds ? { method: "PUT", url: `/api/routes/${routeId}/stops`, body: { pdvIds } } : null;
    }, "Ordem da Rota salva. A mudança ficou no histórico.", "Não foi possível salvar a ordem");
  }
  async function addStop(promoterId: string, date: string, pdvId: string) {
    await saveStops(date, (rows) => planStopAddition(rows, { promoterId, date, pdvId }), "PDV adicionado à Rota.", "Não foi possível adicionar o PDV");
  }
  /** Salva sem piscar a tela e recarrega, dando certo ou não: o quadro mostra o que o servidor guardou. */
  async function saveStops(date: string, plan: Parameters<typeof changeStops>[2], success: string, fallback: string) {
    setChangingStops(true); setError(""); setNotice("");
    let failure = "";
    try {
      const saved = await changeStops(requestJson, date, plan);
      setNotice(saved ? [success, ...saved.warnings].join(" ") : "A Rota já tinha mudado. A tela foi atualizada.");
    } catch (requestError) { failure = requestError instanceof Error ? requestError.message : fallback; }
    try { await load({ quiet: true }); } catch (requestError) { failure ||= requestError instanceof Error ? requestError.message : "Erro ao carregar rotas"; }
    if (failure) setError(failure);
    setChangingStops(false);
  }
  /** Só de hoje em diante e para quem monta Rota; o servidor confere de novo. */
  function addStopFooter(day: BoardDay) {
    if (!canBuild || day.key < today) return null;
    return <RouteAddStop label={`${day.name}, ${day.date}`} date={day.key} promoters={promoterFilter ? [promoterFilter] : promoters} pdvs={pdvs} rows={routes} disabled={changingStops} onAdd={(promoterId, pdvId) => { void addStop(promoterId, day.key, pdvId); }} />;
  }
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
  return <div className="routes-page"><PageHeader /><section className="route-control-card"><label className="route-control-label"><Users size={16} />Promotor<select value={selectedPromoter} onChange={(event) => setFilters({ ...filters, promoterId: event.target.value })}><option value="">Visão Geral (todos os promotores)</option>{promoters.map((promoter) => <option key={promoter.id} value={promoter.id}>{promoter.username}</option>)}</select><small>O promotor só consegue iniciar visita em PDV que estiver na rota do dia atual.</small></label></section><RouteBuilderPolicyPanel policy={policy} saving={policySaving} error={policyError} onChange={(enabled) => { void changePolicy(enabled); }} onRetry={retryPolicy} /><section className="week-control-card"><div className="week-toolbar"><button className="square-button" type="button" disabled={changingStops} aria-label="Semana anterior" onClick={() => setWeekStart(addDays(weekStart, -7))}><ChevronLeft size={18} /></button><strong>{formatWeek(weekStart)}</strong><button className="square-button" type="button" disabled={changingStops} aria-label="Próxima semana" onClick={() => setWeekStart(addDays(weekStart, 7))}><ChevronRight size={18} /></button></div><div className="week-actions"><button className="ghost-button compact-button" type="button" disabled={changingStops} onClick={() => setWeekStart(startOfWeek(new Date()))}><CalendarRange size={15} />Semana atual</button>{canBuild ? <><button className="ghost-button compact-button" type="button" onClick={() => setShowCopy(true)}><Copy size={15} />Copiar Rota</button><button className="ghost-button compact-button" type="button" onClick={() => setShowRepetition(true)}><Repeat size={15} />Repetição</button><button className="ghost-button compact-button" type="button" onClick={() => setShowDayOff(true)}><CalendarOff size={15} />Dia sem Rota</button><button className="primary-button compact-button" type="button" onClick={() => setShowBuilder(!showBuilder)}><Plus size={15} />Nova rota</button></> : null}</div><div className="day-toggle-area"><span className="eyebrow">Dias com visita</span><div className="day-toggle-list">{days.map((day, index) => <button className={activeDays[String(index)] ? "day-toggle active" : "day-toggle"} key={day.key} type="button" aria-pressed={activeDays[String(index)]} onClick={() => setFilters({ ...filters, activeDays: { ...activeDays, [String(index)]: !activeDays[String(index)] } })}>{day.short}</button>)}</div><p>Esta rota vale somente para a semana selecionada. Use “Copiar Rota” para copiar a sequência; desmarcar um dia oculta a coluna.</p></div></section>{canBuild && showBuilder ? <form className="route-builder-card" onSubmit={createRoute}><div className="builder-heading"><div><p className="eyebrow">Nova parada</p><h2>Adicionar rota</h2></div><button className="modal-close" type="button" aria-label="Fechar" onClick={() => setShowBuilder(false)}>×</button></div><label>Promotor<select value={createPromoter} onChange={(event) => { setCreatePromoter(event.target.value); setNewPdvIds([]); }} required><option value="">Selecione</option>{promoters.map((promoter) => <option key={promoter.id} value={promoter.id}>{promoter.username}</option>)}</select></label><label>Dia<select name="routeDate" value={selectedBuilderDay} onChange={(event) => setBuilderDay(event.target.value)} required>{builderDays.length ? null : <option value="">Nenhum dia aberto nesta semana</option>}{builderDays.map((day) => <option key={day.key} value={day.key}>{day.name} · {formatDay(day.date)}</option>)}</select></label>{selectedBuilderDay ? <RouteSuggestions promoterId={createPromoter} routeDate={selectedBuilderDay} selected={newPdvIds} onAdd={(pdvId) => setNewPdvIds((current) => current.includes(pdvId) ? current : [...current, pdvId])} /> : null}<div className="builder-pdvs"><span className="eyebrow">PDVs da Região</span>{builderPdvs.map((pdv) => <label className="check-row" key={pdv.id}><input type="checkbox" checked={newPdvIds.includes(pdv.id)} onChange={(event) => setNewPdvIds(event.target.checked ? [...newPdvIds, pdv.id] : newPdvIds.filter((id) => id !== pdv.id))} />{pdv.name}<small>{pdv.clifor}</small></label>)}{builderPromoter && !builderPdvs.length ? <p>Nenhum PDV ativo nesta Região.</p> : null}</div><button className="primary-button" disabled={saving || !createPromoter || !selectedBuilderDay || !newPdvIds.length}>{saving ? "Salvando..." : "Salvar rota"}</button></form> : null}<StatusLegend />{loading ? <section className="routes-grid" aria-hidden="true">{boardDays.map((day) => <div className="route-day-skeleton" key={day.key}><span className="skeleton-line short" /><span className="skeleton-block" /><span className="skeleton-block" /></div>)}</section> : !boardDays.length ? <p className="route-board-empty">Marque ao menos um dia para ver as Rotas.</p> : !lines.length ? <p className="route-board-empty">Nenhum Promotor cadastrado.</p> : <RouteKanban days={boardDays} lines={lines} today={today} dayOffsOn={(date) => dayOffLabels(dayOffs, date, promoterFilter)} renderActions={routeActions} renderFooter={addStopFooter} canReorder={canReorder} onReorder={(routeId, dragged, target) => { void reorderStops(routeId, dragged, target); }} />}{deleting ? <RouteDeleteDialog route={deleting} onClose={() => setDeleting(null)} onDeleted={(message) => { setDeleting(null); setNotice(message); load().catch((requestError) => setError(requestError instanceof Error ? requestError.message : "Erro ao carregar rotas")); }} /> : null}{editing ? <RouteEditDialog route={editing} onClose={() => setEditing(null)} onSaved={(message) => { setEditing(null); setNotice(message); load().catch((requestError) => setError(requestError instanceof Error ? requestError.message : "Erro ao carregar rotas")); }} /> : null}{historyOf ? <RouteHistoryDialog routeId={historyOf} onClose={() => setHistoryOf(null)} /> : null}{notice ? <div className="success-banner" role="status">{notice}</div> : null}{error ? <div className="form-error" role="alert">{error}</div> : null}</div>;
}
