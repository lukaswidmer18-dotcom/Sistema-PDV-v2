import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, ClipboardList, CloudUpload, Plus, Trash2 } from "lucide-react";
import { ApiError, errorMessage, isRetryableLater, requestJson } from "./api-client";
import { formSections, type FormField, type FormKind } from "./form-fields-model";
import type { FieldPackage } from "./field-package";
import type { Outbox } from "./use-outbox";
import { browserStorage, clearFormDraft, emptyFormDraft, readFormDraft, saveFormDraft, type FormDraft } from "./promoter-drafts";
import { useSystemConfirm } from "./system-dialog";
import "./visit-forms.css";

type Props = {
  visitId: string;
  userId: string;
  products: FieldPackage["products"];
  fields: FieldPackage["formFields"];
  records: FieldPackage["formRecords"];
  online: boolean;
  outbox: Outbox;
  /** Chamado depois de salvar ou remover: o pai recarrega o pacote. */
  onSaved: () => Promise<void>;
  /** Chamado quando a configuração do formulário mudou no servidor: o pai recarrega o pacote e os campos. */
  onRefresh?: () => Promise<void>;
};

type FormState = { kind: FormKind; draft: FormDraft };

const displayDate = (value: string) => value.split("-").reverse().join("/");
const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const newClientId = () => crypto.randomUUID();
const loadDraft = (userId: string, visitId: string, kind: FormKind): FormDraft => readFormDraft(browserStorage(), userId, visitId, kind) ?? emptyFormDraft(newClientId());
const FORM_CHANGED_CODES = new Set(["form_fields_changed", "product_not_linked"]);

export function VisitForms({ visitId, userId, products, fields, records, online, outbox, onSaved, onRefresh }: Props) {
  const [state, setState] = useState<FormState>(() => ({ kind: "validity", draft: loadDraft(userId, visitId, "validity") }));
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { confirm, dialog } = useSystemConfirm();
  const { kind, draft } = state;

  // O que a pessoa digita fica guardado no aparelho: uma recarga ou uma sessão vencida não o apaga.
  useEffect(() => { saveFormDraft(browserStorage(), userId, visitId, kind, draft); }, [userId, visitId, kind, draft]);

  const currentFields = fields[kind] ?? [];
  const label = (key: string, fallback: string) => currentFields.find((field) => field.key === key)?.label ?? fallback;
  const extras = currentFields.filter((field) => !field.locked && field.active);
  // Campos do sistema que a Empresa pode desativar ou tornar obrigatórios (Observação, Concorrente, Preço do concorrente).
  const shows = (key: string) => currentFields.find((field) => field.key === key)?.active !== false;
  const needs = (key: string) => { const field = currentFields.find((item) => item.key === key); return Boolean(field?.adjustable && field.required); };
  const saved = records.filter((record) => record.kind === kind);
  const pending = outbox.items.filter((item) => item.visitId === visitId && item.kind === "form-record" && item.payload.kind === kind);
  const registeredProducts = new Set([...saved.map((record) => record.product_id), ...pending.map((item) => String(item.payload.productId))]);
  const patch = (changes: Partial<FormDraft>) => setState((current) => ({ ...current, draft: { ...current.draft, ...changes } }));
  const setExtra = (key: string, value: string) => setState((current) => ({ ...current, draft: { ...current.draft, extraValues: { ...current.draft.extraValues, [key]: value } } }));
  const section = formSections.find((item) => item.kind === kind);

  function switchKind(next: FormKind) {
    setError(""); setNotice("");
    setState({ kind: next, draft: loadDraft(userId, visitId, next) });
  }

  function buildPayload(): Record<string, unknown> {
    const extraAnswers: Record<string, string | number | boolean> = {};
    for (const field of extras) {
      const raw = draft.extraValues[field.key];
      if (raw === undefined || raw === "") continue;
      extraAnswers[field.key] = field.answerType === "number" ? Number(raw) : field.answerType === "yes_no" ? raw === "true" : raw;
    }
    const payload: Record<string, unknown> = { kind, productId: draft.productId, extras: extraAnswers, clientId: draft.clientId };
    if (kind === "validity") { payload.expirationDate = draft.expirationDate; payload.quantity = Number(draft.quantity); }
    if (kind === "stockout") payload.observation = draft.observation;
    if (kind === "price") {
      payload.observedPrice = Number(draft.observedPrice); payload.competitorName = draft.competitorName;
      payload.competitorPrice = draft.competitorPrice === "" ? null : Number(draft.competitorPrice);
    }
    return payload;
  }

  const productLabel = (productId: string) => products.find((product) => product.id === productId)?.name ?? "Produto";
  const resetForm = () => {
    clearFormDraft(browserStorage(), userId, visitId, kind);
    setState({ kind, draft: emptyFormDraft(newClientId()) });
  };

  /** Recarrega o pacote sem deixar uma falha de atualização parecer falha de gravação. */
  async function refreshAfterChange(refresh: () => Promise<void>, savedMessage: string) {
    try { await refresh(); setNotice(savedMessage); }
    catch { setNotice(`${savedMessage} A lista não atualizou; toque em Atualizar na Rota para conferir.`); }
  }

  function queueForLater(payload: Record<string, unknown>, cause: unknown) {
    const kept = outbox.enqueue({
      id: draft.clientId, kind: "form-record", visitId, createdAt: new Date().toISOString(), attempts: 0,
      label: `${section?.title ?? "Registro"} · ${productLabel(draft.productId)}`, payload, error: errorMessage(cause, ""),
    });
    if (!kept) { setError("Não foi possível guardar o registro neste aparelho. Mantenha esta tela aberta e tente de novo."); return; }
    resetForm();
    setNotice(online && !(cause instanceof ApiError && cause.kind === "auth")
      ? "A conexão falhou. O registro ficou guardado neste aparelho e aparece em \"a enviar\"."
      : "Registro guardado neste aparelho. Ele será enviado quando houver conexão e sessão.");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(""); setNotice("");
    if (!draft.productId) { setError("Selecione um Produto."); return; }
    const payload = buildPayload();
    setBusy(true);
    try {
      if (!online) { queueForLater(payload, null); return; }
      try {
        await requestJson(`/api/visits/${visitId}/form-records`, { method: "POST", body: JSON.stringify(payload) });
      } catch (cause) {
        if (isRetryableLater(cause)) { queueForLater(payload, cause); return; }
        if (cause instanceof ApiError && cause.code && FORM_CHANGED_CODES.has(cause.code)) {
          setError("O formulário foi atualizado; confira os campos e salve de novo.");
          try { await (onRefresh ?? onSaved)(); } catch { setError("O formulário foi atualizado, mas a tela não recarregou. Atualize a Rota e tente de novo."); }
          return;
        }
        if (cause instanceof ApiError && (cause.code === "product_already_recorded" || cause.code === "concurrent_submit")) {
          setError(cause.message);
          try { await onSaved(); } catch { /* a mensagem acima já orienta */ }
          return;
        }
        setError(errorMessage(cause, "Não foi possível salvar o registro"));
        return;
      }
      resetForm();
      await refreshAfterChange(onSaved, "Registro salvo na Visita.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(record: FieldPackage["formRecords"][number]) {
    const accepted = await confirm({
      title: "Remover este registro?",
      description: `${record.product_name ?? productLabel(record.product_id)}: o registro sai da Visita. Depois você pode lançar de novo com os dados certos.`,
      confirmLabel: "Remover", destructive: true,
    });
    if (!accepted) return;
    setError(""); setNotice(""); setRemovingId(record.id);
    try {
      try {
        await requestJson(`/api/visits/${visitId}/form-records/${record.id}`, { method: "DELETE" });
      } catch (cause) {
        setError(errorMessage(cause, "Não foi possível remover o registro"));
        if (cause instanceof ApiError && cause.status === 404) { try { await onSaved(); } catch { /* lista já está desatualizada */ } }
        return;
      }
      await refreshAfterChange(onSaved, "Registro removido.");
    } finally {
      setRemovingId(null);
    }
  }

  const recordSummary = (record: FieldPackage["formRecords"][number]) => record.kind === "validity" && record.expiration_date
    ? `Validade ${displayDate(record.expiration_date)} · ${record.quantity} un.`
    : record.kind === "stockout" ? (record.observation || "Ruptura registrada")
      : record.kind === "price" && record.observed_price !== null ? money(record.observed_price) : "Registro salvo";

  return <section className="visit-forms" aria-label="Formulários da visita">
    <div className="visit-forms-heading"><ClipboardList size={21} /><div><h3>Registros da visita</h3><p>Preencha validade, ruptura e preços dos produtos encontrados neste PDV.</p></div></div>
    <div className="visit-forms-tabs" role="tablist" aria-label="Tipo de registro">{formSections.map((item) => <button type="button" role="tab" aria-selected={kind === item.kind} className={kind === item.kind ? "active" : ""} key={item.kind} onClick={() => switchKind(item.kind)}>{item.title}<span>{records.filter((record) => record.kind === item.kind).length + outbox.items.filter((entry) => entry.visitId === visitId && entry.kind === "form-record" && entry.payload.kind === item.kind).length}</span></button>)}</div>
    <form className="visit-forms-form" onSubmit={submit}>
      <label>{label("product_id", "Produto")}<select value={draft.productId} onChange={(event) => patch({ productId: event.target.value })} required><option value="">Selecione um Produto</option>{products.map((product) => <option value={product.id} key={product.id} disabled={kind !== "validity" && registeredProducts.has(product.id)}>{product.name}{product.brand ? ` · ${product.brand}` : ""}{kind !== "validity" && registeredProducts.has(product.id) ? " · já registrado" : ""}</option>)}</select></label>
      {kind === "validity" ? <div className="visit-forms-grid"><label>{label("expiration_date", "Data de validade")}<input type="date" value={draft.expirationDate} onChange={(event) => patch({ expirationDate: event.target.value })} required /></label><label>{label("quantity", "Quantidade")}<input type="number" min="1" step="1" inputMode="numeric" value={draft.quantity} onChange={(event) => patch({ quantity: event.target.value })} required /></label></div> : null}
      {kind === "stockout" && shows("observation") ? <label>{label("observation", "Observação")}{needs("observation") ? " *" : ""}<textarea value={draft.observation} onChange={(event) => patch({ observation: event.target.value })} maxLength={500} required={needs("observation")} placeholder="O que aconteceu com o produto?" /></label> : null}
      {kind === "price" ? <div className="visit-forms-grid"><label>{label("observed_price", "Preço observado")}<input type="number" min="0" step="0.01" inputMode="decimal" value={draft.observedPrice} onChange={(event) => patch({ observedPrice: event.target.value })} required /></label>{shows("competitor_name") ? <label>{label("competitor_name", "Concorrente")}{needs("competitor_name") ? " *" : ""}<input value={draft.competitorName} onChange={(event) => patch({ competitorName: event.target.value })} maxLength={160} required={needs("competitor_name")} /></label> : null}{shows("competitor_price") ? <label>{label("competitor_price", "Preço do concorrente")}{needs("competitor_price") ? " *" : ""}<input type="number" min="0" step="0.01" inputMode="decimal" value={draft.competitorPrice} onChange={(event) => patch({ competitorPrice: event.target.value })} required={needs("competitor_price")} /></label> : null}</div> : null}
      {extras.length ? <div className="visit-forms-extras"><p className="eyebrow">Campos desta Empresa</p><div className="visit-forms-grid">{extras.map((field: FormField) => <label key={field.key}>{field.label}{field.required ? " *" : ""}{field.answerType === "yes_no" ? <select value={draft.extraValues[field.key] ?? ""} onChange={(event) => setExtra(field.key, event.target.value)} required={field.required}><option value="">Selecione</option><option value="true">Sim</option><option value="false">Não</option></select> : <input type={field.answerType === "date" ? "date" : field.answerType === "number" ? "number" : "text"} step={field.answerType === "number" ? "any" : undefined} inputMode={field.answerType === "number" ? "decimal" : undefined} maxLength={field.answerType === "text" ? 500 : undefined} value={draft.extraValues[field.key] ?? ""} onChange={(event) => setExtra(field.key, event.target.value)} required={field.required} />}</label>)}</div></div> : null}
      {error ? <p className="form-error" role="alert">{error}</p> : null}{notice ? <p className="success-banner" role="status">{notice}</p> : null}
      {!online ? <p className="form-note">Sem conexão: o registro fica guardado neste aparelho e é enviado quando a conexão voltar.</p> : null}
      <button className="primary-button" type="submit" disabled={busy || products.length === 0}><Plus size={17} />{busy ? "Salvando..." : online ? "Salvar registro" : "Guardar registro"}</button>
      {products.length === 0 ? <p className="form-note">Vincule Produtos a este PDV antes de registrar formulários.</p> : null}
    </form>
    {saved.length || pending.length ? <div className="visit-forms-saved"><p className="eyebrow">Registros desta Visita</p>
      {pending.map((item) => <article key={item.id} className="pending"><CloudUpload size={17} /><div><strong>{productLabel(String(item.payload.productId))}</strong><span>A enviar · {item.rejected ? "recusado pelo servidor" : "guardado neste aparelho"}</span>{item.error ? <small>{item.error}</small> : null}</div></article>)}
      {saved.map((record) => <article key={record.id}><CheckCircle2 size={17} /><div><strong>{record.product_name ?? productLabel(record.product_id)}</strong><span>{recordSummary(record)}</span>{record.extras.length ? <small>{record.extras.map((answer) => `${answer.label}: ${typeof answer.value === "boolean" ? (answer.value ? "Sim" : "Não") : answer.value}`).join(" · ")}</small> : null}</div>
        <button type="button" className="ghost-button record-remove" onClick={() => void remove(record)} disabled={!online || removingId !== null} aria-label={`Remover registro de ${record.product_name ?? productLabel(record.product_id)}`}><Trash2 size={16} />{removingId === record.id ? "Removendo..." : "Remover"}</button></article>)}
    </div> : null}
    {dialog}
  </section>;
}
