/**
 * Botão do Admin para uma ação sobre a Visita que pede motivo em janela de confirmação: encerrar (ticket 13) e anular (ticket 14).
 * Só aparece quando o detalhe da Visita diz que a ação é possível.
 */
import { useCallback, useState } from "react";
import { requestJson } from "./app-helpers";
import { SystemDialog, type SystemDialogRequest } from "./system-dialog";

interface VisitReasonButtonProps {
  label: string;
  /** O que acontece, mostrado na janela antes do motivo. */
  warning: string;
  url: string;
  onDone: () => void;
}

export function VisitReasonButton({ label, warning, url, onDone }: VisitReasonButtonProps) {
  const [request, setRequest] = useState<SystemDialogRequest | null>(null);
  // Precisa ser estável: a janela limpa o que foi digitado quando esta função muda.
  const cancel = useCallback(() => setRequest(null), []);
  const open = () =>
    setRequest({
      title: label,
      description: warning,
      fields: [{ name: "reason", label: "Motivo", type: "textarea", required: true, minLength: 5 }],
      confirmLabel: label,
      destructive: true,
      onSubmit: async (values) => {
        await requestJson(url, { method: "POST", body: JSON.stringify({ reason: values.reason ?? "" }) });
        onDone();
      },
    });
  return (
    <>
      <button className="ghost-button visit-reason-action" type="button" onClick={open}>
        {label}
      </button>
      <SystemDialog request={request} onCancel={cancel} />
    </>
  );
}
