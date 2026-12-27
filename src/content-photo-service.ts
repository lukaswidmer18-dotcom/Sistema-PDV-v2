/**
 * Busca de Fotos da área Conteúdo (spec conteudo-do-painel, ticket 05).
 *
 * Devolve só identificadores e legenda; os bytes saem pela rota autenticada de foto da Visita. Entram fotos recebidas
 * (ou já expiradas) de Visitas completas e incompletas não anuladas: removida, rejeitada e aguardando bytes nunca entram.
 * Nenhuma consulta seleciona coordenada ou posição. Tudo é parametrizado e filtrado pela Empresa da sessão (?1).
 *
 * A Foto de fachada mostra o lugar onde o Promotor esteve (e trará a coordenada impressa quando a marca d'água for
 * gravada na imagem): pedi-la grava o registro de acesso à posição antes da resposta, e a falha da gravação falha a consulta.
 */
import { PHOTO_PAGE_SIZE, type PhotoKindChoice, type PhotoSearchFilters } from "./content-photo-domain";
import { VISIT_DAY, VISIT_REGION, escapeLike, type ContentScope } from "./content-report-service";
import { accessContext, recordLocationAccess } from "./gps-access";
import { PHOTO_RETENTION_MONTHS } from "./photo-r2-storage";
import { monthsBefore } from "./scheduled-time";

export type PhotoViewer = { id: string; supportMasterId: string | null };

export type PhotoItem = {
  id: string; visitId: string; day: string; capturedAt: string; startedAt: string | null;
  pdv: string; clifor: string | null; promoter: string; question: string | null; expired: boolean;
};

export type PhotoSearch = {
  generatedAt: string; from: string; to: string; kind: PhotoKindChoice;
  page: number; pageSize: number; hasMore: boolean; total: number; photos: PhotoItem[];
};

type Row = Omit<PhotoItem, "expired"> & { state: string; promoterId: string };

// O mesmo dia de `VISIT_DAY`, em dois ramos para o índice (company_id, local_date) servir aos dois; Visita antiga não tem data local.
const VISITS_IN_PERIOD = `v.rowid IN (SELECT rowid FROM visits WHERE company_id=?1 AND local_date BETWEEN ?2 AND ?3
  UNION ALL SELECT rowid FROM visits WHERE company_id=?1 AND local_date IS NULL AND substr(started_at,1,10) BETWEEN ?2 AND ?3)`;

function searchClause(scope: ContentScope, filters: PhotoSearchFilters): { sql: string; values: unknown[] } {
  const values: unknown[] = [scope.companyId, filters.from, filters.to, filters.kind];
  const statuses = filters.situation === "completed" ? "'COMPLETED'" : "'COMPLETED','INCOMPLETE'";
  // O `+` impede o SQLite de entrar pelo índice só de Empresa: a entrada é a lista de Visitas do período.
  let where = `+v.company_id=?1 AND f.photo_type=?4 AND f.upload_state IN ('RECEIVED','EXPIRED') AND f.removed_at IS NULL AND e.state='ACCEPTED'
    AND v.annulled_at IS NULL AND v.status IN (${statuses}) AND ${VISITS_IN_PERIOD}`;
  const add = (clause: string, value: unknown) => { values.push(value); where += ` AND ${clause.replace("?", `?${values.length}`)}`; };
  const regionId = scope.regionId ?? filters.regionId;
  if (regionId) add(`${VISIT_REGION}=?`, regionId);
  if (filters.promoterId) add("v.promoter_id=?", filters.promoterId);
  if (filters.pdvId) add("v.pdv_id=?", filters.pdvId);
  if (filters.question) add("trim(ci.label)=?", filters.question);
  if (filters.pdvQuery) {
    values.push(`%${escapeLike(filters.pdvQuery)}%`);
    where += ` AND (p.name LIKE ?${values.length} ESCAPE '\\' OR p.clifor LIKE ?${values.length} ESCAPE '\\')`;
  }
  // CROSS JOIN fixa a ordem: primeiro as Visitas do período, depois as fotos delas. Sem isso o SQLite percorre todas as fotos da Empresa.
  const sql = `FROM visits v
    CROSS JOIN visit_photos f ON f.company_id=v.company_id AND f.visit_id=v.id
    JOIN visit_events e ON e.id=f.event_id AND e.company_id=f.company_id
    JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
    JOIN pdvs p ON p.id=v.pdv_id AND p.company_id=v.company_id
    LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
    LEFT JOIN checklist_items ci ON ci.id=f.checklist_item_id AND ci.company_id=f.company_id
    WHERE ${where}`;
  return { sql, values };
}

export async function searchPhotos(db: D1Database, scope: ContentScope, filters: PhotoSearchFilters, viewer: PhotoViewer, now: Date = new Date()): Promise<PhotoSearch> {
  const clause = searchClause(scope, filters);
  const limitIndex = clause.values.length + 1;
  const [total, found] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS n ${clause.sql}`).bind(...clause.values).first<{ n: number }>(),
    db.prepare(`SELECT f.id AS id,f.visit_id AS visitId,${VISIT_DAY} AS day,f.captured_at AS capturedAt,v.started_at AS startedAt,p.name AS pdv,p.clifor AS clifor,
        u.username AS promoter,v.promoter_id AS promoterId,ci.label AS question,f.upload_state AS state
      ${clause.sql} ORDER BY f.captured_at DESC,f.id LIMIT ?${limitIndex} OFFSET ?${limitIndex + 1}`)
      .bind(...clause.values, PHOTO_PAGE_SIZE + 1, (filters.page - 1) * PHOTO_PAGE_SIZE).all<Row>(),
  ]);
  const page = found.results.slice(0, PHOTO_PAGE_SIZE);

  if (filters.kind === "facade") {
    await recordLocationAccess(db, {
      companyId: scope.companyId, viewerId: viewer.id, subjectIds: page.map((row) => row.promoterId), context: accessContext(viewer.supportMasterId),
    });
  }

  const cutoff = monthsBefore(now, PHOTO_RETENTION_MONTHS).toISOString();
  return {
    generatedAt: now.toISOString(),
    from: filters.from, to: filters.to, kind: filters.kind,
    page: filters.page, pageSize: PHOTO_PAGE_SIZE,
    hasMore: found.results.length > PHOTO_PAGE_SIZE,
    total: Number(total?.n ?? 0),
    photos: page.map(({ state, promoterId: _promoterId, ...row }) => ({ ...row, expired: state === "EXPIRED" || row.capturedAt < cutoff })),
  };
}
