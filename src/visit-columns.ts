/** Colunas filtráveis da tela Visitas (ticket 30), as mesmas na tela e no servidor. */
import type { Column } from "./column-view";
import { isMissedStop, missedStopReason, type MissedStopRow } from "./missed-stops-model";
import { VISIT_STATUSES, type VisitStatus } from "./visit-list-filters";
import type { VisitPhotoCount } from "./visit-photo-counts";

export type VisitColumnRow = Record<string, unknown> & { status: string; photos?: VisitPhotoCount };

const STATUS_LABELS: Record<VisitStatus, string> = { IN_PROGRESS: "Em andamento", COMPLETED: "Concluída", INCOMPLETE: "Incompleta", NOT_ATTENDED: "Não visitada" };

const text = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
const day = (row: VisitColumnRow) => text(row.local_date) ?? text(row.started_at)?.slice(0, 10) ?? null;

const reason = (row: VisitColumnRow) => {
  const missed = row as unknown as MissedStopRow;
  return isMissedStop(missed) ? missedStopReason(missed) : text(row.annulment_reason) ?? text(row.incomplete_reason);
};

/** Parada sem Visita não tem foto: fica de fora de "Completas" e de "Faltando". */
const photos = (row: VisitColumnRow) => (row.photos ? (row.photos.met >= row.photos.required ? "complete" : "missing") : null);

export const VISIT_COLUMNS: readonly Column<VisitColumnRow>[] = [
  { key: "promoter", label: "Promotor", kind: "text", value: (row) => text(row.promoter_name) },
  { key: "pdv", label: "PDV", kind: "text", value: (row) => `${row.pdv_name ?? ""} ${row.clifor ?? ""}` },
  { key: "start", label: "Início", kind: "date", value: day, sortValue: (row) => text(row.started_at) ?? day(row) },
  { key: "end", label: "Fim", kind: "instant", value: (row) => text(row.completed_at) },
  { key: "status", label: "Status", kind: "choice", allLabel: "Todos", value: (row) => row.status, options: VISIT_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] })) },
  { key: "boxes", label: "Caixas", kind: "number", value: (row) => (typeof row.boxes_generated === "number" ? row.boxes_generated : null) },
  { key: "photos", label: "Fotos", kind: "choice", value: photos, options: [{ value: "complete", label: "Completas" }, { value: "missing", label: "Faltando" }] },
  { key: "reason", label: "Motivo", kind: "text", value: reason },
  { key: "actions", label: "Ações" },
];
