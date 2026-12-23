// Regras de `versoes.mjs` (compara a main com o que cada ambiente roda) e de `verifica-versao.mjs` (confere o ambiente no fim do deploy).
// Funções puras: sem git, sem disco, sem rede.

/** Endereço público de cada ambiente (o /api/health responde nele). */
export const WORKER_URLS = {
  production: "https://sistema-pdv-v2.lukaswidmer18.workers.dev",
  staging: "https://sistema-pdv-v2-staging.lukaswidmer18.workers.dev",
};

/** Os 7 primeiros caracteres de um commit (7 a 40 hexadecimais), em minúsculas; null se não for commit. */
export function shortSha(value) {
  const match = String(value ?? "").trim().match(/^[0-9a-f]{7,40}$/i);
  return match ? match[0].slice(0, 7).toLowerCase() : null;
}

/** Lê a resposta do /api/health: { environment, version }, ou null quando não for uma resposta saudável. */
export function parseHealth(body) {
  if (typeof body !== "object" || body === null || body.ok !== true) return null;
  const environment = body.environment === "staging" || body.environment === "production" ? body.environment : null;
  return { environment, version: shortSha(body.version) };
}

/**
 * Resultado da checagem no fim do deploy: o ambiente está rodando o commit que acabou de subir?
 * Devolve { ok, retry, message }. `retry` diz se vale tentar de novo (o ambiente pode estar levando alguns segundos para trocar de versão);
 * endereço que responde como outro ambiente é erro na hora.
 */
export function judgePublished({ mode, expectedSha, health }) {
  const expected = shortSha(expectedSha);
  if (!expected) throw new Error(`Commit esperado inválido: ${JSON.stringify(expectedSha)}. Passe a SHA do commit publicado.`);
  if (!health) return { ok: false, retry: true, message: "Não consegui ler o /api/health do ambiente." };
  if (health.environment !== mode) {
    return { ok: false, retry: false, message: `O endereço respondeu como "${health.environment ?? "ambiente desconhecido"}", mas o esperado era "${mode}".` };
  }
  if (!health.version) return { ok: false, retry: true, message: "O ambiente ainda não informa versão (o Worker antigo pode estar no ar)." };
  if (health.version !== expected) return { ok: false, retry: true, message: `O ambiente está na versão ${health.version}, mas o commit publicado é ${expected}.` };
  return { ok: true, retry: false, message: `${mode} está na versão ${expected}.` };
}

/**
 * Situação de um ambiente em relação à main.
 * version: versão que o ambiente informa (null = sem carimbo); known: o clone conhece esse commit; onMain: ele faz parte da história da main;
 * pending: quantos commits da main que mudaram código (não só docs) o ambiente ainda não tem.
 */
export function judgeEnvironment({ version, known, onMain, pending }) {
  if (!version) return { status: "sem-carimbo", text: "sem carimbo de versão (Worker publicado antes do carimbo, ou fora do ar)" };
  if (!known) return { status: "desconhecida", text: `o clone não conhece o commit ${version}: rode git fetch e tente de novo` };
  if (!onMain) return { status: "fora-da-main", text: "a versão publicada não faz parte da main (publicada de outra branch?)" };
  if (pending === 0) return { status: "em-dia", text: "em dia com a main" };
  return { status: "atras", text: `${pending} publicação(ões) da main ainda não chegou(aram)` };
}

const MARKERS = { "em-dia": "OK", atras: "ATRASADO", "sem-carimbo": "SEM CARIMBO", desconhecida: "?", "fora-da-main": "ATENÇÃO" };

/** Texto do relatório do `npm run versoes`: a main e um ambiente por linha. */
export function formatReport({ main, rows }) {
  const width = Math.max(4, ...rows.map((row) => row.label.length));
  const line = (label, sha, marker, text) => `${label.padEnd(width)}  ${(sha ?? "-------").padEnd(7)}  ${marker.padEnd(11)}  ${text}`;
  const lines = [line("main", main.sha, "", main.subject ?? "")];
  for (const row of rows) {
    const detail = [row.text, row.subject].filter(Boolean).join(" · ");
    lines.push(line(row.label, row.version, MARKERS[row.status] ?? "?", detail));
  }
  return lines.map((text) => text.trimEnd()).join("\n");
}
