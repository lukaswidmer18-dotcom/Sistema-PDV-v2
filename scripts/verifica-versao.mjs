// Último passo do deploy de cada ambiente: confere se o /api/health já informa a versão do commit que acabou de subir.
// Se não informar, o run fica vermelho e o texto diz o que foi visto; assim "publicou" deixa de ser só "o comando terminou".
// Uso: node scripts/verifica-versao.mjs --mode production --sha <commit> [--attempts 12] [--wait 10]
// Códigos de saída: 0 versão certa no ar, 1 versão errada ou sem resposta depois das tentativas, 2 uso inválido.
import { WORKER_URLS, judgePublished, parseHealth } from "./versoes-lib.mjs";

const HEALTH_TIMEOUT_MS = 10_000;

function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const sleep = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

async function readHealth(mode) {
  try {
    const response = await fetch(`${WORKER_URLS[mode]}/api/health?verifica=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
    return response.ok ? parseHealth(await response.json()) : null;
  } catch {
    return null;
  }
}

function fail(message) {
  // Anotação do GitHub Actions: aparece no topo da página do run, sem precisar abrir o log.
  if (process.env.GITHUB_ACTIONS) console.error(`::error title=Versão publicada::${message}`);
  console.error(`[verifica-versao] ${message}`);
}

async function main() {
  const mode = option("mode");
  const sha = option("sha", process.env.GITHUB_SHA);
  const attempts = Number(option("attempts", "12"));
  const wait = Number(option("wait", "10"));
  if (!WORKER_URLS[mode]) {
    fail(`--mode precisa ser staging ou production (recebi ${JSON.stringify(mode)}).`);
    return 2;
  }
  if (!Number.isInteger(attempts) || attempts < 1 || !Number.isFinite(wait) || wait < 0) {
    fail("--attempts deve ser um inteiro maior que 0 e --wait um número de segundos.");
    return 2;
  }

  let last = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    last = judgePublished({ mode, expectedSha: sha, health: await readHealth(mode) });
    console.log(`[verifica-versao] tentativa ${attempt}/${attempts}: ${last.message}`);
    if (last.ok) return 0;
    if (!last.retry) break;
    if (attempt < attempts) await sleep(wait);
  }
  fail(`${mode} NÃO está na versão publicada. ${last.message}`);
  return 1;
}

try {
  process.exitCode = await main();
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
}
