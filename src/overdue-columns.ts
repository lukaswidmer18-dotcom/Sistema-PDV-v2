/** Colunas filtráveis de "PDVs em atraso" (ticket 30), as mesmas na tela, no servidor e na exportação. */
import type { Column } from "./column-view";

type OverdueRow = {
  name: string; clifor: string; regionName: string | null; pdvClass: string; lastCompletedDate: string | null;
  neverVisited: boolean; daysSince: number; limit: number; overdueDays: number;
};

/** Quem nunca foi visitado não tem data de Visita: a tela escreve "Nunca visitado". */
const lastVisit = (row: OverdueRow) => (row.neverVisited ? null : row.lastCompletedDate);

export const OVERDUE_COLUMNS: readonly Column<OverdueRow>[] = [
  { key: "pdv", label: "PDV", kind: "text", value: (row) => `${row.name} ${row.clifor}` },
  { key: "region", label: "Região", kind: "text", value: (row) => row.regionName },
  { key: "pdvClass", label: "Classe", kind: "choice", value: (row) => row.pdvClass, options: ["A", "B", "C"].map((value) => ({ value, label: value })) },
  { key: "lastVisit", label: "Última Visita completa", kind: "date", value: lastVisit },
  { key: "daysSince", label: "Dias desde", kind: "number", value: (row) => row.daysSince },
  { key: "limit", label: "Intervalo", kind: "number", value: (row) => row.limit },
  { key: "overdueDays", label: "Atraso", kind: "number", value: (row) => row.overdueDays },
];
