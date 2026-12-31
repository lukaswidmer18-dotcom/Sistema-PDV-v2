/** Colunas filtráveis das Justificativas (ticket 30), as mesmas na tela e no servidor. A Situação já é o filtro do topo. */
import type { Column } from "./column-view";
import type { JustificationEntry } from "./stop-justification";

export const JUSTIFICATION_COLUMNS: readonly Column<JustificationEntry>[] = [
  { key: "promoter", label: "Promotor", kind: "text", value: (row) => row.promoterName },
  { key: "pdv", label: "PDV", kind: "text", value: (row) => `${row.pdvName} ${row.clifor}` },
  { key: "route", label: "Rota", kind: "date", value: (row) => row.routeDate },
  { key: "note", label: "Motivo", kind: "text", value: (row) => row.text },
  { key: "state", label: "Situação" },
  { key: "decision", label: "Decisão", kind: "text", value: (row) => [row.decidedByName, row.decisionNote].filter(Boolean).join(" ") },
];
