import { requestJson as sharedRequestJson } from "./api-client";

export async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  return sharedRequestJson<T>(url, init);
}

export function today() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatDate(value: string | null) {
  return value
    ? new Date(value.replace(" ", "T") + (value.length === 19 ? "Z" : "")).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
}

export function formatCurrency(value: number | null) {
  return value === null ? "—" : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function visitStatusLabel(status: string) {
  return status === "IN_PROGRESS"
    ? "Em andamento"
    : status === "COMPLETED"
      ? "Concluída"
      : status === "INCOMPLETE"
        ? "Incompleta"
        : status === "NOT_ATTENDED"
          ? "Não visitada"
          : status;
}
