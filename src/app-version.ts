/**
 * Versão do app e versão mínima que o servidor aceita (spec fila-offline, tarefa 04). O app manda a própria versão em todo pedido
 * (`x-app-version`) e o servidor devolve a mínima em toda resposta (`x-min-app-version`). Abaixo da mínima o app não inicia Visita nova,
 * mas continua enviando a fila: nada que já foi registrado se perde por causa da versão.
 *
 * `APP_VERSION` sobe quando uma mudança no servidor deixa de funcionar com o app antigo. A mínima vem da variável `MIN_APP_VERSION` do
 * Worker; sobe-se a mínima só depois de o app novo estar publicado, e só quando o app antigo não pode mais iniciar Visita.
 */
export const APP_VERSION = 1;
export const DEFAULT_MIN_APP_VERSION = 1;
export const APP_VERSION_HEADER = "x-app-version";
export const MIN_APP_VERSION_HEADER = "x-min-app-version";

const parseVersion = (value: unknown): number | null => {
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text !== "string" || !/^[1-9][0-9]{0,8}$/.test(text)) return null;
  return Number(text);
};

/** Lê o inteiro positivo de um cabeçalho de versão; `null` para ausente ou ilegível. */
export const parseVersionHeader = (value: string | null | undefined): number | null => parseVersion(value);

/** A versão mínima configurada no Worker. Valor ausente, ilegível, zero ou negativo cai no padrão: configuração errada nunca bloqueia todo mundo. */
export function minAppVersionOf(env: Record<string, unknown> | undefined): number {
  return parseVersion(env?.MIN_APP_VERSION) ?? DEFAULT_MIN_APP_VERSION;
}

/** O app que mandou `clientVersion` está abaixo da mínima? Sem versão ou com versão ilegível não se barra: só quem declara uma versão velha. */
export function isBelowMinimum(clientVersion: string | null | undefined, minimum: number): boolean {
  const version = parseVersion(clientVersion);
  return version !== null && version < minimum;
}

export const APP_OUTDATED_MESSAGE = "Esta versão do aplicativo é antiga demais para iniciar uma Visita. Atualize o aplicativo (feche e abra de novo com internet); o que você já registrou continua guardado e será enviado.";
