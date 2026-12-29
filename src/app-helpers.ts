import { requestJson as sharedRequestJson } from "./api-client";

export async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  return sharedRequestJson<T>(url, init);
}

export type Greeting = "Bom dia" | "Boa tarde" | "Boa noite";

/** Saudação pela hora local do aparelho: manhã 5h–11h59, tarde 12h–17h59, noite 18h–4h59. */
export function greetingForHour(hour: number): Greeting {
  if (hour >= 5 && hour < 12) return "Bom dia";
  if (hour >= 12 && hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function today() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Um formatador só: criar um por chamada trava a exportação de milhares de linhas. */
const DATE_TIME = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value.replace(" ", "T") + (value.length === 19 ? "Z" : ""));
  // `format` lança em data inválida; `toLocaleString` escrevia "Invalid Date".
  return Number.isNaN(date.getTime()) ? "Invalid Date" : DATE_TIME.format(date);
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
          : status === "ANNULLED"
            ? "Anulada"
          : status;
}

export const sequenceMarkLabel = (mark: "off_route" | "out_of_order"): string => (mark === "off_route" ? "Fora da Rota" : "Fora de ordem");
