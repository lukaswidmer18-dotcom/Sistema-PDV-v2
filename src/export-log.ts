/**
 * Registro de exportações (spec pendencias-e-paineis, ticket 08): quem, perfil, relatório, filtros e número de linhas, sem o
 * conteúdo. Mostra que a exportação foi pedida, não que o arquivo foi salvo. Guardado por 12 meses.
 */
import type { ExportFormat, ExportPayload, ExportReport } from "./export-domain";

export type ExportRecord = {
  companyId: string;
  userId: string;
  role: string;
  supportMasterId: string | null;
  report: ExportReport;
  format: ExportFormat;
  filters: ExportPayload["filters"];
  rowCount: number;
};

const COLUMNS = "id,company_id,user_id,role,support_master_id,report,format,filters_json,row_count";
const PLACEHOLDERS = "lower(hex(randomblob(16))),?1,?2,?3,?4,?5,?6,?7,?8";

const values = (entry: ExportRecord) =>
  [entry.companyId, entry.userId, entry.role, entry.supportMasterId, entry.report, entry.format, JSON.stringify(entry.filters), entry.rowCount] as const;

/** Se falhar, o chamador não deve entregar as linhas. */
export async function recordExport(db: D1Database, entry: ExportRecord): Promise<void> {
  await db.prepare(`INSERT INTO export_log (${COLUMNS}) VALUES (${PLACEHOLDERS})`).bind(...values(entry)).run();
}

/**
 * A Diretoria fica no banco de controle. Como não há tela nem rotina por Empresa para ele, a limpeza dos 12 meses vai junto
 * da gravação (é um pedido de escrita, nunca uma consulta).
 */
export async function recordDirectorateExport(control: D1Database, entry: ExportRecord): Promise<void> {
  await control.batch([
    control.prepare("DELETE FROM directorate_export_log WHERE created_at < datetime('now','-12 months')"),
    control.prepare(`INSERT INTO directorate_export_log (${COLUMNS}) VALUES (${PLACEHOLDERS})`).bind(...values(entry)),
  ]);
}

export type ExportLogItem = {
  id: string;
  created_at: string;
  user_name: string | null;
  role: string;
  report: string;
  format: string;
  filters_json: string;
  row_count: number;
  support_master_id: string | null;
};

export async function listExports(
  db: D1Database,
  companyId: string,
  paging: { page: number; pageSize: number; since: string | null; until: string | null; userId: string | null },
): Promise<{ items: ExportLogItem[]; hasMore: boolean }> {
  const rows = await db.prepare(`SELECT e.id,e.created_at,u.username AS user_name,e.role,e.report,e.format,e.filters_json,e.row_count,e.support_master_id
    FROM export_log e LEFT JOIN users u ON u.id=e.user_id AND u.company_id=e.company_id
    WHERE e.company_id=?1 AND (?4 IS NULL OR e.created_at>=datetime(?4)) AND (?5 IS NULL OR e.created_at<datetime(?5)) AND (?6 IS NULL OR e.user_id=?6)
    ORDER BY e.created_at DESC,e.id LIMIT ?2 OFFSET ?3`)
    .bind(companyId, paging.pageSize + 1, (paging.page - 1) * paging.pageSize, paging.since, paging.until, paging.userId)
    .all<ExportLogItem>();
  return { items: rows.results.slice(0, paging.pageSize), hasMore: rows.results.length > paging.pageSize };
}

export async function purgeExportLog(db: D1Database, companyId: string, batch = 200): Promise<number> {
  const result = await db.prepare(`DELETE FROM export_log WHERE rowid IN (SELECT rowid FROM export_log
    WHERE company_id=?1 AND created_at < datetime('now','-12 months') LIMIT ?2)`).bind(companyId, batch).run();
  return Number(result.meta?.changes ?? 0);
}
