/**
 * Nota média por período (ticket 12, item 1): média simples das notas das Visitas completas, sempre derivada de
 * `visit_scores`, nunca guardada por PDV, Promotor ou Região. Visita anulada, incompleta e sem nota ficam de fora.
 * Parâmetros: ?1 Empresa, ?2 início, ?3 fim e, no caminho do Supervisor, ?4 Região (mesma regra do Desempenho:
 * a Região da Visita é a da Jornada e, sem ela, a atual do Promotor).
 */
import { averageScore } from "./execution-score";

const FROM_SCORED = `FROM visit_scores s
  JOIN visits v ON v.id=s.visit_id AND v.company_id=s.company_id
  JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
  LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id`;
const VISIT_DAY = "COALESCE(v.local_date,substr(v.started_at,1,10))";
const VISIT_REGION = "COALESCE(j.region_id,u.region_id)";
const SCOPE = (regionScoped: boolean) =>
  `WHERE s.company_id=?1 AND v.status='COMPLETED' AND v.annulled_at IS NULL AND s.score IS NOT NULL AND ${VISIT_DAY} BETWEEN ?2 AND ?3${regionScoped ? ` AND ${VISIT_REGION}=?4` : ""}`;

export type ScoreFigures = { score: number | null; scoredVisits: number };
type SumRow = { id: string; name: string; clifor?: string | null; total: number; visits: number };
export type ScoreRow = ScoreFigures & { id: string; name: string; clifor?: string | null };
export type ScoreSummary = { total: ScoreFigures; promoters: ScoreRow[]; pdvs: ScoreRow[]; regions: ScoreRow[] };

export const scoreSqls = (regionScoped: boolean) => ({
  total: `SELECT 'total' AS id,'' AS name,COALESCE(SUM(s.score),0) AS total,COUNT(*) AS visits ${FROM_SCORED} ${SCOPE(regionScoped)}`,
  promoters: `SELECT v.promoter_id AS id,u.username AS name,SUM(s.score) AS total,COUNT(*) AS visits ${FROM_SCORED} ${SCOPE(regionScoped)} GROUP BY v.promoter_id,u.username`,
  pdvs: `SELECT v.pdv_id AS id,p.name AS name,p.clifor AS clifor,SUM(s.score) AS total,COUNT(*) AS visits ${FROM_SCORED}
    JOIN pdvs p ON p.id=v.pdv_id AND p.company_id=v.company_id ${SCOPE(regionScoped)} GROUP BY v.pdv_id,p.name,p.clifor`,
  regions: `SELECT g.id AS id,g.name AS name,SUM(s.score) AS total,COUNT(*) AS visits ${FROM_SCORED}
    JOIN regions g ON g.id=${VISIT_REGION} AND g.company_id=v.company_id ${SCOPE(regionScoped)} GROUP BY g.id,g.name`,
});

const figuresOf = (row: { total: number; visits: number }): ScoreFigures => {
  const visits = Number(row.visits);
  return { score: visits > 0 ? averageScore([Number(row.total) / visits]) : null, scoredVisits: visits };
};
const toRow = (row: SumRow): ScoreRow => ({ id: row.id, name: row.name, ...(row.clifor !== undefined ? { clifor: row.clifor } : {}), ...figuresOf(row) });
const byName = (a: ScoreRow, b: ScoreRow) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name, "pt-BR");

/** Soma e contagem por Região, para a Diretoria juntar Regiões pequenas sem expor Promotor nem PDV. */
export async function loadRegionScoreSums(db: D1Database, companyId: string, from: string, to: string): Promise<{ total: SumRow; regions: SumRow[] }> {
  const sql = scoreSqls(false);
  const [total, regions] = await Promise.all([
    db.prepare(sql.total).bind(companyId, from, to).first<SumRow>(),
    db.prepare(sql.regions).bind(companyId, from, to).all<SumRow>(),
  ]);
  return { total: total ?? { id: "total", name: "", total: 0, visits: 0 }, regions: regions.results };
}

export function figuresFromSums(rows: ReadonlyArray<{ total: number; visits: number }>): ScoreFigures {
  return figuresOf(rows.reduce((sum, row) => ({ total: sum.total + Number(row.total), visits: sum.visits + Number(row.visits) }), { total: 0, visits: 0 }));
}

/** Nota média por Promotor, PDV e Região para Admin (Empresa toda) e Supervisor (`regionId`: só a Região dele). */
export async function loadScoreSummary(db: D1Database, companyId: string, from: string, to: string, regionId?: string): Promise<ScoreSummary> {
  const sql = scoreSqls(Boolean(regionId));
  const params = regionId ? [companyId, from, to, regionId] : [companyId, from, to];
  const [total, promoters, pdvs, regions] = await Promise.all([
    db.prepare(sql.total).bind(...params).first<SumRow>(),
    db.prepare(sql.promoters).bind(...params).all<SumRow>(),
    db.prepare(sql.pdvs).bind(...params).all<SumRow>(),
    db.prepare(sql.regions).bind(...params).all<SumRow>(),
  ]);
  return {
    total: figuresOf(total ?? { total: 0, visits: 0 }),
    promoters: promoters.results.map(toRow).sort(byName),
    pdvs: pdvs.results.map(toRow).sort(byName),
    regions: regions.results.map(toRow).sort(byName),
  };
}
