// Mostra, lado a lado, a versão da main e a que a produção está rodando: `npm run versoes`. Com `--homologacao`, inclui também a homologação (que só muda por publicação manual).
// Responde "o que eu fiz já está em produção?" sem abrir o GitHub. Só lê (git fetch, git log e o /api/health dos ambientes); não altera nada.
// Mudança só de documentação (docs/**, .scratch/**, *.md) não publica (deploy.yml); por isso "em dia" ignora esses commits.
// Com --strict, sai com código 1 se algum ambiente não estiver em dia (para usar em automação).
import { spawnSync } from "node:child_process";
import { WORKER_URLS, formatReport, judgeEnvironment, parseHealth } from "./versoes-lib.mjs";

const HEALTH_TIMEOUT_MS = 10_000;
const FETCH_TIMEOUT_MS = 25_000;
// Mesmos caminhos que o deploy.yml ignora: só o que muda código ou configuração conta como "publicação".
const CODE_ONLY = ["--", ".", ":(exclude)docs", ":(exclude).scratch", ":(exclude,glob)**/*.md"];
// A main publica só em produção (deploy.yml); a homologação entra na conferência apenas quando pedida.
const ENVIRONMENTS = [
  ...(process.argv.includes("--homologacao") ? [{ label: "homologação", mode: "staging" }] : []),
  { label: "produção", mode: "production" },
];

function git(args, timeout = 15_000) {
  const result = spawnSync("git", args, { encoding: "utf8", windowsHide: true, timeout });
  return { ok: result.status === 0, out: (result.stdout ?? "").trim(), err: (result.stderr ?? "").trim() };
}

async function readHealth(mode) {
  try {
    const response = await fetch(`${WORKER_URLS[mode]}/api/health?versoes=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
    return response.ok ? parseHealth(await response.json()) : null;
  } catch {
    return null;
  }
}

async function describeEnvironment({ label, mode }) {
  const health = await readHealth(mode);
  const version = health?.version ?? null;
  const resolved = version ? git(["rev-parse", "--verify", "-q", `${version}^{commit}`]) : { ok: false, out: "" };
  const full = resolved.ok ? resolved.out : null;
  const onMain = full ? git(["merge-base", "--is-ancestor", full, "origin/main"]).ok : false;
  const counted = full && onMain ? git(["rev-list", "--first-parent", "--count", `${full}..origin/main`, ...CODE_ONLY]) : null;
  const pending = counted?.ok ? Number(counted.out) : 0;
  const verdict = judgeEnvironment({ version, known: Boolean(full), onMain, pending });
  const subject = full ? git(["log", "-1", "--format=%s", full]).out : null;
  const missing = pending > 0 ? git(["log", "--first-parent", "--format=  %h %s", "-5", `${full}..origin/main`, ...CODE_ONLY]).out : "";
  const unreachable = health === null ? " (não consegui ler o /api/health)" : "";
  return { label, version, status: verdict.status, text: verdict.text + unreachable, subject, missing };
}

async function main() {
  if (!git(["rev-parse", "--is-inside-work-tree"]).ok) {
    console.error("[versoes] não é um repositório git.");
    return 2;
  }
  const fetched = git(["fetch", "origin", "--prune"], FETCH_TIMEOUT_MS);
  if (!fetched.ok) console.log(`[versoes] não consegui consultar o origin (${fetched.err.split("\n")[0] || "sem resposta"}): usando a última cópia local do origin/main, que pode estar desatualizada.`);
  const head = git(["rev-parse", "--short=7", "origin/main"]);
  if (!head.ok) {
    console.error("[versoes] não existe origin/main neste clone.");
    return 2;
  }
  const main = { sha: head.out, subject: git(["log", "-1", "--format=%s", "origin/main"]).out };
  const rows = [];
  for (const environment of ENVIRONMENTS) rows.push(await describeEnvironment(environment));

  console.log(formatReport({ main, rows }));
  for (const row of rows) {
    if (row.missing) console.log(`\nAinda não está em ${row.label}:\n${row.missing}`);
  }
  const allCurrent = rows.every((row) => row.status === "em-dia");
  console.log(allCurrent ? `\nTudo que está na main (com código) já está publicado ${rows.length > 1 ? "nos dois ambientes" : "em produção"}.` : "\nHá ambiente fora de dia ou sem informação: veja as linhas acima.");
  return process.argv.includes("--strict") && !allCurrent ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(`[versoes] erro inesperado: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
