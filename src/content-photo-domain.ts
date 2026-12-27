/**
 * Busca de Fotos da área Conteúdo (spec conteudo-do-painel, ticket 05).
 * Módulo puro, usado pelo servidor e pela tela: filtros e endereço.
 *
 * A Foto de fachada mostra onde o Promotor esteve, por isso fica fora da busca padrão e só vem quando pedida.
 */
import { parseReportFilters, reportSearchParams, type ContentFilters, type ReportSpec } from "./content-report-domain";

export const PHOTO_PAGE_SIZE = 24;
/** Mesmo limite do texto de um item do Checklist. */
export const PHOTO_QUESTION_MAX = 240;

export type PhotoView = "gallery";
export type PhotoKindChoice = "checklist" | "facade";

export const PHOTO_SPEC: ReportSpec<PhotoView> = { defaultView: "gallery", views: { gallery: { default: "day", dir: "desc", keys: ["day"] } } };

export type PhotoSearchFilters = ContentFilters<PhotoView> & {
  /** Texto do item do Checklist: vale para todas as versões que o escrevem igual. */
  question: string | null;
  kind: PhotoKindChoice;
};
export type PhotoFiltersResult = { ok: true; value: PhotoSearchFilters } | { ok: false; error: string };

export function parsePhotoSearchFilters(query: Readonly<Record<string, string | undefined>>, today: string): PhotoFiltersResult {
  const common = parseReportFilters(query, today, PHOTO_SPEC);
  if (!common.ok) return common;
  const requested = query.foto ?? "";
  if (requested !== "" && requested !== "fachada") return { ok: false, error: "Tipo de foto inválido." };
  const kind: PhotoKindChoice = requested === "fachada" ? "facade" : "checklist";
  const question = (query.question ?? "").trim();
  if (question.length > PHOTO_QUESTION_MAX) return { ok: false, error: "Pergunta do Checklist inválida." };
  // A fachada não responde a pergunta nenhuma.
  return { ok: true, value: { ...common.value, kind, question: kind === "facade" ? null : question || null } };
}

/** Endereço dos filtros de Fotos: só o que difere do padrão. */
export function photoSearchParams(filters: PhotoSearchFilters, today: string): URLSearchParams {
  const params = reportSearchParams(filters, today, PHOTO_SPEC);
  if (filters.kind === "facade") params.set("foto", "fachada");
  else if (filters.question) params.set("question", filters.question);
  return params;
}
