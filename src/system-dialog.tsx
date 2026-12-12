import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { X } from "lucide-react";

export type SystemDialogField = {
  name: string;
  label: string;
  type?: "text" | "email" | "password" | "date" | "textarea";
  required?: boolean;
  minLength?: number;
  placeholder?: string;
};

export type SystemDialogRequest = {
  title: string;
  description?: ReactNode;
  fields?: SystemDialogField[];
  initialValues?: Record<string, string>;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onSubmit: (values: Record<string, string>) => void | Promise<void>;
};

export function SystemDialog({ request, onCancel }: { request: SystemDialogRequest | null; onCancel: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    setValues(request?.initialValues ?? {});
    setError("");
    setBusy(false);
    if (!request) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCancel();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [request, onCancel]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!request || busy) return;
    setBusy(true);
    setError("");
    try {
      await request.onSubmit(values);
      onCancel();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível concluir a operação.");
    } finally {
      setBusy(false);
    }
  }

  if (!request) return null;
  return <div className="modal-backdrop system-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
    <section className="modal-card system-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={request.description ? descriptionId : undefined}>
      <button className="modal-close" type="button" aria-label="Fechar" onClick={onCancel} disabled={busy}><X size={18} /></button>
      <p className="eyebrow">Primor · confirmação</p>
      <h2 id={titleId}>{request.title}</h2>
      {request.description ? <div className="system-dialog-description" id={descriptionId}>{request.description}</div> : null}
      <form onSubmit={submit}>
        {request.fields?.map((field, index) => <label className="system-dialog-field" key={field.name}>{field.label}
          {field.type === "textarea" ? <textarea autoFocus={index === 0} value={values[field.name] ?? ""} onChange={(event) => setValues({ ...values, [field.name]: event.target.value })} required={field.required} minLength={field.minLength} placeholder={field.placeholder} /> : <input autoFocus={index === 0} type={field.type ?? "text"} value={values[field.name] ?? ""} onChange={(event) => setValues({ ...values, [field.name]: event.target.value })} required={field.required} minLength={field.minLength} placeholder={field.placeholder} />}
        </label>)}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="system-dialog-actions">
          <button className="ghost-button" type="button" onClick={onCancel} disabled={busy}>{request.cancelLabel ?? "Cancelar"}</button>
          <button className={request.destructive ? "danger-button" : "primary-button"} type="submit" disabled={busy}>{busy ? "Aguarde..." : request.confirmLabel ?? "Confirmar"}</button>
        </div>
      </form>
    </section>
  </div>;
}

export function useSystemConfirm() {
  const [request, setRequest] = useState<SystemDialogRequest | null>(null);
  const resolveRef = useRef<((accepted: boolean) => void) | null>(null);
  const cancel = useCallback(() => {
    setRequest(null);
    resolveRef.current?.(false);
    resolveRef.current = null;
  }, []);
  const confirm = useCallback((next: Omit<SystemDialogRequest, "fields" | "onSubmit">) => new Promise<boolean>((resolve) => {
    resolveRef.current = resolve;
    setRequest({ ...next, onSubmit: () => { resolveRef.current?.(true); resolveRef.current = null; } });
  }), []);
  const dialog = <SystemDialog request={request} onCancel={cancel} />;
  return { confirm, dialog };
}
