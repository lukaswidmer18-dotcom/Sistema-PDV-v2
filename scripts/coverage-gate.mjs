// Portão de cobertura das regras de negócio (ticket 12 da infra-e-entrega).
//   node scripts/coverage-gate.mjs lista    confere `coverage-rules.json` contra os arquivos de src/ (rápido, sem testes)
//   node scripts/coverage-gate.mjs medida   lê coverage/coverage-summary.json (gerado por `npm run test:coverage`) e aplica a meta
// Execução única, sem watch, sem rede e sem segredo. No GitHub Actions escreve o resumo em $GITHUB_STEP_SUMMARY.
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkRulesList, evaluateCoverage, renderSummary } from "./coverage-gate-lib.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const rules = JSON.parse(readFileSync(join(root, "coverage-rules.json"), "utf8"));
const today = new Date().toISOString().slice(0, 10);
const mode = process.argv[2];

function listSourceFiles() {
  return readdirSync(join(root, "src"))
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".d.ts"))
    .map((name) => `src/${name}`)
    .sort();
}

function publish(markdown) {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
}

if (mode === "lista") {
  const { errors } = checkRulesList({ sourceFiles: listSourceFiles(), rules, today });
  if (errors.length > 0) {
    for (const error of errors) console.error(`::error::${error}`);
    publish(`## Lista de módulos de regra com problema\n\n${errors.map((error) => `- ${error}`).join("\n")}\n`);
    console.error(`\nA lista de módulos de regra (coverage-rules.json) tem ${errors.length} problema(s).`);
    process.exit(1);
  }
  console.log(`Lista de módulos de regra ok: ${rules.modules.length} módulos medidos, ${listSourceFiles().length - rules.modules.length} arquivos fora de propósito.`);
} else if (mode === "medida") {
  const summaryPath = join(root, "coverage", "coverage-summary.json");
  if (!existsSync(summaryPath)) {
    console.error("::error::coverage/coverage-summary.json não existe. Rode `npm run test:coverage`, que gera o relatório e aplica a meta.");
    process.exit(1);
  }
  const result = evaluateCoverage({ summary: JSON.parse(readFileSync(summaryPath, "utf8")), rules, today });
  const markdown = renderSummary(result);
  console.log(markdown);
  publish(markdown);
  for (const problem of result.problems) console.error(`::error::${problem}`);
  process.exit(result.ok ? 0 : 1);
} else {
  console.error("Uso: node scripts/coverage-gate.mjs lista|medida");
  process.exit(2);
}
