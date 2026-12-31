/** Colunas filtráveis do cadastro de Regiões (ticket 30), as mesmas na tela e na exportação. */
import type { Column } from "./column-view";

type RegionRow = { name: string; time_zone: string; active: number };

export const REGION_COLUMNS: readonly Column<RegionRow>[] = [
  { key: "region", label: "Região", kind: "text", value: (row) => row.name },
  { key: "timeZone", label: "Fuso horário", kind: "text", value: (row) => row.time_zone },
  { key: "status", label: "Status", kind: "choice", value: (row) => (row.active ? "1" : "0"), options: [{ value: "1", label: "Ativa" }, { value: "0", label: "Inativa" }] },
];
