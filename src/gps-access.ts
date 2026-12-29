/**
 * Registro de acesso às posições individuais (ticket 11, item 7) e retenção de 12 meses (ticket 11, item 6, provisória).
 * Tudo aqui recebe o D1 da Empresa e o id da Empresa; nenhuma consulta atravessa Empresas.
 */

export const RETENTION_PURGE_BATCH = 200;
const SUPPORT_PREFIX = "gps:suporte:";

export type AccessContext = { source: "gps" | "legacy" | "unknown"; supportMasterId: string | null };

export type AccessLogItem = {
  id: string;
  accessed_at: string;
  viewer_id: string;
  viewer_name: string | null;
  subject_id: string;
  subject_name: string | null;
  context: string | null;
};

/** 'gps' para o Admin da Empresa; numa sessão de suporte, o contexto identifica o Master que consultou. */
export function accessContext(supportMasterId?: string | null): string {
  return supportMasterId ? `${SUPPORT_PREFIX}${supportMasterId}` : "gps";
}

export function parseAccessContext(context: string | null | undefined): AccessContext {
  if (context === null || context === undefined || context === "") return { source: "legacy", supportMasterId: null };
  if (context === "gps") return { source: "gps", supportMasterId: null };
  if (context.startsWith(SUPPORT_PREFIX) && context.length > SUPPORT_PREFIX.length) return { source: "gps", supportMasterId: context.slice(SUPPORT_PREFIX.length) };
  return { source: "unknown", supportMasterId: null };
}

/**
 * Uma linha por consultor, Promotor, dia (UTC) e contexto, só para os Promotores cujas posições a consulta devolveu.
 * INSERT OR IGNORE + índice único parcial (migration 0023) descartam a repetição, então o refresh de 15 s não cria linhas novas.
 * Devolve quantas linhas novas foram gravadas. Se falhar, o chamador não deve devolver as posições.
 */
export async function recordLocationAccess(
  db: D1Database,
  access: { companyId: string; viewerId: string; subjectIds: readonly string[]; context: string },
): Promise<number> {
  const subjects = [...new Set(access.subjectIds.filter((id) => typeof id === "string" && id.length > 0))];
  if (!subjects.length) return 0;
  const result = await db.prepare(`INSERT OR IGNORE INTO location_access_log (id,company_id,viewer_id,subject_id,context)
    SELECT lower(hex(randomblob(16))),?1,?2,value,?3 FROM json_each(?4)`)
    .bind(access.companyId, access.viewerId, access.context, JSON.stringify(subjects)).run();
  return Number(result.meta?.changes ?? 0);
}

export async function listLocationAccess(
  db: D1Database,
  companyId: string,
  paging: { page: number; pageSize: number; since?: string | null; until?: string | null; userId?: string | null },
): Promise<{ items: AccessLogItem[]; hasMore: boolean }> {
  const rows = await db.prepare(`SELECT a.id,a.accessed_at,a.viewer_id,vu.username AS viewer_name,a.subject_id,su.username AS subject_name,a.context
    FROM location_access_log a
    LEFT JOIN users vu ON vu.id=a.viewer_id AND vu.company_id=a.company_id
    LEFT JOIN users su ON su.id=a.subject_id AND su.company_id=a.company_id
    WHERE a.company_id=?1 AND (?4 IS NULL OR a.accessed_at>=datetime(?4)) AND (?5 IS NULL OR a.accessed_at<datetime(?5))
      AND (?6 IS NULL OR a.viewer_id=?6 OR a.subject_id=?6)
    ORDER BY a.accessed_at DESC,a.id LIMIT ?2 OFFSET ?3`)
    .bind(companyId, paging.pageSize + 1, (paging.page - 1) * paging.pageSize, paging.since ?? null, paging.until ?? null, paging.userId ?? null).all<AccessLogItem>();
  return { items: rows.results.slice(0, paging.pageSize), hasMore: rows.results.length > paging.pageSize };
}

export type PurgeResult = { journeys: number; visits: number; accessLog: number };

/**
 * Retenção provisória de 12 meses: zera coordenadas e precisão de Jornadas e Visitas antigas e apaga linhas antigas do registro
 * de acesso. Limitada a `batch` linhas por tabela por chamada, para caber numa requisição. NUNCA chamar de um GET: é chamada de
 * forma oportunista quando o Promotor encerra a Jornada (PATCH /journeys/:id/finish). A Empresa cujo ritmo de vencimento passar
 * do lote por encerramento recupera nos encerramentos seguintes.
 */
export async function purgeExpiredLocationData(db: D1Database, companyId: string, batch: number = RETENTION_PURGE_BATCH): Promise<PurgeResult> {
  const results = await db.batch([
    db.prepare(`UPDATE journeys SET started_latitude=NULL,started_longitude=NULL,started_accuracy=NULL,
        ended_latitude=NULL,ended_longitude=NULL,ended_accuracy=NULL
      WHERE id IN (SELECT id FROM journeys WHERE company_id=?1 AND local_date < date('now','-12 months')
        AND (started_latitude IS NOT NULL OR started_longitude IS NOT NULL OR started_accuracy IS NOT NULL
          OR ended_latitude IS NOT NULL OR ended_longitude IS NOT NULL OR ended_accuracy IS NOT NULL) LIMIT ?2)`).bind(companyId, batch),
    db.prepare(`UPDATE visits SET start_latitude=NULL,start_longitude=NULL,start_accuracy=NULL,
        end_latitude=NULL,end_longitude=NULL,end_accuracy=NULL
      WHERE id IN (SELECT id FROM visits WHERE company_id=?1 AND started_at < datetime('now','-12 months')
        AND (start_latitude IS NOT NULL OR start_longitude IS NOT NULL OR start_accuracy IS NOT NULL
          OR end_latitude IS NOT NULL OR end_longitude IS NOT NULL OR end_accuracy IS NOT NULL) LIMIT ?2)`).bind(companyId, batch),
    db.prepare(`DELETE FROM location_access_log WHERE rowid IN (SELECT rowid FROM location_access_log
      WHERE company_id=?1 AND accessed_at < datetime('now','-12 months') LIMIT ?2)`).bind(companyId, batch),
  ]);
  const changes = (index: number) => Number((results[index] as { meta?: { changes?: number } } | undefined)?.meta?.changes ?? 0);
  return { journeys: changes(0), visits: changes(1), accessLog: changes(2) };
}
