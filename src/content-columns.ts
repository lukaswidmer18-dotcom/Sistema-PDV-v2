/**
 * Colunas filtráveis dos relatórios de Conteúdo (ticket 30), as mesmas na tela e no servidor. Os relatórios entregam as
 * colunas (chave e título) junto das linhas, e o tipo do filtro sai da chave.
 */
import type { Column, ColumnKind, ColumnOption } from "./column-view";
import { PRICE_BAND_LABELS } from "./content-price-domain";
import { VALIDITY_EXPIRY_LABELS } from "./content-validity-domain";

export type ContentRow = Record<string, string | number | null>;

const options = (labels: Record<string, string>): readonly ColumnOption[] => Object.entries(labels).map(([value, label]) => ({ value, label }));

const CHOICES: Record<string, readonly ColumnOption[]> = {
  situation: options({ COMPLETED: "Concluída", INCOMPLETE: "Incompleta" }),
  band: options(PRICE_BAND_LABELS),
  expiry: options(VALIDITY_EXPIRY_LABELS),
};

const DATE_KEYS = new Set(["day", "expiration"]);
const NUMBER_KEYS = new Set([
  "visits", "boxes", "pdvs", "expired", "soon", "later", "quantity",
  "within", "outside", "above", "below", "none", "observed", "suggested", "difference", "competitorPrice", "competitorDifference",
]);

/** `products` é a lista de nomes nos registros e uma contagem nas visões agrupadas. */
function kindOf(key: string, view: string): ColumnKind {
  if (CHOICES[key]) return "choice";
  if (DATE_KEYS.has(key)) return "date";
  if (NUMBER_KEYS.has(key) || (key === "products" && view !== "records")) return "number";
  return "text";
}

export function contentColumns(view: string, columns: ReadonlyArray<{ key: string; label: string }>): Column<ContentRow>[] {
  return columns.map(({ key, label }) => ({
    key,
    label,
    kind: kindOf(key, view),
    ...(CHOICES[key] ? { options: CHOICES[key] } : {}),
    value: (row: ContentRow) => row[key],
  }));
}
