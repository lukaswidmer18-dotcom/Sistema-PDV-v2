// Regras do portão de cobertura (ticket 12 da infra-e-entrega). Funções puras: sem disco, sem rede, sem segredo.
// A lista de módulos de regra mora em `coverage-rules.json`; o runbook `docs/runbooks/qualidade-e-cobertura.md` explica como mantê-la.

/** Converte um caminho absoluto do relatório (Windows ou Linux) em `src/arquivo.ts`. */
export function toSourcePath(path) {
  const normalized = path.replaceAll("\\", "/");
  const index = normalized.lastIndexOf("/src/");
  return index < 0 ? normalized : normalized.slice(index + 1);
}

function patternToRegex(pattern) {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^/]*");
  return new RegExp(`^${escaped}$`);
}

const isDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/** `today` no formato AAAA-MM-DD. Uma exceção vale até o fim do dia do prazo. */
const isExpired = (until, today) => until < today;

/**
 * Confere a lista: todo arquivo `.ts` de `src/` precisa estar na lista de regra ou na lista de fora, com motivo.
 * Arquivo novo sem entrada derruba a verificação; é assim que módulo de regra novo entra na medida no PR que o cria.
 */
export function checkRulesList({ sourceFiles, rules, today }) {
  const errors = [];
  const modules = rules.modules ?? [];
  const excluded = rules.excluded ?? [];
  const exceptions = rules.exceptions ?? [];
  const moduleFiles = modules.map((entry) => entry.file);

  if (!Number.isFinite(rules.threshold) || rules.threshold <= 0 || rules.threshold > 100) errors.push("`threshold` precisa ser um número entre 1 e 100.");

  for (const entry of modules) {
    if (!entry.file || !entry.area) errors.push(`Módulo sem \`file\` ou \`area\`: ${JSON.stringify(entry)}`);
    else if (!sourceFiles.includes(entry.file)) errors.push(`Módulo da lista não existe em src/: ${entry.file}`);
  }
  const duplicated = moduleFiles.filter((file, index) => moduleFiles.indexOf(file) !== index);
  for (const file of new Set(duplicated)) errors.push(`Módulo repetido na lista: ${file}`);

  const excludedMatchers = excluded.map((entry) => ({ entry, regex: patternToRegex(entry.pattern ?? "") }));
  for (const { entry } of excludedMatchers) if (!entry.pattern || !entry.reason) errors.push(`Item de \`excluded\` sem \`pattern\` ou \`reason\`: ${JSON.stringify(entry)}`);

  for (const file of sourceFiles) {
    const outside = excludedMatchers.filter(({ regex }) => regex.test(file));
    if (moduleFiles.includes(file) && outside.length > 0) errors.push(`${file} está na lista de regra e na lista de fora; escolha uma.`);
    if (!moduleFiles.includes(file) && outside.length === 0) {
      errors.push(`${file} não está na lista de módulos de regra nem na lista de fora. Acrescente em coverage-rules.json: em \`modules\` se tem regra de negócio, em \`excluded\` (com motivo) se não tem.`);
    }
  }
  for (const { entry, regex } of excludedMatchers) {
    if (entry.pattern && !sourceFiles.some((file) => regex.test(file))) errors.push(`Item de \`excluded\` não casa com nenhum arquivo (apague): ${entry.pattern}`);
  }

  for (const exception of exceptions) {
    if (!moduleFiles.includes(exception.file ?? "")) errors.push(`Exceção para arquivo que não está em \`modules\`: ${exception.file}`);
    if (!exception.reason || String(exception.reason).trim().length < 15) errors.push(`Exceção de ${exception.file} sem motivo por extenso.`);
    if (!isDate(exception.until)) errors.push(`Exceção de ${exception.file} sem prazo AAAA-MM-DD.`);
    else if (isExpired(exception.until, today)) errors.push(`Exceção de ${exception.file} venceu em ${exception.until}: escreva os testes ou renove o prazo com novo motivo.`);
  }
  return { errors };
}

const pct = (covered, total) => (total === 0 ? 100 : Math.round((covered / total) * 10000) / 100);

/**
 * Avalia o relatório `coverage-summary.json` do Istanbul. A conta é por linhas.
 * Falha se a lista inteira fica abaixo da meta ou se algum módulo fica abaixo e não tem exceção vigente.
 */
export function evaluateCoverage({ summary, rules, today }) {
  const threshold = rules.threshold;
  const bySource = new Map(Object.entries(summary).filter(([key]) => key !== "total").map(([key, value]) => [toSourcePath(key), value]));
  const exceptions = new Map((rules.exceptions ?? []).filter((item) => isDate(item.until) && !isExpired(item.until, today)).map((item) => [item.file, item]));

  const rows = [];
  const failures = [];
  const missing = [];
  for (const { file, area } of rules.modules) {
    const entry = bySource.get(file);
    if (!entry) {
      missing.push(file);
      continue;
    }
    const lines = entry.lines;
    const row = { file, area, covered: lines.covered, total: lines.total, pct: pct(lines.covered, lines.total), branches: entry.branches.pct, exception: exceptions.get(file) ?? null };
    rows.push(row);
    if (row.pct < threshold && !row.exception) failures.push(row);
  }

  const covered = rows.reduce((sum, row) => sum + row.covered, 0);
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const aggregate = pct(covered, total);

  const areas = [...new Set(rows.map((row) => row.area))].map((area) => {
    const own = rows.filter((row) => row.area === area);
    return { area, pct: pct(own.reduce((s, r) => s + r.covered, 0), own.reduce((s, r) => s + r.total, 0)), modules: own.length };
  });

  const problems = [];
  if (missing.length > 0) problems.push(`Sem medida no relatório (o arquivo não foi carregado pela medição): ${missing.join(", ")}`);
  if (aggregate < threshold) problems.push(`A cobertura da lista (${aggregate}%) está abaixo da meta de ${threshold}%.`);
  for (const row of failures) problems.push(`${row.file}: ${row.pct}% de linhas, abaixo da meta de ${threshold}%.`);

  return { threshold, aggregate, covered, total, rows, areas, failures, missing, problems, ok: problems.length === 0 };
}

/** Texto em Markdown para o resumo do check (`$GITHUB_STEP_SUMMARY`). */
export function renderSummary(result) {
  const lines = [`## Cobertura das regras de negócio: ${result.aggregate}% (meta ${result.threshold}%)`, ""];
  lines.push(result.ok ? "Resultado: **dentro da meta**." : "Resultado: **abaixo da meta, o PR não deve entrar**.", "");
  lines.push(`Medida por linhas, em ${result.rows.length} módulos de regra (${result.covered} de ${result.total} linhas).`, "");
  if (result.problems.length > 0) {
    lines.push("### O que está errado", "", ...result.problems.map((problem) => `- ${problem}`), "");
  }
  const withException = result.rows.filter((row) => row.exception);
  if (withException.length > 0) {
    lines.push("### Exceções temporárias vigentes", "", ...withException.map((row) => `- \`${row.file}\` (${row.pct}%) até ${row.exception.until}: ${row.exception.reason}`), "");
  }
  lines.push("### Por área", "", "| Área | Módulos | Linhas |", "| --- | ---: | ---: |", ...result.areas.map((area) => `| ${area.area} | ${area.modules} | ${area.pct}% |`), "");
  const lowest = [...result.rows].sort((a, b) => a.pct - b.pct).slice(0, 5);
  lines.push("### Cinco módulos com menos cobertura", "", "| Módulo | Linhas | Ramos |", "| --- | ---: | ---: |", ...lowest.map((row) => `| \`${row.file}\` | ${row.pct}% | ${row.branches}% |`), "");
  return lines.join("\n");
}
