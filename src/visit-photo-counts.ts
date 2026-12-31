/**
 * Fotos de cada Visita na lista do painel: quantas o encerramento exige e quantas delas já vieram. Segue a regra de
 * `PATCH /visits/:id/finish`: fachada, o mínimo de cada item de Foto obrigatório do Checklist fixado na Visita e uma foto por
 * resposta que pede foto (item obrigatório ou já respondido). Só lê os registros, nunca os bytes.
 */

export type VisitPhotoCount = {
  /** Fotos que o encerramento exige. */
  required: number;
  /** Das exigidas, quantas vieram. Foto a mais num item não compensa a falta em outro. */
  met: number;
  /** Fotos além do exigido. */
  extra: number;
  /** Registradas cujos bytes ainda não chegaram. */
  waiting: number;
};

export type PhotoRequirementItem = {
  id: string;
  answerType: string;
  required: boolean;
  minPhotos: number | null;
  photoRequired: boolean;
  answered: boolean;
};

/** Fotos de um mesmo lugar da Visita: um item do Checklist, ou a fachada (`itemId` nulo). */
export type SentPhotoGroup = { itemId: string | null; count: number; waiting: number };

function neededBy(item: PhotoRequirementItem): number {
  if (item.answerType === "photo") return item.required ? Math.max(item.minPhotos ?? 0, 1) : 0;
  return item.photoRequired && (item.required || item.answered) ? 1 : 0;
}

export function countVisitPhotos(items: readonly PhotoRequirementItem[], sent: readonly SentPhotoGroup[]): VisitPhotoCount {
  const needs = new Map<string | null, number>([[null, 1], ...items.map((item) => [item.id, neededBy(item)] as const)]);
  const required = [...needs.values()].reduce((total, need) => total + need, 0);
  const met = sent.reduce((total, group) => total + Math.min(group.count, needs.get(group.itemId) ?? 0), 0);
  const all = sent.reduce((total, group) => total + group.count, 0);
  return { required, met, extra: all - met, waiting: sent.reduce((total, group) => total + group.waiting, 0) };
}

type ItemRow = { visit_id: string; id: string; answer_type: string; required: number; min_photos: number | null; photo_required: number; answered: number };
type PhotoRow = { visit_id: string; item_id: string | null; count: number; waiting: number };

function byVisit<Row extends { visit_id: string }, Value>(rows: readonly Row[], read: (row: Row) => Value): Map<string, Value[]> {
  return rows.reduce((groups, row) => groups.set(row.visit_id, [...(groups.get(row.visit_id) ?? []), read(row)]), new Map<string, Value[]>());
}

/** A conta das Visitas de uma página, em duas consultas. Os ids vão num JSON só: o D1 limita os parâmetros por consulta. */
export async function loadVisitPhotoCounts(db: D1Database, companyId: string, visitIds: readonly string[]): Promise<Map<string, VisitPhotoCount>> {
  if (!visitIds.length) return new Map();
  const ids = JSON.stringify(visitIds);
  const [items, photos] = await Promise.all([
    db.prepare(`SELECT v.id AS visit_id,i.id,i.answer_type,i.required,i.min_photos,i.photo_required,a.id IS NOT NULL AS answered
      FROM visits v
      JOIN checklist_items i ON i.company_id=v.company_id AND i.checklist_version_id=v.checklist_version_id AND i.active=1
      LEFT JOIN visit_checklist_answers a ON a.company_id=v.company_id AND a.visit_id=v.id AND a.checklist_item_id=i.id
      WHERE v.company_id=?1 AND v.id IN (SELECT value FROM json_each(?2))`).bind(companyId, ids).all<ItemRow>(),
    db.prepare(`SELECT visit_id,CASE WHEN photo_type='facade' THEN NULL ELSE checklist_item_id END AS item_id,COUNT(*) AS count,SUM(upload_state='WAITING') AS waiting
      FROM visit_photos WHERE company_id=?1 AND visit_id IN (SELECT value FROM json_each(?2)) AND upload_state IN ('WAITING','RECEIVED','EXPIRED')
      GROUP BY visit_id,item_id`).bind(companyId, ids).all<PhotoRow>(),
  ]);
  const itemsByVisit = byVisit(items.results, (row): PhotoRequirementItem => ({
    id: row.id, answerType: row.answer_type, required: Boolean(row.required), minPhotos: row.min_photos, photoRequired: Boolean(row.photo_required), answered: Boolean(row.answered),
  }));
  const photosByVisit = byVisit(photos.results, (row): SentPhotoGroup => ({ itemId: row.item_id, count: Number(row.count), waiting: Number(row.waiting) }));
  return new Map(visitIds.map((id) => [id, countVisitPhotos(itemsByVisit.get(id) ?? [], photosByVisit.get(id) ?? [])]));
}

/** A conta lê uma linha por item do Checklist de cada Visita: em lotes, a memória do servidor não cresce com a lista. */
const PHOTO_COUNT_BATCH = 2_000;

export async function loadVisitPhotoCountsInBatches(db: D1Database, companyId: string, visitIds: readonly string[]): Promise<Map<string, VisitPhotoCount>> {
  const counts: Array<[string, VisitPhotoCount]> = [];
  for (let start = 0; start < visitIds.length; start += PHOTO_COUNT_BATCH) {
    counts.push(...(await loadVisitPhotoCounts(db, companyId, visitIds.slice(start, start + PHOTO_COUNT_BATCH))));
  }
  return new Map(counts);
}
