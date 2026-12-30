/**
 * O que um lote de importação fez, guardado para poder desfazer (rotas-nota-e-importacao, ticket 07).
 * Só ids e os valores anteriores e novos dos campos mudados. Vale pela janela do desfazer e depois é apagado.
 */

/** Prazo do desfazer, em dias (ticket 27, item 12). */
export const UNDO_DAYS = 7;

export type CellValue = string | number | null;
export type FieldMap = Readonly<Record<string, CellValue>>;

export type ImportChange =
  | { entity: "region" | "product" | "pdv" | "user"; op: "create"; id: string }
  | { entity: "region" | "product" | "pdv"; op: "update"; id: string; before: FieldMap; after: FieldMap; removedStops?: number }
  | { entity: "link"; op: "create" | "remove"; pdvId: string; productId: string }
  | { entity: "route"; op: "create" | "update"; id: string; before: readonly string[]; after: readonly string[]; wasDeleted: boolean };

/** Teto de caracteres por linha gravada: folga para o limite de tamanho de linha da D1. */
const PART_CHARS = 400_000;

function partsOf(changes: readonly ImportChange[]): string[] {
  const parts: string[][] = [];
  let size = 0;
  for (const change of changes) {
    const json = JSON.stringify(change);
    if (!parts.length || size + json.length > PART_CHARS) { parts.push([]); size = 0; }
    parts[parts.length - 1].push(json);
    size += json.length;
  }
  return parts.map((items) => `[${items.join(",")}]`);
}

/** Instruções para gravar na mesma `batch()` do lote; aproveita para apagar o que já venceu. */
export function changeStatements(db: D1Database, companyId: string, batchId: string, changes: readonly ImportChange[]): D1PreparedStatement[] {
  const purge = db.prepare(`DELETE FROM import_batch_changes WHERE company_id=?1 AND batch_id IN
    (SELECT id FROM import_batches WHERE company_id=?1 AND created_at<datetime('now','-${UNDO_DAYS} days'))`).bind(companyId);
  return [purge, ...partsOf(changes).map((json, part) =>
    db.prepare("INSERT INTO import_batch_changes (batch_id,company_id,part,changes_json) VALUES (?1,?2,?3,?4)").bind(batchId, companyId, part, json))];
}

export async function loadChanges(db: D1Database, companyId: string, batchId: string): Promise<ImportChange[]> {
  const rows = await db.prepare("SELECT changes_json FROM import_batch_changes WHERE company_id=?1 AND batch_id=?2 ORDER BY part")
    .bind(companyId, batchId).all<{ changes_json: string }>();
  return rows.results.flatMap((row) => JSON.parse(row.changes_json) as ImportChange[]);
}
