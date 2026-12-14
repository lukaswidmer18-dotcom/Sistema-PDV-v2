/**
 * Parte pura do Termo de ciência (spec acesso-e-termo, ticket 01): tipos, validação do texto e decisão de tela.
 * Sem banco e sem Worker: o app do Promotor importa este arquivo; o acesso ao banco está em src/consent-term.ts.
 */

export const CONSENT_TITLE_MAX = 160;
export const CONSENT_BODY_MAX = 20000;

export type ConsentTerm = { id: string; versionNumber: number; title: string; body: string; publishedAt: string };
export type ConsentAcceptance = { versionNumber: number; acceptedAt: string; deviceLabel: string | null };

/** Estado do termo para quem precisa aceitar: o que o app lê para decidir a tela. */
export type ConsentState =
  | { status: "missing" }
  | { status: "pending"; term: ConsentTerm }
  | { status: "accepted"; term: ConsentTerm; acceptedAt: string };

export type TermInput = { title: string; body: string };

/** Texto novo vindo do Master: título e corpo obrigatórios, com limite. Devolve a mensagem legível do primeiro problema. */
export function validateTermInput(raw: { title?: unknown; body?: unknown }): { ok: true; value: TermInput } | { ok: false; error: string } {
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  const body = typeof raw.body === "string" ? raw.body.trim() : "";
  if (!title) return { ok: false, error: "Informe o título do termo" };
  if (title.length > CONSENT_TITLE_MAX) return { ok: false, error: `O título do termo aceita até ${CONSENT_TITLE_MAX} caracteres` };
  if (!body) return { ok: false, error: "Informe o texto do termo" };
  if (body.length > CONSENT_BODY_MAX) return { ok: false, error: `O texto do termo aceita até ${CONSENT_BODY_MAX} caracteres` };
  return { ok: true, value: { title, body } };
}

/**
 * Qual tela o app abre para o Promotor, só pelo estado do termo (`null`: ainda não conferido, por exemplo sem conexão).
 * A permissão de localização do navegador só é pedida depois do aceite.
 */
export type EntryScreen = "checking" | "term_missing" | "show_term" | "journey";
export function entryScreen(state: ConsentState | null): EntryScreen {
  if (!state) return "checking";
  if (state.status === "missing") return "term_missing";
  return state.status === "pending" ? "show_term" : "journey";
}
