import { useState } from "react";
import { Copy, X } from "lucide-react";
import { requestJson } from "./api-client";
import "./repetition-editor.css";
import "./route-copy-panel.css";

export type CopyPromoter = { id: string; username: string; region_id: string | null };
type Mode = "day" | "week";
type Summary = {
  sourcePromoterName: string; targetPromoterName: string;
  created: Array<{ routeId: string; routeDate: string; sourceDate: string; pdvCount: number }>;
  skipped: Array<{ code: string; message: string }>;
  warnings: Array<{ code: string; message: string }>;
};

const MAX_TARGETS = 12;
const MAX_WEEKS = 8;
const DAY_MS = 86_400_000;
const addDays = (key: string, amount: number) => new Date(Date.parse(`${key}T00:00:00Z`) + amount * DAY_MS).toISOString().slice(0, 10);
const isDateKey = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const formatDate = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}`;

/**
 * Copiar Rota (rotas-nota-e-importacao/04): o Admin escolhe a origem (um dia ou uma semana de um Promotor), as datas de destino e o Promotor
 * de destino. A cópia roda no servidor, de uma vez, e o resumo diz o que foi criado, o que foi pulado e por quê, e o que ficou de fora.
 */
export function RouteCopyPanel({ promoters, initialPromoterId, initialDate, onClose, onChanged }: { promoters: CopyPromoter[]; initialPromoterId: string; initialDate: string; onClose: () => void; onChanged: (message: string) => void }) {
  const [mode, setMode] = useState<Mode>("week");
  const [sourceId, setSourceId] = useState(initialPromoterId || promoters[0]?.id || "");
  const [targetId, setTargetId] = useState(initialPromoterId || promoters[0]?.id || "");
  const [startDate, setStartDate] = useState(initialDate);
  const [weeks, setWeeks] = useState(1);
  const [dates, setDates] = useState<string[]>([]);
  const [pending, setPending] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);

  // Data de origem apagada ou inválida (campo limpo no navegador) não pode quebrar a tela: sem data boa não há destino e o botão fica desligado.
  const validStart = isDateKey(startDate);
  const targetStarts = mode === "week" ? (validStart ? Array.from({ length: weeks }, (_, index) => addDays(startDate, 7 * (index + 1))) : []) : dates;
  const canCopy = Boolean(sourceId && targetId && validStart && targetStarts.length);

  function addDate() {
    if (!pending || dates.includes(pending) || dates.length >= MAX_TARGETS) return;
    setDates([...dates, pending].sort()); setPending(""); setSummary(null);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setSummary(null);
    try {
      const result = await requestJson<Summary>("/api/routes/copy", { method: "POST", body: JSON.stringify({
        promoterId: sourceId, startDate, endDate: mode === "week" ? addDays(startDate, 6) : startDate, targetPromoterId: targetId, targetStartDates: targetStarts,
      }) });
      setSummary(result);
      // Faixa de sucesso só quando alguma Rota foi criada; senão o resumo já diz, em texto, que nada foi criado e por quê.
      if (result.created.length) onChanged(`Cópia concluída: ${result.created.length} Rota(s) criada(s), ${result.skipped.length} pulada(s).`);
    } catch (cause) { setError(`${cause instanceof Error ? cause.message : "Não foi possível copiar a Rota"}. Se a resposta se perdeu, algumas Rotas podem ter sido criadas: confira a grade antes de copiar de novo`); }
    finally { setBusy(false); }
  }

  const promoterSelect = (value: string, change: (id: string) => void) => <select value={value} disabled={busy} onChange={(event) => { change(event.target.value); setSummary(null); }}>{promoters.map((item) => <option key={item.id} value={item.id}>{item.username}</option>)}</select>;

  return <section className="repetition-editor route-copy-panel" aria-label="Copiar Rota">
    <header className="repetition-head">
      <div><p className="eyebrow">Reaproveitar uma Rota boa</p><h2>Copiar Rota</h2>
        <p>Copia as entradas e a ordem de um dia ou de uma semana para outras datas e/ou outro Promotor. Só se copia para hoje em diante. Destino que já tem PDVs, PDV desativado ou de outra Região e dia de Dia sem Rota ficam de fora, e o resumo diz cada um.</p></div>
      <button className="ghost-button compact-button" type="button" onClick={onClose} disabled={busy}>Voltar às Rotas</button>
    </header>

    <form className="route-copy-form" onSubmit={submit}>
      <div className="repetition-weeks" role="group" aria-label="O que copiar">
        <button type="button" aria-pressed={mode === "week"} disabled={busy} className={mode === "week" ? "day-toggle active" : "day-toggle"} onClick={() => { setMode("week"); setSummary(null); }}>Uma semana</button>
        <button type="button" aria-pressed={mode === "day"} disabled={busy} className={mode === "day" ? "day-toggle active" : "day-toggle"} onClick={() => { setMode("day"); setSummary(null); }}>Um dia</button>
      </div>
      <div className="repetition-controls">
        <label>Copiar a Rota de{promoterSelect(sourceId, setSourceId)}</label>
        <label>{mode === "week" ? "Semana que começa em" : "Dia"}<input type="date" value={startDate} disabled={busy} onChange={(event) => { setStartDate(event.target.value); setSummary(null); }} required /></label>
        <label>Para o Promotor{promoterSelect(targetId, setTargetId)}</label>
      </div>

      {mode === "week"
        ? <label className="route-copy-weeks">Para as próximas
          <select value={weeks} disabled={busy} onChange={(event) => { setWeeks(Number(event.target.value)); setSummary(null); }}>{Array.from({ length: MAX_WEEKS }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1} semana{index ? "s" : ""}</option>)}</select>
          <small>{validStart ? `Primeiro destino: semana de ${formatDate(addDays(startDate, 7))}` : ""}</small></label>
        : <div className="route-copy-dates">
          <label>Copiar para o dia<input type="date" value={pending} disabled={busy} onChange={(event) => setPending(event.target.value)} /></label>
          <button className="ghost-button compact-button" type="button" onClick={addDate} disabled={busy || !pending || dates.length >= MAX_TARGETS}>Adicionar data</button>
          {dates.length ? <ul aria-label="Datas de destino">{dates.map((date) => <li key={date}>{formatDate(date)}
            <button type="button" className="icon-text-button" disabled={busy} aria-label={`Tirar ${formatDate(date)}`} onClick={() => { setDates(dates.filter((item) => item !== date)); setSummary(null); }}><X size={14} /></button></li>)}</ul>
            : <small>Adicione até {MAX_TARGETS} datas.</small>}
        </div>}

      <div className="repetition-actions"><button className="primary-button" type="submit" disabled={busy || !canCopy}><Copy size={15} />{busy ? "Copiando..." : "Copiar"}</button></div>
    </form>

    {error ? <div className="form-error" role="alert">{error}</div> : null}

    <div role="status" aria-live="polite">{summary ? <section className="route-copy-summary" aria-label="Resumo da cópia">
      <h3>Resumo</h3>
      <p>De <strong>{summary.sourcePromoterName}</strong> para <strong>{summary.targetPromoterName}</strong>: <strong>{summary.created.length}</strong> Rota(s) criada(s), <strong>{summary.skipped.length}</strong> pulada(s).{summary.created.length ? "" : " Nenhuma Rota foi criada: veja abaixo o motivo de cada data."}</p>
      {summary.created.length ? <ul className="route-copy-created">{summary.created.map((item) => <li key={item.routeId}><span>{formatDate(item.routeDate)}</span><strong>{item.pdvCount} PDV{item.pdvCount === 1 ? "" : "s"}</strong><small>copiada de {formatDate(item.sourceDate)}</small></li>)}</ul> : null}
      {summary.skipped.length ? <><h4>Puladas</h4><ul className="route-copy-issues">{summary.skipped.map((item, index) => <li key={`${index}-${item.message}`}>{item.message}</li>)}</ul></> : null}
      {summary.warnings.length ? <><h4>Avisos</h4><ul className="route-copy-issues">{summary.warnings.map((item, index) => <li key={`${index}-${item.message}`}>{item.message}</li>)}</ul></> : null}
    </section> : null}</div>
  </section>;
}
