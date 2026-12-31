/** Colunas filtráveis da Auditoria e do Registro de acessos do GPS (ticket 30), as mesmas na tela e no servidor. */
import { roleLabels, type Role } from "./app-types";
import type { Column } from "./column-view";
import { REPORT_LABELS, type ExportReport } from "./export-domain";
import type { SecurityEventView, UserAccessView } from "./security-log";
import { actorLabel, EVENT_LABELS } from "./security-log-model";

/** O banco guarda "AAAA-MM-DD HH:MM:SS" em UTC; a coluna de horário precisa do instante com o fuso escrito. */
export function dbInstant(value: string | null | undefined): string | null {
  if (!value) return null;
  return value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
}

type Support = { via_support: boolean; support_master_name: string | null };

export const auditActor = (name: string | null, item: Support): string =>
  item.via_support ? `Suporte Primor (Master ${item.support_master_name ?? "não identificado"})` : name ?? "—";

export type LocationAccessRow = Support & { accessed_at: string; viewer_name: string | null; subject_name: string | null };
export type ExportLogRow = Support & { created_at: string; user_name: string | null; role: string; report: string; format: string; row_count: number; filters: Array<[string, string]> };
export type GpsAccessRow = Support & { accessed_at: string; viewer_name: string | null; subject_name: string | null; context: string | null; support_master_id: string | null };

export function gpsAccessOrigin(item: GpsAccessRow): string {
  if (item.via_support) return `Suporte Primor (Master ${item.support_master_name ?? item.support_master_id ?? "não identificado"})`;
  return item.context ? "Painel do Admin" : "Registro anterior ao contexto";
}

export const roleName = (role: string): string => roleLabels[role as Role] ?? role;
export const reportName = (report: string): string => REPORT_LABELS[report as ExportReport] ?? report;
export const formatName = (format: string): string => (format === "xlsx" ? "Excel" : "CSV");

export const SECURITY_EVENT_COLUMNS: readonly Column<SecurityEventView>[] = [
  { key: "when", label: "Quando", kind: "instant", value: (row) => dbInstant(row.occurredAt) },
  { key: "type", label: "Evento", kind: "choice", allLabel: "Todos", value: (row) => row.type, options: Object.entries(EVENT_LABELS).map(([value, label]) => ({ value, label })) },
  { key: "user", label: "Usuário", kind: "text", value: (row) => row.userName },
  { key: "actor", label: "Por quem", kind: "text", value: (row) => actorLabel(row.actorName) },
];

export const USER_ACCESS_COLUMNS: readonly Column<UserAccessView>[] = [
  { key: "user", label: "Usuário", kind: "text", value: (row) => row.userName },
  { key: "role", label: "Perfil", kind: "choice", allLabel: "Todos", value: (row) => row.role, options: Object.entries(roleLabels).map(([value, label]) => ({ value, label })) },
  { key: "first", label: "Primeiro acesso", kind: "instant", value: (row) => dbInstant(row.firstAccessAt) },
  { key: "last", label: "Último acesso", kind: "instant", value: (row) => dbInstant(row.lastAccessAt) },
];

export const LOCATION_ACCESS_COLUMNS: readonly Column<LocationAccessRow>[] = [
  { key: "when", label: "Quando", kind: "instant", value: (row) => dbInstant(row.accessed_at) },
  { key: "viewer", label: "Quem abriu", kind: "text", value: (row) => auditActor(row.viewer_name, row) },
  { key: "subject", label: "Posição de quem", kind: "text", value: (row) => row.subject_name },
];

export const EXPORT_LOG_COLUMNS: readonly Column<ExportLogRow>[] = [
  { key: "when", label: "Quando", kind: "instant", value: (row) => dbInstant(row.created_at) },
  { key: "user", label: "Quem", kind: "text", value: (row) => `${auditActor(row.user_name, row)} ${roleName(row.role)}` },
  { key: "report", label: "Relatório", kind: "text", value: (row) => `${reportName(row.report)} ${formatName(row.format)}` },
  { key: "filters", label: "Filtros", kind: "text", value: (row) => row.filters.map(([name, value]) => `${name}: ${value}`).join(" ") },
  { key: "rows", label: "Linhas", kind: "number", value: (row) => row.row_count },
];

export const GPS_ACCESS_COLUMNS: readonly Column<GpsAccessRow>[] = [
  { key: "when", label: "Quando", kind: "instant", value: (row) => dbInstant(row.accessed_at) },
  { key: "viewer", label: "Quem consultou", kind: "text", value: (row) => row.viewer_name },
  { key: "subject", label: "Promotor consultado", kind: "text", value: (row) => row.subject_name },
  { key: "origin", label: "Origem", kind: "text", value: gpsAccessOrigin },
];
