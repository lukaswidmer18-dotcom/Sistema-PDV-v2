import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, ClipboardCopy, FileDown, Sparkles, Trash2, X } from "lucide-react";
import { requestJson } from "./api-client";
import { DEGUSTATION_DECISION_NOTE_MIN, type DegustationStatus } from "./degustation-domain";
import type { DegustationListRow } from "./degustation-storage";
import { useSystemConfirm } from "./system-dialog";
import "./degustation.css";

const statuses: Record<DegustationStatus, string> = { PENDING: "Pendentes", APPROVED: "Aprovadas", REJECTED: "Recusadas" };
const formatDate = (value: string) => value.split("-").reverse().join("/");
const formatInstant = (value: string) => new Date(`${value.replace(" ", "T")}Z`).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
// fetch só lança TypeError para falha de rede; outro TypeError é bug nosso e não deve virar "sem conexão".
const friendly = (cause: unknown, fallback: string) => cause instanceof TypeError && /fetch|network|load failed/i.test(cause.message) ? "Sem conexão com o servidor. Tente de novo." : cause instanceof Error && cause.message ? cause.message : fallback;

export function DegustationScreen({ companyId, canDecide }: { companyId: string; canDecide: boolean }) {
  const [status, setStatus] = useState<DegustationStatus>("PENDING");
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [items, setItems] = useState<DegustationListRow[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const { confirm, dialog } = useSystemConfirm();
  const loadSequence = useRef(0);
  const publicLink = `${window.location.origin}/solicitar-degustacao/${companyId}`;

  // Só a resposta da consulta mais recente vale: trocar de aba/página rápido não deixa a lista antiga sobrescrever a nova.
  async function load(options: { silent?: boolean } = {}) {
    const sequence = ++loadSequence.current;
    if (!options.silent) setLoading(true);
    try {
      const result = await requestJson<{ items: DegustationListRow[]; hasMore: boolean }>(`/api/degustation/requests?status=${status}&page=${page}&q=${encodeURIComponent(appliedQuery)}`);
      if (sequence !== loadSequence.current) return;
      setItems(result.items); setHasMore(result.hasMore); setError("");
    } catch (cause) { if (sequence === loadSequence.current) setError(friendly(cause, "Não foi possível carregar as solicitações.")); }
    finally { if (sequence === loadSequence.current) setLoading(false); }
  }
  useEffect(() => { void load(); }, [status, page, appliedQuery]);

  async function copyLink() {
    try { await navigator.clipboard.writeText(publicLink); setError(""); setNotice("Link copiado. Envie ao vendedor."); }
    catch { setNotice(""); setError("Não foi possível copiar automaticamente. Selecione o endereço abaixo e copie."); }
  }

  async function download(item: DegustationListRow) {
    setBusyId(item.id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/degustation/requests/${item.id}/pdf`);
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error || "Não foi possível baixar o PDF.");
      const url = URL.createObjectURL(await response.blob());
      const anchor = Object.assign(document.createElement("a"), { href: url, download: `pedidos-${item.store_name.replace(/[^\p{L}\p{N}]+/gu, "-")}-${item.event_date}.pdf` });
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (cause) { setError(friendly(cause, "Não foi possível baixar o PDF.")); }
    finally { setBusyId(null); }
  }

  async function decide(item: DegustationListRow, decision: "APPROVED" | "REJECTED") {
    const note = notes[item.id]?.trim() || "";
    if (note.length < DEGUSTATION_DECISION_NOTE_MIN) { setError(`Escreva um motivo com pelo menos ${DEGUSTATION_DECISION_NOTE_MIN} caracteres.`); return; }
    const approving = decision === "APPROVED";
    const accepted = await confirm({
      title: approving ? "Aprovar esta degustação?" : "Recusar esta degustação?",
      description: <>A decisão não pode ser desfeita. O vendedor verá o motivo ao consultar o código: <q>{note}</q></>,
      confirmLabel: approving ? "Aprovar" : "Recusar", destructive: !approving,
    });
    if (!accepted) return;
    setBusyId(item.id); setError(""); setNotice("");
    try {
      await requestJson(`/api/degustation/requests/${item.id}/decision`, { method: "PATCH", body: JSON.stringify({ status: decision, note }) });
    } catch (cause) { setError(friendly(cause, "Não foi possível registrar a decisão.")); setBusyId(null); return; }
    setBusyId(null);
    setNotes((current) => { const { [item.id]: _done, ...rest } = current; return rest; });
    setNotice(approving ? "Degustação aprovada." : "Degustação recusada.");
    await load({ silent: true });
  }

  async function purge(item: DegustationListRow) {
    const accepted = await confirm({
      title: "Excluir o PDF dos pedidos?",
      description: "O arquivo é apagado de vez e não dá para baixar de novo. A solicitação, a decisão e o motivo continuam registrados.",
      confirmLabel: "Excluir PDF", destructive: true,
    });
    if (!accepted) return;
    setBusyId(item.id); setError(""); setNotice("");
    try {
      await requestJson(`/api/degustation/requests/${item.id}/pdf`, { method: "DELETE" });
      setNotice("PDF excluído.");
    } catch (cause) { setError(friendly(cause, "Não foi possível excluir o PDF.")); setBusyId(null); return; }
    setBusyId(null);
    await load({ silent: true });
  }

  function applySearch(event: FormEvent) { event.preventDefault(); setPage(1); setAppliedQuery(query.trim()); }

  return <section className="deg-admin-page"><header className="page-heading"><div><p className="eyebrow">Indicadores · Solicitações</p><h1>Degustação</h1><p className="lede">Compartilhe o link com o vendedor, acompanhe pedidos e registre a decisão.</p></div></header>
    <article className="panel deg-admin-card"><h2>Link público de solicitação</h2>
      <p>O vendedor preenche o formulário e recebe um código para acompanhar o pedido. O PDF fica disponível apenas para a equipe autorizada.</p>
      <p className="deg-code-small" data-testid="degustation-link">{publicLink}</p>
      <div className="deg-admin-toolbar"><a className="ghost-button" href={publicLink} target="_blank" rel="noreferrer">Abrir formulário</a>
        <button className="ghost-button" type="button" onClick={() => void copyLink()}><ClipboardCopy size={16} /> Copiar link</button></div></article>
    <div className="deg-admin-toolbar" role="tablist" aria-label="Situação das degustações">{(Object.keys(statuses) as DegustationStatus[]).map((value) =>
      <button className={`ghost-button ${status === value ? "active" : ""}`} key={value} type="button" role="tab" aria-selected={status === value} onClick={() => { setStatus(value); setPage(1); }}>{statuses[value]}</button>)}</div>
    <form className="deg-admin-search" onSubmit={applySearch}><label>Buscar por loja, cidade, Clifor, vendedor, promotor ou produto<input value={query} onChange={(event) => setQuery(event.target.value)} maxLength={80} placeholder="Digite e confirme" /></label>
      <button className="ghost-button" type="submit">Buscar</button>
      {appliedQuery ? <button className="ghost-button" type="button" onClick={() => { setQuery(""); setAppliedQuery(""); setPage(1); }}>Limpar</button> : null}</form>
    {error ? <p className="form-error" role="alert">{error}</p> : null}{notice ? <p className="success-banner" role="status">{notice}</p> : null}
    {loading ? <section className="panel" aria-label="Carregando solicitações"><span className="skeleton-line" /><span className="skeleton-block" /></section>
      : items.length ? items.map((item) => <article className="panel deg-admin-card" key={item.id}>
        <p className="eyebrow">{formatDate(item.event_date)} · {item.starts_at} às {item.ends_at}</p><h2>{item.store_name}</h2>
        <div className="deg-admin-details"><span><strong>Supervisor</strong>{item.supervisor}</span><span><strong>Local</strong>{item.city} · {item.address}</span><span><strong>Clifor</strong>{item.clifor}</span><span><strong>Produto / Evento</strong>{item.product_event}</span><span><strong>Vendedor</strong>{item.seller}</span><span><strong>Promotor</strong>{item.promoter}</span><span><strong>Enviada em</strong>{formatInstant(item.created_at)}</span></div>
        <p className="deg-justification"><strong>Justificativa:</strong> {item.justification}</p>
        {item.pdf_purged_at ? <p className="form-note">PDF dos pedidos excluído em {formatInstant(item.pdf_purged_at)}.</p> : <div className="deg-admin-toolbar">
          <button className="ghost-button" type="button" disabled={busyId === item.id} onClick={() => void download(item)}><FileDown size={16} /> {busyId === item.id ? "Aguarde..." : `Baixar pedidos (${Math.ceil(item.pdf_size / 1024)} KB)`}</button>
          {status !== "PENDING" && canDecide ? <button className="ghost-button" type="button" disabled={busyId === item.id} onClick={() => void purge(item)}><Trash2 size={16} /> Excluir PDF</button> : null}</div>}
        {!item.pdf_purged_at ? <small className="deg-external-note">O PDF vem de uma pessoa de fora da empresa. Abra só em computador com antivírus atualizado.</small> : null}
        {status === "PENDING" && canDecide ? <div className="deg-admin-actions"><label>Motivo da decisão (o vendedor vê este texto)<textarea value={notes[item.id] || ""} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} maxLength={1000} placeholder="Explique a aprovação ou recusa" /></label>
          <button className="primary-button" type="button" disabled={busyId === item.id} onClick={() => void decide(item, "APPROVED")}><Check size={16} /> Aprovar</button>
          <button className="ghost-button" type="button" disabled={busyId === item.id} onClick={() => void decide(item, "REJECTED")}><X size={16} /> Recusar</button></div> : null}
        {item.decision_note ? <p className="deg-decision"><strong>{item.status === "APPROVED" ? "Aprovada" : "Recusada"} por {item.reviewer_name || "administrador"}{item.decided_at ? ` em ${formatInstant(item.decided_at)}` : ""}:</strong> {item.decision_note}</p> : null}</article>)
        : <article className="panel deg-admin-card"><Sparkles /><h2>Nenhuma solicitação {statuses[status].toLowerCase()}</h2><p>{appliedQuery ? "Nada encontrado para esta busca." : "Os pedidos enviados pelo formulário aparecerão aqui."}</p></article>}
    <nav className="review-pagination" aria-label="Páginas de solicitações"><button className="ghost-button" disabled={page === 1 || loading} onClick={() => setPage((value) => value - 1)}>Anterior</button><span>Página {page}</span><button className="ghost-button" disabled={!hasMore || loading} onClick={() => setPage((value) => value + 1)}>Próxima</button></nav>
    {dialog}
  </section>;
}
