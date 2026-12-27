import { isRealCalendarDate } from "./visit-domain";

/**
 * Filtros de GET /api/visits (tela Visitas do painel): período pela data local da Visita, Promotor, situação e busca
 * por PDV (nome ou Clifor). Sem nenhum filtro a lista é a de antes. O escopo (Empresa, Região do Supervisor, Promotor
 * dono) continua montado na rota; estes filtros só estreitam o que o perfil já pode ler.
 */

export const VISIT_STATUSES = ["IN_PROGRESS", "COMPLETED", "INCOMPLETE", "NOT_ATTENDED"] as const;
export type VisitStatus = (typeof VISIT_STATUSES)[number];
/** Opções do filtro Situação: os estados e "Anulada", que não é estado, é a marca do Admin (ticket 14). */
export const VISIT_FILTER_STATUSES = [...VISIT_STATUSES, "ANNULLED"] as const;
export type VisitFilterStatus = (typeof VISIT_FILTER_STATUSES)[number];

export interface VisitListFilters {
  /** AAAA-MM-DD ou vazio. */
  readonly from: string;
  /** AAAA-MM-DD ou vazio. */
  readonly to: string;
  readonly promoterId: string;
  readonly status: VisitFilterStatus | "";
  /** Texto buscado no nome ou no Clifor do PDV. */
  readonly q: string;
}

export type VisitListFiltersResult =
  | { readonly ok: true; readonly value: VisitListFilters }
  | { readonly ok: false; readonly error: string };

const TEXT_MAX = 80;

type QueryReader = (name: string) => string | undefined;

const clean = (raw: string | undefined): string => (raw ?? "").trim().slice(0, TEXT_MAX);

export function parseVisitListFilters(read: QueryReader): VisitListFiltersResult {
  const from = (read("from") ?? "").trim();
  const to = (read("to") ?? "").trim();
  if ((from && !isRealCalendarDate(from)) || (to && !isRealCalendarDate(to))) return { ok: false, error: "Informe datas válidas no filtro de período" };
  if (from && to && to < from) return { ok: false, error: "A data final não pode ser anterior à data inicial" };
  const status = (read("status") ?? "").trim();
  if (status && !(VISIT_FILTER_STATUSES as readonly string[]).includes(status)) return { ok: false, error: "Situação da Visita inválida" };
  return { ok: true, value: { from, to, promoterId: clean(read("promoterId")), status: status as VisitFilterStatus | "", q: clean(read("q")) } };
}

export const escapeLike = (text: string): string => text.replace(/[\\%_]/g, (char) => `\\${char}`);

const VISIT_DAY = "COALESCE(v.local_date, substr(v.started_at, 1, 10))";

/**
 * Condições SQL (cada uma começa com AND) e valores, na mesma ordem. `firstIndex` é o próximo parâmetro livre da consulta
 * (`?N`); os valores nunca entram no texto do SQL. Com `hideAnnulled` (painel), a Visita anulada só aparece no filtro "Anulada".
 */
export function visitFilterSql(filters: VisitListFilters, firstIndex: number, hideAnnulled = false): { sql: string; values: string[] } {
  const parts: string[] = [];
  const values: string[] = [];
  const next = (value: string): string => {
    values.push(value);
    return `?${firstIndex + values.length - 1}`;
  };
  if (filters.from) parts.push(`AND ${VISIT_DAY} >= ${next(filters.from)}`);
  if (filters.to) parts.push(`AND ${VISIT_DAY} <= ${next(filters.to)}`);
  if (filters.promoterId) parts.push(`AND v.promoter_id = ${next(filters.promoterId)}`);
  if (filters.status === "ANNULLED") parts.push("AND v.annulled_at IS NOT NULL");
  else {
    if (filters.status) parts.push(`AND v.status = ${next(filters.status)}`);
    if (hideAnnulled) parts.push("AND v.annulled_at IS NULL");
  }
  if (filters.q) {
    const pattern = `%${escapeLike(filters.q)}%`;
    parts.push(`AND (p.name LIKE ${next(pattern)} ESCAPE '\\' OR p.clifor LIKE ${next(pattern)} ESCAPE '\\')`);
  }
  return { sql: parts.join("\n      "), values };
}
