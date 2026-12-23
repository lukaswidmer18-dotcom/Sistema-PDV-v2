/**
 * Em que ambiente este Worker roda, como o /api/health informa.
 * Homologação e produção têm bancos, Masters e Empresas separados e a tela é a mesma nos dois:
 * sem um aviso, dá para configurar e testar numa pensando que é a outra. Só "staging" muda a tela;
 * produção fica sem faixa, e qualquer valor desconhecido ou ausente conta como produção.
 */
export type EnvironmentName = "production" | "staging";

export const STAGING_BANNER_TEXT = "Homologação · dados de teste · não é a produção";
export const STAGING_TITLE_PREFIX = "[HOMOLOGAÇÃO] ";

export function normalizeEnvironment(value: unknown): EnvironmentName {
  return value === "staging" ? "staging" : "production";
}

/** Texto da faixa para a resposta do /api/health, ou null quando não há o que avisar. */
export function environmentBanner(health: unknown): string | null {
  if (typeof health !== "object" || health === null) return null;
  return normalizeEnvironment((health as { environment?: unknown }).environment) === "staging" ? STAGING_BANNER_TEXT : null;
}

/** Título da aba com o prefixo de homologação, sem repetir o prefixo se ele já estiver lá. */
export function titleWithEnvironment(title: string, banner: string | null): string {
  if (!banner || title.startsWith(STAGING_TITLE_PREFIX)) return title;
  return `${STAGING_TITLE_PREFIX}${title}`;
}

/**
 * Pergunta ao Worker em que ambiente está. Sem rede ou com resposta inválida, não há faixa:
 * o aviso é uma ajuda e nunca pode atrapalhar a abertura do app (que funciona offline).
 */
export async function loadEnvironmentBanner(fetcher: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await fetcher("/api/health", { cache: "no-store" });
    if (!response.ok) return null;
    return environmentBanner(await response.json());
  } catch {
    return null;
  }
}
