/**
 * Linhas da exportação de Visitas (spec pendencias-e-paineis, ticket 08): os filtros e o escopo da tela Visitas, sem
 * paginação e sem nenhuma coordenada ou identificador interno.
 */
import { EXPORT_MAX_ROWS, type ExportPayload, type ExportRow } from "./export-domain";
import { isMissedStop, missedStopReason } from "./missed-stops-model";
import { parseVisitListFilters, type VisitFilterStatus, type VisitListFilters } from "./visit-list-filters";
import { loadVisitList } from "./visit-list-service";
import { loadVisitPhotoCounts, type VisitPhotoCount } from "./visit-photo-counts";

export type ExportScope = { companyId: string; viewerId: string; /** Região do Supervisor; null para o Admin. */ regionId: string | null };

export type ExportResult =
  | { ok: true; rows: ExportRow[]; filters: ExportPayload["filters"]; columns?: ExportPayload["columns"] }
  | { ok: false; status: 400 | 403 | 404 | 413; error: string };

const STATUS_LABELS: Record<VisitFilterStatus, string> = {
  IN_PROGRESS: "Em andamento", COMPLETED: "Concluída", INCOMPLETE: "Incompleta", NOT_ATTENDED: "Não visitada", ANNULLED: "Anulada",
};

const shown = (day: string) => day.split("-").reverse().join("/");

/** A conta das fotos lê uma linha por item do Checklist de cada Visita: em lotes, a memória do servidor não cresce com o arquivo. */
const PHOTO_COUNT_BATCH = 2_000;

async function photoCountsInBatches(db: D1Database, companyId: string, visitIds: readonly string[]) {
  const counts: Array<[string, VisitPhotoCount]> = [];
  for (let start = 0; start < visitIds.length; start += PHOTO_COUNT_BATCH) {
    counts.push(...(await loadVisitPhotoCounts(db, companyId, visitIds.slice(start, start + PHOTO_COUNT_BATCH))));
  }
  return new Map(counts);
}

function periodLabel({ from, to }: VisitListFilters): string {
  if (from && to) return `${shown(from)} a ${shown(to)}`;
  if (from) return `desde ${shown(from)}`;
  if (to) return `até ${shown(to)}`;
  return "Todas as datas";
}

/** O nome do Promotor filtrado, só se o perfil pode vê-lo. */
async function promoterLabel(db: D1Database, scope: ExportScope, promoterId: string): Promise<string> {
  if (!promoterId) return "Todos";
  const row = await db.prepare("SELECT username FROM users WHERE id=?1 AND company_id=?2 AND (?3 IS NULL OR region_id=?3)")
    .bind(promoterId, scope.companyId, scope.regionId).first<{ username: string }>();
  return row?.username ?? "Não encontrado";
}

export async function exportVisits(db: D1Database, scope: ExportScope, query: URLSearchParams): Promise<ExportResult> {
  const filtering = parseVisitListFilters((name) => query.get(name) ?? undefined);
  if (!filtering.ok) return { ok: false, status: 400, error: filtering.error };
  const filters = filtering.value;
  const { rows, hasMore } = await loadVisitList(db, {
    companyId: scope.companyId, viewerId: scope.viewerId, scope: scope.regionId ? "region" : "company", filters,
    window: { offset: 0, size: EXPORT_MAX_ROWS }, withStops: ["", "NOT_ATTENDED"].includes(filters.status), showLocation: false,
  });
  if (hasMore) return { ok: false, status: 413, error: `A exportação passa de ${EXPORT_MAX_ROWS.toLocaleString("pt-BR")} linhas. Reduza o período ou filtre por Promotor.` };
  const photos = await photoCountsInBatches(db, scope.companyId, rows.filter((row) => !isMissedStop(row)).map((row) => String(row.id)));
  const region = scope.regionId
    ? await db.prepare("SELECT name FROM regions WHERE id=?1 AND company_id=?2").bind(scope.regionId, scope.companyId).first<{ name: string }>()
    : null;
  return {
    ok: true,
    filters: [
      ["Período", periodLabel(filters)],
      ["Promotor", await promoterLabel(db, scope, filters.promoterId)],
      ["Situação", filters.status ? STATUS_LABELS[filters.status] : "Todas (sem as anuladas)"],
      ["PDV", filters.q || "Todos"],
      ["Escopo", scope.regionId ? `Região ${region?.name ?? "do Supervisor"}` : "Empresa inteira"],
    ],
    rows: rows.map((row): ExportRow => {
      const base = { promoter: String(row.promoter_name), pdv: String(row.pdv_name), clifor: String(row.clifor ?? ""), status: String(row.status) };
      if (isMissedStop(row)) {
        return { ...base, day: row.local_date, startedAt: null, completedAt: null, annulled: false, sequence: null, boxes: null, photosMet: null, photosRequired: null, reason: missedStopReason(row) };
      }
      const count = photos.get(String(row.id));
      return {
        ...base,
        day: String(row.local_date ?? row.started_at ?? "").slice(0, 10),
        startedAt: (row.started_at as string | null) ?? null,
        completedAt: (row.completed_at as string | null) ?? null,
        annulled: Boolean(row.annulled_at),
        sequence: (row.sequence_mark as string | null) ?? null,
        boxes: (row.boxes_generated as number | null) ?? null,
        photosMet: count?.met ?? null,
        photosRequired: count?.required ?? null,
        reason: String(row.annulment_reason || row.incomplete_reason || ""),
      };
    }),
  };
}
