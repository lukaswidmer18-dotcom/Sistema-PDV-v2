#!/usr/bin/env node
/**
 * Roda a suíte de contrato e imprime o estado de cada contrato: verde, falhando ou pendente de funcionalidade.
 * Sai com código 1 se algum contrato falhar ou faltar. "Pendente" nunca conta como verde: aparece como alerta
 * (e como `::warning::` no GitHub Actions), mas não derruba o PR por si só.
 * Como acrescentar um contrato: docs/runbooks/suite-de-contrato.md.
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Lista oficial: um contrato que não aparecer no resultado é tratado como falha, para ninguém apagar um sem perceber. */
export const CONTRACTS = {
  a: "Empresa A pedindo dado da Empresa B recebe \"não encontrado\"",
  b: "o Supervisor só enxerga as Regiões dele; a Diretoria só agregados",
  c: "login e sessão",
  d: "o aviso respeita preferências e nunca leva dado pessoal",
  e: "a fila offline nunca descarta registro",
  f: "handler assíncrono que falha devolve erro controlado",
  g: "o log nunca leva dado pessoal",
};
/** Arquivos da prova completa que contam para um contrato sem ter `describe` "Contrato (x)". */
const EXTRA_FILES = {
  a: ["isolation-api.test.ts", "company-database-fail-closed.test.ts", "control-database-usage.test.ts", "company-creation-flow.test.ts"],
};

export function contractOf(file, ancestorTitles) {
  const named = /^Contrato \((\w)\)/.exec(ancestorTitles[0] ?? "");
  if (named) return named[1];
  const name = file.replace(/\\/g, "/").split("/").pop();
  return Object.entries(EXTRA_FILES).find(([, files]) => files.includes(name))?.[0] ?? null;
}

export function summarize(testResults) {
  const state = Object.fromEntries(Object.keys(CONTRACTS).map((id) => [id, { passed: 0, failed: 0, pending: 0, failures: [], pendingTitles: [] }]));
  for (const file of testResults) {
    for (const test of file.assertionResults ?? []) {
      const id = contractOf(file.name, test.ancestorTitles ?? []);
      if (!id || !state[id]) continue;
      if (test.status === "passed") state[id].passed += 1;
      else if (test.status === "failed") { state[id].failed += 1; state[id].failures.push(test.fullName ?? test.title); }
      else if (test.status === "todo" || test.status === "pending" || test.status === "skipped") { state[id].pending += 1; state[id].pendingTitles.push(test.title); }
    }
    // arquivo que nem carregou (erro de import ou de sintaxe) derruba o contrato que ele deveria cobrir
    if (file.status === "failed" && !(file.assertionResults ?? []).length) {
      const id = contractOf(file.name, []) ?? /\/(\w)-[^/]*\.contract\.test\.ts$/.exec(file.name.replace(/\\/g, "/"))?.[1] ?? null;
      if (id && state[id]) { state[id].failed += 1; state[id].failures.push(`${file.name}: ${file.message ?? "não carregou"}`); }
    }
  }
  return Object.entries(CONTRACTS).map(([id, title]) => {
    const s = state[id];
    const total = s.passed + s.failed + s.pending;
    const status = s.failed > 0 ? "falhando" : total === 0 ? "ausente" : s.passed === 0 ? "pendente" : s.pending > 0 ? "verde com pendência" : "verde";
    return { id, title, status, ...s };
  });
}

function render(rows) {
  const lines = ["Contrato | Estado | Verdes | Falhando | Pendentes de funcionalidade", "--- | --- | --- | --- | ---"];
  for (const row of rows) lines.push(`(${row.id}) ${row.title} | ${row.status} | ${row.passed} | ${row.failed} | ${row.pending}`);
  return lines.join("\n");
}

function main() {
  const dir = mkdtempSync(join(tmpdir(), "contratos-"));
  const outputFile = join(dir, "resultado.json");
  try {
    const run = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "--config", "vitest.contracts.config.ts", "--reporter=json", `--outputFile=${outputFile}`], { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, NODE_NO_WARNINGS: "1" } });
    let json;
    try { json = JSON.parse(readFileSync(outputFile, "utf8")); } catch { console.error("A suíte de contrato não produziu resultado (o Vitest falhou ao iniciar)."); process.exit(1); }
    const rows = summarize(json.testResults);
    console.log(render(rows).replace(/ \| /g, "  |  "));
    const pending = rows.filter((row) => row.pending > 0);
    const broken = rows.filter((row) => row.status === "falhando" || row.status === "ausente");
    for (const row of pending) {
      console.log(`\nPENDENTE DE FUNCIONALIDADE no contrato (${row.id}): ${row.pending} teste(s) ainda não valem`);
      for (const title of row.pendingTitles) console.log(`  - ${title}`);
      if (process.env.GITHUB_ACTIONS) console.log(`::warning title=Contrato (${row.id}) pendente de funcionalidade::${row.pending} teste(s) de contrato ainda não valem. Pendente não é verde.`);
    }
    for (const row of broken) {
      console.log(`\n${row.status.toUpperCase()}: contrato (${row.id}) ${row.title}`);
      for (const failure of row.failures) console.log(`  - ${failure}`);
      if (process.env.GITHUB_ACTIONS) console.log(`::error title=Contrato (${row.id}) ${row.status}::${row.title}`);
    }
    if (process.env.GITHUB_STEP_SUMMARY) {
      const summary = ["## Suíte de contrato", "", "| Contrato | Estado | Verdes | Falhando | Pendentes |", "| --- | --- | ---: | ---: | ---: |",
        ...rows.map((row) => `| (${row.id}) ${row.title} | ${row.status} | ${row.passed} | ${row.failed} | ${row.pending} |`), "",
        pending.length ? "> Pendente de funcionalidade **não é verde**: o contrato está escrito, mas ainda não vale." : ""].join("\n");
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
    }
    process.exit(broken.length || run.status ? 1 : 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

import { pathToFileURL } from "node:url";
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
