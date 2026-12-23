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
 * Versão publicada: o deploy grava o commit em APP_VERSION e o /api/health devolve os 7 primeiros caracteres.
 * Só aceita commit (7 a 40 caracteres hexadecimais); qualquer outra coisa (vazio, "dev" do desenvolvimento local, texto solto) vira null,
 * para nunca ecoar na resposta nem na tela um valor que não seja uma versão.
 */
export function normalizeVersion(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^[0-9a-f]{7,40}$/i);
  return match ? match[0].slice(0, 7).toLowerCase() : null;
}

export interface EnvironmentInfo {
  environment: EnvironmentName;
  version: string | null;
}

const ENVIRONMENT_LABELS: Record<EnvironmentName, string> = { production: "Produção", staging: "Homologação" };

/** Ambiente e versão lidos do /api/health, ou null quando a resposta não é um objeto. Worker antigo (sem version) vem com versão null. */
export function environmentInfo(health: unknown): EnvironmentInfo | null {
  if (typeof health !== "object" || health === null) return null;
  const { environment, version } = health as { environment?: unknown; version?: unknown };
  return { environment: normalizeEnvironment(environment), version: normalizeVersion(version) };
}

/** Texto do carimbo ("Produção · versão 93a647f"), ou null quando não há versão para mostrar. */
export function versionStampText(info: EnvironmentInfo | null): string | null {
  if (!info || !info.version) return null;
  return `${ENVIRONMENT_LABELS[info.environment]} · versão ${info.version}`;
}

/** Lê o /api/health. Sem rede, com erro ou com corpo inválido devolve null: o carimbo é uma ajuda e nunca atrapalha o app (que abre offline). */
export async function loadEnvironmentInfo(fetcher: typeof fetch = fetch): Promise<EnvironmentInfo | null> {
  try {
    const response = await fetcher("/api/health", { cache: "no-store" });
    if (!response.ok) return null;
    return environmentInfo(await response.json());
  } catch {
    return null;
  }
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
