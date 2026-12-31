/** Colunas filtráveis das tabelas do Desempenho (ticket 30), as mesmas na tela e na exportação. */
import type { Column } from "./column-view";

type PromoterRow = {
  name: string; position?: number | null; rankScore?: number | null; noPositionReason?: string | null; score?: number | null;
  coverage: number | null; completed: number; boxes: number; incomplete: number;
};
type RegionRow = { name: string; score?: number | null; coverage: number | null; completed: number; boxes: number; incomplete: number };
type ScoreRow = { name: string; clifor?: string | null; score: number | null; scoredVisits: number };

/** A tela mostra uma casa decimal: o filtro `=72,5` precisa comparar com o que a pessoa lê. */
const shown = (value: number | null | undefined) => (value === null || value === undefined ? null : Math.round(value * 10) / 10);

export const PROMOTER_PERFORMANCE_COLUMNS: readonly Column<PromoterRow>[] = [
  { key: "position", label: "Posição", kind: "number", value: (row) => row.position || null },
  { key: "name", label: "Promotor", kind: "text", value: (row) => (row.position ? row.name : `${row.name} ${row.noPositionReason ?? ""}`) },
  { key: "rankScore", label: "Ranking", kind: "number", value: (row) => shown(row.rankScore) },
  { key: "score", label: "Nota média", kind: "number", value: (row) => shown(row.score) },
  { key: "coverage", label: "Cobertura", kind: "number", value: (row) => row.coverage },
  { key: "completed", label: "Visitas", kind: "number", value: (row) => row.completed },
  { key: "boxes", label: "Caixas", kind: "number", value: (row) => row.boxes },
  { key: "incomplete", label: "Incompletas", kind: "number", value: (row) => row.incomplete },
];

export const REGION_PERFORMANCE_COLUMNS: readonly Column<RegionRow>[] = [
  { key: "region", label: "Região", kind: "text", value: (row) => row.name },
  { key: "score", label: "Nota média", kind: "number", value: (row) => shown(row.score) },
  { key: "coverage", label: "Cobertura", kind: "number", value: (row) => row.coverage },
  { key: "completed", label: "Visitas", kind: "number", value: (row) => row.completed },
  { key: "boxes", label: "Caixas", kind: "number", value: (row) => row.boxes },
  { key: "incomplete", label: "Incompletas", kind: "number", value: (row) => row.incomplete },
];

export const SCORE_PDV_COLUMNS: readonly Column<ScoreRow>[] = [
  { key: "pdv", label: "PDV", kind: "text", value: (row) => `${row.name} ${row.clifor ?? ""}` },
  { key: "score", label: "Nota média", kind: "number", value: (row) => shown(row.score) },
  { key: "scoredVisits", label: "Visitas com nota", kind: "number", value: (row) => row.scoredVisits },
];

export const SCORE_REGION_COLUMNS: readonly Column<ScoreRow>[] = [
  { key: "region", label: "Região", kind: "text", value: (row) => row.name },
  { key: "score", label: "Nota média", kind: "number", value: (row) => shown(row.score) },
  { key: "scoredVisits", label: "Visitas com nota", kind: "number", value: (row) => row.scoredVisits },
];
