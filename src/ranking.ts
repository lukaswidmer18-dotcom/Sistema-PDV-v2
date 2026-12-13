/**
 * Ranking dos Promotores (ticket 12, itens 14 e 15; ADR 0005).
 *
 * Dois componentes fixos e iguais em todas as Empresas: Nota média 50 e Cobertura 50.
 * - Nota média: média das notas das Visitas completas do período. Promotor com Rota fechada e nenhuma Visita com nota
 *   tem Nota média 0, sem redistribuir peso (na v1 o componente ausente saía da conta e premiava quem não registrava).
 * - Cobertura: paradas da Rota encerradas com Visita completa ÷ paradas encerradas. A Justificativa aprovada ainda não
 *   existe no sistema; quando existir, ela sai do denominador (item 9) e esta função não muda, porque recebe os números prontos.
 * - Só tem posição quem tem Cobertura com denominador maior que 0. Sem Rota fechada no período, o Promotor fica sem
 *   posição, com o motivo, em vez de ganhar 0 ou 100 por acaso.
 * - Sem mínimo de Visitas e sem ajuste por dificuldade de território na fase 1.
 */

export const RANKING_WEIGHTS = { score: 50, coverage: 50 } as const;

export type RankingInput = { id: string; name: string; planned: number; covered: number; score: number | null };
export type RankingEntry = {
  id: string;
  name: string;
  position: number;
  /** 0 a 100: 50% Nota média + 50% Cobertura, uma casa decimal. */
  rankScore: number;
  /** Nota média usada na conta (0 quando não há Visita com nota). */
  score: number;
  hasScoredVisits: boolean;
  /** Cobertura em porcentagem, uma casa decimal. */
  coverage: number;
  planned: number;
  covered: number;
};
export type RankingMiss = { id: string; name: string; reason: string };
export type Ranking = { entries: RankingEntry[]; unranked: RankingMiss[] };

export const NO_CLOSED_ROUTE_REASON = "sem Rota fechada no período";

const round1 = (value: number) => Math.round(value * 10) / 10;
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR");

export function buildRanking(rows: ReadonlyArray<RankingInput>): Ranking {
  const ranked: Array<Omit<RankingEntry, "position">> = [];
  const unranked: RankingMiss[] = [];
  for (const row of rows) {
    const planned = Number(row.planned);
    if (!(planned > 0)) { unranked.push({ id: row.id, name: row.name, reason: NO_CLOSED_ROUTE_REASON }); continue; }
    const covered = Math.min(Number(row.covered), planned);
    const coverage = covered / planned * 100;
    const hasScoredVisits = typeof row.score === "number" && Number.isFinite(row.score);
    const score = hasScoredVisits ? (row.score as number) : 0;
    ranked.push({
      id: row.id, name: row.name, hasScoredVisits, planned, covered,
      score, coverage: round1(coverage),
      rankScore: round1((score * RANKING_WEIGHTS.score + coverage * RANKING_WEIGHTS.coverage) / 100),
    });
  }
  ranked.sort((a, b) => b.rankScore - a.rankScore || b.coverage - a.coverage || byName(a, b));
  // Empate no mesmo valor divide a posição ("1, 2, 2, 4"): ordem alfabética não pode virar vantagem.
  const entries = ranked.map((entry, index): RankingEntry => {
    const previous = index > 0 ? ranked[index - 1] : null;
    const tied = previous !== null && previous.rankScore === entry.rankScore;
    return { ...entry, position: tied ? 0 : index + 1 };
  });
  for (let index = 1; index < entries.length; index += 1) {
    if (entries[index].position === 0) entries[index] = { ...entries[index], position: entries[index - 1].position };
  }
  return { entries, unranked: unranked.sort(byName) };
}
