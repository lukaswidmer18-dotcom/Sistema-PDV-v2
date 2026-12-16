import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Lightbulb, RotateCcw, X } from "lucide-react";
import { requestJson } from "./api-client";
import { RouteSuggestions } from "./route-suggestions";
import { RepetitionCopyDialog } from "./repetition-copy-dialog";
import "./repetition-editor.css";

export type RepetitionPromoter = { id: string; username: string; region_id: string | null };
export type RepetitionPdv = { id: string; name: string; clifor: string; active: number; region_id: string | null };

type Entry = { pdvId: string; name: string; clifor: string; suspended: { reason: string; label: string } | null };
type UpcomingDay = { date: string; state: "none" | "pending" | "generated" | "exception" | "deleted"; routeId: string | null; pdvCount: number; currentCount: number; dayOff: boolean };
type View = {
  promoter: { id: string; name: string; regionId: string | null; active: boolean };
  canEdit: boolean;
  horizonDays: number;
  note: string;
  repetition: null | { cycleWeeks: number; startDate: string; grid: Entry[][][]; suspendedCount: number; updatedAt: string; updatedByName: string | null };
  upcoming: UpcomingDay[];
};
type SaveResult = { generation: { created: number; updated: number; exceptions: number; failed: number } };
type Grid = string[][][];

const DAY_NAMES = ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"];
const STATE_LABELS: Record<UpcomingDay["state"], string> = {
  none: "Sem Rota neste dia",
  pending: "Será criada",
  generated: "Da Repetição",
  exception: "Exceção: editada à mão",
  deleted: "Exceção: Rota apagada",
};
const DAY_MS = 86_400_000;

const emptyGrid = (weeks: number): Grid => Array.from({ length: weeks }, () => Array.from({ length: 7 }, () => [] as string[]));
const formatDate = (iso: string) => iso.split("-").reverse().join("/");
const localToday = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; };
const dayNumber = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / DAY_MS;
const weekdayIndex = (iso: string) => (new Date(dayNumber(iso) * DAY_MS).getUTCDay() + 6) % 7;
const isoOf = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** Primeira data, de amanhã em diante, que cai na semana e no dia pedidos do ciclo. Só serve de data de referência para a sugestão pela Frequência. */
function referenceDate(startDate: string, cycleWeeks: number, week: number, weekday: number): string {
  const firstMonday = dayNumber(startDate) - weekdayIndex(startDate);
  const tomorrow = dayNumber(localToday()) + 1;
  for (let offset = 0; offset < cycleWeeks * 7 + 7; offset += 1) {
    const day = tomorrow + offset;
    if (day >= dayNumber(startDate) && Math.floor((day - firstMonday) / 7) % cycleWeeks === week && weekdayIndex(isoOf(day)) === weekday) return isoOf(day);
  }
  return isoOf(tomorrow);
}

function gridOf(view: View): { cycleWeeks: number; startDate: string; grid: Grid } {
  if (!view.repetition) return { cycleWeeks: 1, startDate: localToday(), grid: emptyGrid(1) };
  return { cycleWeeks: view.repetition.cycleWeeks, startDate: view.repetition.startDate, grid: view.repetition.grid.map((week) => week.map((day) => day.map((entry) => entry.pdvId))) };
}

/**
 * Editor da Repetição de um Promotor (rotas-nota-e-importacao/02): ciclo de 1 a 4 semanas, data de início e a lista ordenada de PDVs de cada dia.
 * O servidor cria as Rotas reais ao salvar; entrada suspensa (PDV desativado ou fora da Região) fica na grade, marcada, e a geração a pula.
 */
export function RepetitionEditor({ promoters, pdvs, onClose, onChanged }: { promoters: RepetitionPromoter[]; pdvs: RepetitionPdv[]; onClose: () => void; onChanged: (message: string) => void }) {
  const [promoterId, setPromoterId] = useState(promoters[0]?.id ?? "");
  const [view, setView] = useState<View | null>(null);
  const [cycleWeeks, setCycleWeeks] = useState(1);
  const [startDate, setStartDate] = useState(localToday());
  const [grid, setGrid] = useState<Grid>(emptyGrid(1));
  const [week, setWeek] = useState(0);
  const [suggestDay, setSuggestDay] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const promoter = promoters.find((item) => item.id === promoterId);
  const names = useMemo(() => {
    const map = new Map(pdvs.map((pdv) => [pdv.id, { name: pdv.name, clifor: pdv.clifor }]));
    for (const entry of view?.repetition?.grid.flat(2) ?? []) map.set(entry.pdvId, { name: entry.name, clifor: entry.clifor });
    return map;
  }, [pdvs, view]);
  const suspended = useMemo(() => new Map((view?.repetition?.grid.flat(2) ?? []).filter((entry) => entry.suspended).map((entry) => [entry.pdvId, entry.suspended?.label ?? ""])), [view]);
  const regionPdvs = pdvs.filter((pdv) => pdv.active && pdv.region_id === promoter?.region_id);
  const canEdit = view?.canEdit ?? false;
  const dirty = useMemo(() => {
    if (!view) return false;
    const saved = gridOf(view);
    return !view.repetition || JSON.stringify(saved) !== JSON.stringify({ cycleWeeks, startDate, grid });
  }, [view, cycleWeeks, startDate, grid]);

  function apply(next: View) {
    const draft = gridOf(next);
    setView(next); setCycleWeeks(draft.cycleWeeks); setStartDate(draft.startDate); setGrid(draft.grid); setWeek(0); setSuggestDay(null);
  }

  /** `isCurrent` descarta a resposta de um Promotor que já não está selecionado (GET atrasado não pode sobrescrever a tela). */
  async function load(id: string, isCurrent: () => boolean = () => true) {
    setLoading(true); setError("");
    try {
      const next = await requestJson<View>(`/api/repetitions/${id}`);
      if (isCurrent()) apply(next);
    } catch (cause) {
      if (isCurrent()) { setView(null); setError(cause instanceof Error ? cause.message : "Não foi possível carregar a Repetição"); }
    } finally { if (isCurrent()) setLoading(false); }
  }
  useEffect(() => {
    if (!promoterId) return undefined;
    let live = true;
    void load(promoterId, () => live);
    return () => { live = false; };
  }, [promoterId]);

  /** Troca de Promotor esconde a grade na hora: o Salvar não pode gravar a grade de um Promotor em outro. */
  function selectPromoter(id: string) {
    setView(null); setMessage(""); setError("");
    setPromoterId(id);
  }

  /** Recarrega só a lista de próximos dias, sem descartar o rascunho da grade. */
  async function refreshUpcoming(id: string) {
    const next = await requestJson<View>(`/api/repetitions/${id}`);
    setView((current) => current && next.promoter.id === current.promoter.id ? { ...current, upcoming: next.upcoming } : current);
  }

  const setDay = (day: number, update: (list: string[]) => string[]) => setGrid((current) => current.map((weekRows, weekIndex) => weekIndex === week ? weekRows.map((list, index) => index === day ? update(list) : list) : weekRows));
  const move = (day: number, index: number, delta: number) => setDay(day, (list) => {
    const target = index + delta;
    if (target < 0 || target >= list.length) return list;
    const next = [...list];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  });
  function changeCycle(weeks: number) {
    setCycleWeeks(weeks);
    setGrid((current) => Array.from({ length: weeks }, (_, index) => current[index] ?? Array.from({ length: 7 }, () => [] as string[])));
    setWeek((current) => Math.min(current, weeks - 1));
  }

  async function save() {
    setSaving(true); setError(""); setMessage("");
    try {
      const result = await requestJson<SaveResult>(`/api/repetitions/${promoterId}`, { method: "PUT", body: JSON.stringify({ cycleWeeks, startDate, grid }) });
      const { created, updated, exceptions, failed } = result.generation;
      const text = `Repetição salva. Rotas criadas: ${created}. Refeitas: ${updated}. Exceções mantidas: ${exceptions}.${failed ? ` Houve ${failed} falha(s); salve de novo para conferir.` : ""}`;
      setMessage(text); onChanged(text);
      await load(promoterId);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar a Repetição"); }
    finally { setSaving(false); }
  }

  async function restore(day: UpcomingDay) {
    if (!day.routeId) return;
    setError(""); setMessage("");
    try {
      await requestJson(`/api/routes/${day.routeId}/back-to-repetition`, { method: "POST", body: JSON.stringify({}) });
      const text = `A Rota de ${formatDate(day.date)} voltou à Repetição.`;
      setMessage(text); onChanged(text);
      await refreshUpcoming(promoterId);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível voltar à Repetição"); }
  }

  return <section className="repetition-editor" aria-label="Repetição de Rotas">
    <header className="repetition-head">
      <div><p className="eyebrow">Rotas automáticas</p><h2>Repetição de Rotas</h2>
        <p>Monte um ciclo de 1 a 4 semanas, de segunda a domingo. O sistema cria as Rotas de amanhã até {view?.horizonDays ?? 14} dias à frente; a Rota de hoje nunca é criada nem refeita. Rota que você editar à mão vira exceção e não é sobrescrita.</p></div>
      <button className="ghost-button compact-button" type="button" onClick={onClose}>Voltar às Rotas</button>
    </header>
    {view ? <p className="repetition-note" role="note">{view.note}</p> : null}
    <div className="repetition-controls">
      <label>Promotor<select value={promoterId} onChange={(event) => selectPromoter(event.target.value)} disabled={saving}>{promoters.map((item) => <option key={item.id} value={item.id}>{item.username}</option>)}</select></label>
      <label>Ciclo<select value={cycleWeeks} onChange={(event) => changeCycle(Number(event.target.value))} disabled={saving || !canEdit}>{[1, 2, 3, 4].map((weeks) => <option key={weeks} value={weeks}>{weeks} {weeks === 1 ? "semana" : "semanas"}</option>)}</select></label>
      <label>Início do ciclo<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} disabled={saving || !canEdit} /></label>
    </div>
    {view && !view.promoter.active ? <p className="form-error" role="alert">Este Promotor está inativo: ele não recebe Rota automática.</p> : null}
    {view && view.promoter.active && !view.promoter.regionId ? <p className="form-error" role="alert">Este Promotor está sem Região: ele não recebe Rota automática.</p> : null}
    {view?.repetition?.suspendedCount ? <p className="repetition-suspended-note" role="status">{view.repetition.suspendedCount} entrada(s) suspensa(s): a grade as guarda, mas a geração as pula até o PDV ou o Promotor voltar ao normal.</p> : null}
    {loading ? <p>Carregando...</p> : null}
    {view ? <>
      <div className="repetition-weeks" role="tablist" aria-label="Semanas do ciclo">{grid.map((_, index) => <button key={index} type="button" role="tab" aria-selected={index === week} className={index === week ? "day-toggle active" : "day-toggle"} onClick={() => { setWeek(index); setSuggestDay(null); }}>Semana {index + 1}</button>)}</div>
      <div className="repetition-grid">
        {(grid[week] ?? []).map((list, day) => {
          const free = regionPdvs.filter((pdv) => !list.includes(pdv.id));
          return <article className="repetition-day" key={day}>
            <header><strong>{DAY_NAMES[day]}</strong><small>{list.length} PDV{list.length === 1 ? "" : "s"}</small></header>
            <ol>{list.map((id, index) => <li key={id} className={suspended.has(id) ? "is-suspended" : undefined}>
              <span className="repetition-pdv"><b>{names.get(id)?.name ?? "PDV fora da lista"}</b>{suspended.has(id) ? <small>Suspenso: {suspended.get(id)}</small> : <small>{names.get(id)?.clifor}</small>}</span>
              {canEdit ? <span className="repetition-pdv-buttons">
                <button type="button" className="square-button" aria-label={`Subir ${names.get(id)?.name ?? "PDV"} na ${DAY_NAMES[day]}`} onClick={() => move(day, index, -1)} disabled={index === 0}><ArrowUp size={14} /></button>
                <button type="button" className="square-button" aria-label={`Descer ${names.get(id)?.name ?? "PDV"} na ${DAY_NAMES[day]}`} onClick={() => move(day, index, 1)} disabled={index === list.length - 1}><ArrowDown size={14} /></button>
                <button type="button" className="square-button" aria-label={`Retirar ${names.get(id)?.name ?? "PDV"} da ${DAY_NAMES[day]}`} onClick={() => setDay(day, (current) => current.filter((item) => item !== id))}><X size={14} /></button>
              </span> : null}
            </li>)}</ol>
            {canEdit ? <div className="repetition-add">
              <select aria-label={`Incluir PDV na ${DAY_NAMES[day]}`} value="" onChange={(event) => { if (event.target.value) setDay(day, (current) => [...current, event.target.value]); }} disabled={!free.length}>
                <option value="">{free.length ? "Incluir PDV" : "Sem PDV a incluir"}</option>
                {free.map((pdv) => <option key={pdv.id} value={pdv.id}>{pdv.name} · {pdv.clifor}</option>)}
              </select>
              <button type="button" className="icon-text-button" aria-pressed={suggestDay === day} onClick={() => setSuggestDay(suggestDay === day ? null : day)}><Lightbulb size={13} />Sugestões</button>
            </div> : null}
          </article>;
        })}
      </div>
      {canEdit && suggestDay !== null ? <RouteSuggestions promoterId={promoterId} routeDate={referenceDate(startDate, cycleWeeks, week, suggestDay)} selected={grid[week]?.[suggestDay] ?? []} onAdd={(pdvId) => setDay(suggestDay, (current) => current.includes(pdvId) ? current : [...current, pdvId])} /> : null}
      {message ? <div className="success-banner" role="status">{message}</div> : null}
      {error ? <div className="form-error" role="alert">{error}</div> : null}
      {canEdit ? <div className="repetition-actions">
        <button className="ghost-button" type="button" onClick={() => setCopying(true)} disabled={saving || !view.repetition}><Copy size={15} />Copiar para outro Promotor</button>
        <button className="primary-button" type="button" onClick={save} disabled={saving || !dirty || !view.promoter.active || !view.promoter.regionId}>{saving ? "Salvando..." : "Salvar Repetição"}</button>
      </div> : null}
      {view.repetition ? <p className="repetition-trail">Último salvamento em {view.repetition.updatedAt.slice(0, 16).replace("T", " ")}{view.repetition.updatedByName ? ` por ${view.repetition.updatedByName}` : ""}.</p> : null}
      {view.upcoming.length ? <section className="repetition-upcoming" aria-label="Próximos dias">
        <h3>Próximos {view.horizonDays} dias</h3>
        <ul>{view.upcoming.map((day) => <li key={day.date}>
          <span>{formatDate(day.date)}</span><span className={`repetition-state state-${day.dayOff ? "none" : day.state}`}>{day.dayOff ? "Dia sem Rota" : STATE_LABELS[day.state]}</span>
          <small>{day.state === "none" || day.dayOff ? "" : `${day.pdvCount} PDV${day.pdvCount === 1 ? "" : "s"} pela grade`}</small>
          {canEdit && !day.dayOff && (day.state === "exception" || day.state === "deleted") ? <button type="button" className="icon-text-button" onClick={() => restore(day)} aria-label={`Voltar a Rota de ${formatDate(day.date)} à Repetição`}><RotateCcw size={13} />Voltar à repetição</button> : null}
        </li>)}</ul>
      </section> : null}
    </> : null}
    {copying && view?.repetition ? <RepetitionCopyDialog fromPromoterId={promoterId} fromName={promoter?.username ?? ""} promoters={promoters.filter((item) => item.id !== promoterId)} onClose={() => setCopying(false)} onCopied={(text) => { setCopying(false); setMessage(text); onChanged(text); }} /> : null}
  </section>;
}
