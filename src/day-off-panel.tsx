import { useEffect, useRef, useState } from "react";
import { CalendarOff } from "lucide-react";
import { requestJson } from "./api-client";
import "./repetition-editor.css";
import "./day-off-panel.css";

export type DayOffPromoter = { id: string; username: string; region_id: string | null };
type Region = { id: string; name: string; active: number };
type Scope = "promoter" | "region";
type AffectedRoute = { routeId: string; promoterName: string; routeDate: string; pdvCount: number; visits: { completed: number; inProgress: number } };
type Preview = { target: { scope: Scope; id: string; name: string }; startDate: string; endDate: string; routes: AffectedRoute[]; coverage: string };
type PreviewShown = Preview & { sent: ReturnType<typeof buildBody> };
type DayOff = { id: string; scope: Scope; targetName: string | null; startDate: string; endDate: string; reason: string | null; createdByName: string; createdAt: string; partiallyRemoved: boolean };
type RemovalResult = { regeneration: { promoters: number; created: number; updated: number; failed: number; deferred: number } };

const LIST_DAYS = 90;
type BodyFields = { scope: Scope; startDate: string; endDate: string; reason: string; promoterId: string; regionId: string };
function buildBody(fields: BodyFields, confirm: boolean) {
  return { scope: fields.scope, startDate: fields.startDate, endDate: fields.endDate || fields.startDate, reason: fields.reason.trim() || undefined, confirm,
    ...(fields.scope === "promoter" ? { promoterId: fields.promoterId } : { regionId: fields.regionId }) };
}
const toKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const shiftDays = (date: Date, amount: number) => { const next = new Date(date); next.setDate(next.getDate() + amount); return next; };
const formatDate = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}`;
const formatPeriod = (start: string, end: string) => start === end ? formatDate(start) : `${formatDate(start)} a ${formatDate(end)}`;

/**
 * Dia sem Rota (rotas-nota-e-importacao/03): o Admin marca um Promotor ou uma Região por período, vê as Rotas já criadas que ficam sem
 * entradas e confirma. Nada grava antes da confirmação. As marcas em vigor aparecem abaixo e podem ser removidas de hoje em diante.
 */
export function DayOffPanel({ promoters, onClose, onChanged }: { promoters: DayOffPromoter[]; onClose: () => void; onChanged: (message: string) => void }) {
  const [scope, setScope] = useState<Scope>("promoter");
  const [promoterId, setPromoterId] = useState(promoters[0]?.id ?? "");
  const [regions, setRegions] = useState<Region[]>([]);
  const [regionId, setRegionId] = useState("");
  const [startDate, setStartDate] = useState(() => toKey(new Date()));
  const [endDate, setEndDate] = useState(() => toKey(new Date()));
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<PreviewShown | null>(null);
  const [busy, setBusy] = useState(false);
  const [marks, setMarks] = useState<DayOff[]>([]);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const previewHeading = useRef<HTMLHeadingElement>(null);

  async function loadMarks() {
    const from = toKey(new Date());
    const data = await requestJson<{ dayOffs: DayOff[] }>(`/api/day-offs?from=${from}&to=${toKey(shiftDays(new Date(), LIST_DAYS))}`);
    setMarks(data.dayOffs);
  }
  /** A marca ou a remoção já deu certo: falha só na lista não pode parecer falha da operação (o Admin tentaria de novo e marcaria duas vezes). */
  async function refreshMarks() {
    try { await loadMarks(); }
    catch { setError("Gravado, mas não foi possível atualizar a lista. Recarregue a tela antes de marcar de novo"); }
  }
  useEffect(() => {
    let live = true;
    Promise.all([requestJson<{ regions: Region[] }>("/api/regions"), requestJson<{ dayOffs: DayOff[] }>(`/api/day-offs?from=${toKey(new Date())}&to=${toKey(shiftDays(new Date(), LIST_DAYS))}`)])
      .then(([regionData, markData]) => {
        if (!live) return;
        const active = regionData.regions.filter((region) => region.active);
        setRegions(active); setRegionId((current) => current || active[0]?.id || ""); setMarks(markData.dayOffs);
      })
      .catch((cause) => { if (live) setError(cause instanceof Error ? cause.message : "Não foi possível carregar os Dias sem Rota"); });
    return () => { live = false; };
  }, []);

  // Quando a lista de confirmação aparece, o foco vai para ela: quem usa teclado ou leitor de tela cai direto no que precisa conferir.
  useEffect(() => { if (preview) previewHeading.current?.focus(); }, [preview]);

  const body = (confirm: boolean) => buildBody({ scope, startDate, endDate, reason, promoterId, regionId }, confirm);
  const hasTarget = scope === "promoter" ? Boolean(promoterId) : Boolean(regionId);

  function changeScope(next: Scope) { setScope(next); setPreview(null); setError(""); }
  function edit(update: () => void) { update(); setPreview(null); setError(""); setMessage(""); }

  async function showPreview(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    // O que foi conferido é o que se confirma: o corpo enviado fica com a lista, e o formulário não muda enquanto a resposta não chega.
    const sent = body(false);
    try { setPreview({ ...(await requestJson<Preview>("/api/day-offs/preview", { method: "POST", body: JSON.stringify(sent) })), sent }); }
    catch (cause) { setPreview(null); setError(cause instanceof Error ? cause.message : "Não foi possível conferir o Dia sem Rota"); }
    finally { setBusy(false); }
  }

  async function confirmMark() {
    setBusy(true); setError("");
    try {
      const result = await requestJson<{ emptied: number; failed: number }>("/api/day-offs", { method: "POST", body: JSON.stringify({ ...(preview as PreviewShown).sent, confirm: true }) });
      const text = `Dia sem Rota marcado. Rotas que ficaram sem entradas: ${result.emptied}.${result.failed ? ` ${result.failed} Rota(s) não foram esvaziadas; confira na edição da Rota.` : ""}`;
      setMessage(text); onChanged(text); setPreview(null); setReason("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível marcar o Dia sem Rota"); setBusy(false); return; }
    await refreshMarks();
    setBusy(false);
  }

  async function removeMark(id: string) {
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await requestJson<RemovalResult>(`/api/day-offs/${id}`, { method: "DELETE" });
      const { created, updated, failed, deferred } = result.regeneration;
      const text = `Dia sem Rota removido de hoje em diante. A Repetição criou ${created} e refez ${updated} Rota(s).${deferred ? ` ${deferred} Promotor(es) ficam para a rotina diária, que pode chegar neles só depois da virada do dia: confira a Rota de amanhã deles ou refaça a Repetição de cada um.` : ""}${failed ? ` Houve ${failed} falha(s); a rotina diária confere de novo.` : ""}`;
      setMessage(text); onChanged(text); setRemoving(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível remover o Dia sem Rota"); setBusy(false); return; }
    await refreshMarks();
    setBusy(false);
  }

  return <section className="repetition-editor day-off-panel" aria-label="Dia sem Rota">
    <header className="repetition-head">
      <div><p className="eyebrow">Folga, férias e feriado</p><h2>Dia sem Rota</h2>
        <p>Marque um Promotor, ou todos os de uma Região, por período. Nessas datas a Repetição não cria Rota e as Rotas já criadas ficam sem entradas. Só se marca de hoje em diante. Você ainda pode montar uma Rota à mão num Dia sem Rota: ela vira exceção.</p></div>
      <button className="ghost-button compact-button" type="button" onClick={onClose}>Voltar às Rotas</button>
    </header>

    <form className="day-off-form" onSubmit={showPreview}>
      <div className="repetition-weeks" role="tablist" aria-label="Quem fica sem Rota">
        <button type="button" role="tab" aria-selected={scope === "promoter"} className={scope === "promoter" ? "day-toggle active" : "day-toggle"} onClick={() => changeScope("promoter")}>Um Promotor</button>
        <button type="button" role="tab" aria-selected={scope === "region"} className={scope === "region" ? "day-toggle active" : "day-toggle"} onClick={() => changeScope("region")}>Uma Região inteira</button>
      </div>
      <div className="repetition-controls">
        {scope === "promoter"
          ? <label>Promotor<select value={promoterId} disabled={busy} onChange={(event) => edit(() => setPromoterId(event.target.value))}>{promoters.map((item) => <option key={item.id} value={item.id}>{item.username}</option>)}</select></label>
          : <label>Região<select value={regionId} disabled={busy} onChange={(event) => edit(() => setRegionId(event.target.value))}>{regions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
        <label>De<input type="date" value={startDate} min={toKey(new Date())} onChange={(event) => edit(() => { setStartDate(event.target.value); if (endDate < event.target.value) setEndDate(event.target.value); })} required /></label>
        <label>Até<input type="date" value={endDate} min={startDate} onChange={(event) => edit(() => setEndDate(event.target.value))} required /></label>
        <label className="day-off-reason">Motivo (opcional)<input type="text" maxLength={200} value={reason} placeholder="Férias, feriado municipal, treinamento" onChange={(event) => edit(() => setReason(event.target.value))} /></label>
      </div>
      <p className="day-off-help">Só de hoje em diante, até 92 dias por marca. Nada é gravado antes de você conferir a lista e confirmar.</p>
      <div className="repetition-actions"><button className="primary-button" type="submit" disabled={busy || !hasTarget || !startDate}><CalendarOff size={15} />Ver o que muda</button></div>
    </form>

    {preview ? <section className="day-off-preview" aria-label="O que muda">
      <h3 ref={previewHeading} tabIndex={-1}>O que muda</h3>
      <p><strong>{preview.target.name}</strong> fica sem Rota em {formatPeriod(preview.startDate, preview.endDate)}.</p>
      {preview.routes.length
        ? <><p>{preview.routes.length} Rota(s) já criada(s) ficam sem entradas. A lista de PDVs de cada uma continua no histórico da Rota.</p>
          <ul className="day-off-routes">{preview.routes.map((route) => <li key={route.routeId}>
            <span>{formatDate(route.routeDate)}</span><strong>{route.promoterName}</strong><span>{route.pdvCount} PDV{route.pdvCount === 1 ? "" : "s"}</span>
            {route.visits.completed || route.visits.inProgress ? <small>{route.visits.completed} Visita(s) concluída(s), {route.visits.inProgress} em andamento: continuam valendo</small> : null}
          </li>)}</ul></>
        : <p>Nenhuma Rota já criada fica sem entradas nesse período.</p>}
      <p className="day-off-note">{preview.coverage}</p>
      <div className="repetition-actions">
        <button className="ghost-button" type="button" onClick={() => setPreview(null)} disabled={busy}>Voltar</button>
        <button className="primary-button" type="button" onClick={confirmMark} disabled={busy}>{busy ? "Marcando..." : preview.routes.length ? `Confirmar e esvaziar ${preview.routes.length} Rota${preview.routes.length === 1 ? "" : "s"}` : "Confirmar Dia sem Rota"}</button>
      </div>
    </section> : null}

    {message ? <div className="success-banner" role="status">{message}</div> : null}
    {error ? <div className="form-error" role="alert">{error}</div> : null}

    <section className="day-off-marks" aria-label="Dias sem Rota em vigor">
      <h3>Em vigor nos próximos {LIST_DAYS} dias</h3>
      {marks.length ? <ul>{marks.map((item) => <li key={item.id}>
        <div><strong>{item.targetName ?? "Alvo removido"}</strong> <span className="day-off-kind">{item.scope === "region" ? "Região" : "Promotor"}</span>
          <span>{formatPeriod(item.startDate, item.endDate)}</span>
          {item.reason ? <em>{item.reason}</em> : null}
          <small>Marcado por {item.createdByName} em {item.createdAt.slice(0, 16).replace("T", " ")}{item.partiallyRemoved ? ". Já removido de hoje em diante" : ""}</small></div>
        {item.partiallyRemoved ? null : removing === item.id
          ? <span className="day-off-confirm"><span>Remover de hoje em diante? A Repetição volta a criar as Rotas.</span>
            <button type="button" className="icon-text-button" onClick={() => removeMark(item.id)} disabled={busy}>Sim, remover</button>
            <button type="button" className="icon-text-button" onClick={() => setRemoving(null)} disabled={busy}>Não</button></span>
          : <button type="button" className="icon-text-button" onClick={() => setRemoving(item.id)} disabled={busy} aria-label={`Remover Dia sem Rota de ${item.targetName ?? ""}`}>Remover</button>}
      </li>)}</ul> : <p className="day-off-empty">Nenhum Dia sem Rota marcado.</p>}
    </section>
  </section>;
}
