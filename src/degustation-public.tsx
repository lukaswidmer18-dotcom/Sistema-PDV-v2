import { useEffect, useRef, useState, type FormEvent } from "react";
import { ClipboardList, FileText, Plus, Sparkles } from "lucide-react";
import brandMark from "../design/marca/primor-tecla.svg";
import { GalnarCredit } from "./galnar-credit";
import { DEGUSTATION_JUSTIFICATION_MIN, DEGUSTATION_MAX_PDF_BYTES, degustationTextLength, normalizeReceiptCode, type DegustationStatus } from "./degustation-domain";
import { useTurnstile } from "./use-turnstile";
import "./degustation.css";

interface PublicConfig { companyName: string; siteKey: string | null; available: boolean }
interface PublicStatus { code: string; event_date: string; starts_at: string; ends_at: string; city: string; store_name: string; product_event: string; status: DegustationStatus; decision_note: string | null; decided_at: string | null; created_at: string }

const statusLabel: Record<DegustationStatus, string> = { PENDING: "Em análise", APPROVED: "Aprovada", REJECTED: "Recusada" };
const UPLOAD_TIMEOUT_MS = 5 * 60_000; // 5 MB em 3G fraco leva minutos; cortar antes derrubaria um envio que estava funcionando
const NETWORK_MESSAGE = "Sem conexão com o servidor. Seus dados continuam na tela; verifique a internet e tente de novo.";
const storageKey = (companyId: string) => `primor-degustation-receipts-${companyId}`;

function savedCodes(companyId: string): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(companyId)) || "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string" && normalizeReceiptCode(item) !== null).slice(0, 20) : [];
  } catch { return []; }
}
function rememberCode(companyId: string, code: string) {
  try { localStorage.setItem(storageKey(companyId), JSON.stringify([code, ...savedCodes(companyId).filter((item) => item !== code)].slice(0, 20))); } catch { /* navegador sem armazenamento: o código segue na tela */ }
}
async function readJson(response: Response): Promise<Record<string, unknown>> {
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Não foi possível concluir a operação");
  return data;
}
// fetch só lança TypeError para falha de rede ("Failed to fetch", "Load failed", "NetworkError..."); outro TypeError é bug nosso.
const isNetworkError = (cause: unknown) => cause instanceof TypeError && /fetch|network|load failed/i.test(cause.message);
function friendly(cause: unknown, fallback: string) {
  if (isNetworkError(cause)) return NETWORK_MESSAGE;
  return cause instanceof Error && cause.message ? cause.message : fallback;
}
const todayLocal = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; };
const formatDate = (value: string) => value.split("-").reverse().join("/");
const formatInstant = (value: string) => new Date(`${value.replace(" ", "T")}Z`).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const formatSize = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;

function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots"; meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => { meta.remove(); };
  }, []);
}

export function DegustationPublic({ companyId, history }: { companyId: string; history: boolean }) {
  useNoIndex();
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [error, setError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState("");
  const [copied, setCopied] = useState(false);
  const [justification, setJustification] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [lookup, setLookup] = useState("");
  const [requests, setRequests] = useState<PublicStatus[]>([]);
  const [searched, setSearched] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // Identifica este formulário: se a resposta se perder na rede e a pessoa reenviar, o servidor devolve o mesmo código em vez de criar outro pedido.
  const submissionId = useRef(crypto.randomUUID());
  const turnstile = useTurnstile({ siteKey: history || !config?.available ? null : config.siteKey, action: "degustation_request" });
  const root = `/solicitar-degustacao/${companyId}`;

  useEffect(() => {
    fetch(`/api/public/degustation/${companyId}/config`).then(readJson).then((value) => setConfig(value as unknown as PublicConfig)).catch((cause) => setError(friendly(cause, "Link indisponível")));
  }, [companyId]);

  function chooseFile(next: File | null) {
    setSubmitError("");
    if (next && next.size > DEGUSTATION_MAX_PDF_BYTES) { setFile(null); setSubmitError(`O PDF tem ${formatSize(next.size)}; o limite é 5 MB.`); return; }
    setFile(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError("");
    if (!turnstile.token) { setSubmitError("Conclua a verificação de segurança antes de enviar."); return; }
    if (!file || file.size === 0) { setSubmitError("Anexe o PDF dos pedidos ao PDV (até 5 MB)."); return; }
    const body = new FormData(event.currentTarget);
    body.set("ordersPdf", file);
    setBusy(true);
    let sent = false;
    try {
      const headers = { "x-turnstile-token": turnstile.token, "x-submission-id": submissionId.current };
      const result = await readJson(await fetch(`/api/public/degustation/${companyId}`, { method: "POST", body, headers, signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS) }));
      const code = String(result.receipt);
      rememberCode(companyId, code);
      setReceipt(code);
      sent = true;
      formRef.current?.reset(); setJustification(""); setFile(null);
    } catch (cause) {
      setSubmitError(cause instanceof DOMException && cause.name === "TimeoutError" ? "O envio demorou demais. Verifique a conexão e tente de novo: se o pedido já tiver chegado, você recebe o mesmo código." : friendly(cause, "Não foi possível enviar a solicitação."));
    } finally {
      // O token do Turnstile vale um envio. Com o formulário escondido pelo sucesso, o widget só é renovado em "Enviar outra solicitação".
      if (!sent) turnstile.reset();
      setBusy(false);
    }
  }

  function startAnother() {
    submissionId.current = crypto.randomUUID();
    setReceipt(""); setCopied(false); setSubmitError("");
    turnstile.reset();
  }

  async function search(event?: FormEvent) {
    event?.preventDefault();
    setError(""); setSearched(true);
    const typed = lookup.trim();
    const codes = typed ? [normalizeReceiptCode(typed)] : savedCodes(companyId);
    if (typed && !codes[0]) { setRequests([]); setError("Código inválido. Ele tem 20 letras e números, como ABCDE-FGHJK-LMNPQ-RSTUV."); return; }
    setBusy(true);
    try {
      const queried = codes.filter((code): code is string => Boolean(code));
      const settled = await Promise.allSettled(queried.map(async (code) => {
        const response = await fetch(`/api/public/degustation/${companyId}/status`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ receipt: code }), signal: AbortSignal.timeout(20_000) });
        if (response.status === 404) return null;
        const data = await readJson(response);
        return { ...(data.request as Omit<PublicStatus, "code">), code } as PublicStatus;
      }));
      const found = settled.flatMap((result) => result.status === "fulfilled" && result.value ? [result.value] : []);
      const failures = settled.filter((result): result is PromiseRejectedResult => result.status === "rejected");
      setRequests(found);
      if (failures.length) setError(found.length ? "Algumas solicitações não puderam ser consultadas agora. Tente de novo em instantes." : friendly(failures[0].reason, "Não foi possível consultar as solicitações."));
      else if (typed && !found.length) setError("Nenhuma solicitação encontrada com este código.");
    } catch (cause) { setError(friendly(cause, "Não foi possível consultar as solicitações.")); } finally { setBusy(false); }
  }
  useEffect(() => { if (history && config) void search(); }, [history, config]);

  async function copyReceipt() {
    try { await navigator.clipboard.writeText(receipt); setCopied(true); } catch { setError("Não foi possível copiar. Selecione o código e copie manualmente."); }
  }

  const justificationLength = degustationTextLength(justification.replace(/\s+/g, " ").trim());
  const shortJustification = justification.length > 0 && justificationLength < DEGUSTATION_JUSTIFICATION_MIN;
  useEffect(() => { if (receipt) window.scrollTo({ top: 0 }); }, [receipt]);
  return <main className="deg-public-shell"><div className="deg-public-inner">
    <header className="deg-public-heading"><img src={brandMark} alt="" /><span className="eyebrow">Primor · {config?.companyName || "Degustação"}</span>
      <h1>{history ? <><ClipboardList aria-hidden="true" /> Minhas Solicitações</> : <><Plus aria-hidden="true" /> Solicitar Degustação</>}</h1>
      <p>{history ? "Consulte pelo código recebido após o envio. Solicitações feitas neste navegador aparecem automaticamente." : "Preencha os dados do evento de degustação no PDV."}</p></header>
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    {!config && !error ? <div className="deg-public-card" aria-label="Carregando formulário"><span className="skeleton-line" /><span className="skeleton-block" /></div> : null}
    {history && config ? <>
      <section className="deg-public-card"><form className="deg-history-search" onSubmit={(event) => void search(event)}>
        <label>Código de acompanhamento<input value={lookup} onChange={(event) => setLookup(event.target.value)} placeholder="ABCDE-FGHJK-LMNPQ-RSTUV" autoComplete="off" autoCapitalize="characters" spellCheck={false} /></label>
        <button className="primary-button" disabled={busy}>{busy ? "Consultando..." : "Consultar"}</button></form>
        <p className="form-note">Deixe o campo vazio para ver as solicitações salvas neste navegador.</p></section>
      <div className="deg-history-list">
        {requests.map((item) => <article className="deg-public-card" key={item.code}>
          <div className="deg-result-top"><strong>{item.store_name}</strong><span className={`deg-status ${item.status.toLowerCase()}`}>{statusLabel[item.status]}</span></div>
          <p>{item.product_event} · {formatDate(item.event_date)} · {item.starts_at} às {item.ends_at} · {item.city}</p>
          <small>Enviada em {formatInstant(item.created_at)}</small>
          <p className="deg-code-small">Código {item.code}</p>
          {item.decision_note ? <p className="deg-decision"><strong>{item.status === "APPROVED" ? "Aprovada" : "Recusada"}{item.decided_at ? ` em ${formatInstant(item.decided_at)}` : ""}:</strong> {item.decision_note}</p> : null}</article>)}
        {searched && !busy && !requests.length && !error ? <article className="deg-public-card"><Sparkles aria-hidden="true" /><h2>Nenhuma solicitação neste navegador</h2><p>Digite o código de acompanhamento recebido após o envio.</p></article> : null}
      </div><a className="deg-public-link" href={root}>← Nova solicitação</a></> : null}
    {!history && receipt ? <section className="deg-public-card deg-success"><Sparkles aria-hidden="true" /><h2>Solicitação enviada</h2>
      <p>Guarde este código para acompanhar a análise. Ele também foi salvo neste navegador.</p>
      <output className="deg-code">{receipt}</output>
      <button className="ghost-button" type="button" onClick={() => void copyReceipt()}>{copied ? "Código copiado" : "Copiar código"}</button>
      <a className="deg-public-link" href={`${root}/minhas`}>Ver minhas solicitações</a>
      <button className="ghost-button" type="button" onClick={startAnother}>Enviar outra solicitação</button></section> : null}
    {!history && config ? <div hidden={Boolean(receipt)}>
      <form ref={formRef} className="deg-public-card deg-form" onSubmit={(event) => void submit(event)}><div className="deg-grid">
        <label className="span-2">Supervisor *<input name="supervisor" placeholder="Nome do supervisor" required maxLength={160} autoComplete="off" /></label>
        <label className="span-2">Data *<input name="eventDate" type="date" required min={todayLocal()} /></label>
        <label>Início do evento *<input name="startsAt" type="time" required /></label>
        <label>Fim do evento *<input name="endsAt" type="time" required /></label>
        <label>Cidade *<input name="city" required maxLength={160} autoComplete="off" /></label>
        <label>Endereço *<input name="address" required maxLength={200} autoComplete="off" /></label>
        <label className="span-2">Loja *<input name="storeName" placeholder="Ex.: Loja Centro" required maxLength={160} autoComplete="off" /></label>
        <label className="span-2">CLIFOR *<input name="clifor" placeholder="Código Clifor" required maxLength={40} autoComplete="off" inputMode="text" /></label>
        <label className="span-2">Produto / Evento *<input name="productEvent" placeholder="Ex.: Degustação de lançamento" required maxLength={160} autoComplete="off" /></label>
        <label>Vendedor *<input name="seller" placeholder="Nome do vendedor" required maxLength={160} autoComplete="off" /></label>
        <label>Promotor *<input name="promoter" placeholder="Nome do promotor" required maxLength={160} autoComplete="off" /></label>
        <label className="span-2">Justificativa * (mínimo {DEGUSTATION_JUSTIFICATION_MIN} caracteres)
          <textarea name="justification" placeholder="Explique o motivo da solicitação de degustação neste PDV..." minLength={DEGUSTATION_JUSTIFICATION_MIN} maxLength={2000} required value={justification} onChange={(event) => setJustification(event.target.value)} />
          <small className={shortJustification ? "deg-short" : undefined}>{justificationLength}/{DEGUSTATION_JUSTIFICATION_MIN} caracteres mínimos</small></label>
        <label className="span-2 deg-upload"><FileText aria-hidden="true" /> Pedidos feitos ao PDV (PDF) *
          <input type="file" accept="application/pdf,.pdf" required={!file} onChange={(event) => chooseFile(event.target.files?.[0] ?? null)} />
          <span className="deg-file">{file ? `${file.name} · ${formatSize(file.size)}` : "Toque para anexar o PDF dos pedidos (até 5 MB)"}</span>
          <small>Ajuda o administrador a decidir sobre a degustação.</small></label></div>
        <p className="form-note deg-privacy">Os dados e o PDF enviados ficam visíveis só para os administradores desta empresa e servem apenas para analisar a solicitação.</p>
        {turnstile.failed ? <p className="form-error" role="alert">Não foi possível carregar a verificação de segurança. Recarregue a página.</p> : <div ref={turnstile.container} className="deg-turnstile" />}
        {!config.available ? <p className="form-note">O envio está em preparação. Tente novamente mais tarde.</p> : null}
        {submitError ? <p className="form-error" role="alert">{submitError}</p> : null}
        <button className="primary-button full-width" disabled={busy || !config.available || !turnstile.token}>{busy ? "Enviando... não feche esta página" : "Enviar Solicitação"}</button></form>
      <a className="deg-public-link" href={`${root}/minhas`}>Ver minhas solicitações →</a></div> : null}
    <GalnarCredit variant="horizontal" className="deg-public-credit" />
  </div></main>;
}
