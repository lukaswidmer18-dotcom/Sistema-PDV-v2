import { ApiError, errorMessage, isAuthError, isNetworkFailure } from "./api-client";
import { orderForSending, recordAttempt, removePending, type PendingItem } from "./promoter-drafts";

export type RequestFn = <T>(url: string, init?: RequestInit) => Promise<T>;
export type SendOutcome =
  | { status: "sent" }
  /** O servidor já tinha o resultado (ex.: Visita já encerrada): o item guardado não serve mais. */
  | { status: "already"; message: string }
  /** Falha passageira (sem rede, lenta, sessão vencida, erro do servidor): mantém o item e tenta de novo depois. */
  | { status: "retry"; message: string }
  /** O servidor recusou de forma definitiva: a pessoa precisa decidir (descartar). */
  | { status: "rejected"; message: string };

const endpointFor = (item: PendingItem) => item.kind === "form-record"
  ? { url: `/api/visits/${item.visitId}/form-records`, method: "POST" }
  : item.kind === "checklist-answer"
  ? { url: `/api/visits/${item.visitId}/checklist-answers`, method: "POST" }
  : { url: `/api/visits/${item.visitId}/${item.kind === "finish" ? "finish" : "incomplete"}`, method: "PATCH" };

export function outcomeForFailure(item: PendingItem, cause: unknown): SendOutcome {
  const message = errorMessage(cause, "Não foi possível enviar agora");
  if (isNetworkFailure(cause) || isAuthError(cause)) return { status: "retry", message };
  if (cause instanceof ApiError) {
    if (cause.kind === "server" || cause.kind === "invalid_response") return { status: "retry", message };
    if (cause.status === 404) {
      return item.kind === "form-record" || item.kind === "checklist-answer"
        ? { status: "rejected", message: "A Visita já foi encerrada ou não existe mais; este registro não pôde ser enviado." }
        : { status: "already", message: "Esta Visita já estava encerrada; o envio guardado foi descartado." };
    }
    return { status: "rejected", message };
  }
  return { status: "retry", message };
}

export async function sendPending(item: PendingItem, request: RequestFn): Promise<SendOutcome> {
  const { url, method } = endpointFor(item);
  try {
    await request(url, { method, body: JSON.stringify(item.payload) });
    return { status: "sent" };
  } catch (cause) {
    return outcomeForFailure(item, cause);
  }
}

export type ResendSummary = { items: PendingItem[]; sent: number; already: number; rejected: number; stopped: boolean; message: string };

/** Reenvia em ordem; para na primeira falha passageira (rede fora) para não furar a ordem nem gastar bateria. */
export async function resendAll(items: readonly PendingItem[], request: RequestFn): Promise<ResendSummary> {
  let current: PendingItem[] = [...items];
  let sent = 0;
  let already = 0;
  let rejected = 0;
  let stopped = false;
  let message = "";
  for (const item of orderForSending(items)) {
    const outcome = await sendPending(item, request);
    if (outcome.status === "sent") { current = removePending(current, item.id); sent += 1; continue; }
    if (outcome.status === "already") { current = removePending(current, item.id); already += 1; message = outcome.message; continue; }
    if (outcome.status === "rejected") { current = recordAttempt(current, item.id, { error: outcome.message, rejected: true }); rejected += 1; message = outcome.message; continue; }
    current = recordAttempt(current, item.id, { error: outcome.message });
    message = outcome.message;
    stopped = true;
    break;
  }
  return { items: current, sent, already, rejected, stopped, message };
}

/** Resumo em português do resultado de um reenvio, para a janela de envios e para o aviso da tela. */
export function describeResend(summary: Pick<ResendSummary, "sent" | "already" | "rejected" | "stopped" | "message">): string {
  const parts: string[] = [];
  if (summary.sent > 0) parts.push(summary.sent === 1 ? "1 envio concluído." : `${summary.sent} envios concluídos.`);
  if (summary.already > 0) parts.push(summary.already === 1 ? "1 envio já estava no servidor e foi dispensado." : `${summary.already} envios já estavam no servidor e foram dispensados.`);
  if (summary.rejected > 0) parts.push(summary.rejected === 1 ? "1 envio foi recusado pelo servidor; veja o motivo e descarte." : `${summary.rejected} envios foram recusados pelo servidor; veja o motivo e descarte.`);
  if (summary.stopped && summary.message) parts.push(`${summary.message} O restante continua guardado.`);
  return parts.join(" ");
}
