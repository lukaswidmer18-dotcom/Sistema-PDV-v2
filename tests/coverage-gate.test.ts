import { describe, expect, it } from "vitest";
// @ts-expect-error módulo .mjs de script, sem declarações de tipo
import { checkRulesList, evaluateCoverage, renderSummary, toSourcePath } from "../scripts/coverage-gate-lib.mjs";

type Rules = {
  threshold: number;
  modules: Array<{ file: string; area: string }>;
  excluded: Array<{ pattern: string; reason: string }>;
  exceptions: Array<{ file: string; reason: string; until: string }>;
};

const baseRules = (): Rules => ({
  threshold: 80,
  modules: [
    { file: "src/ranking.ts", area: "Ranking" },
    { file: "src/visit-domain.ts", area: "Visita" },
  ],
  excluded: [{ pattern: "src/use-*.ts", reason: "hooks de interface, cobertos pelo E2E" }],
  exceptions: [],
});

const sourceFiles = ["src/ranking.ts", "src/use-outbox.ts", "src/visit-domain.ts"];
const today = "2026-12-13";

const entry = (covered: number, total: number, branches = 90) => ({ lines: { covered, total, pct: 0 }, branches: { pct: branches } });
const summaryFor = (files: Record<string, ReturnType<typeof entry>>) =>
  Object.fromEntries(Object.entries(files).map(([file, value]) => [`C:\\repo\\${file.replaceAll("/", "\\")}`, value]));

describe("lista de módulos de regra", () => {
  it("aceita a lista quando todo arquivo está em módulos ou em fora", () => {
    expect(checkRulesList({ sourceFiles, rules: baseRules(), today }).errors).toEqual([]);
  });

  it("falha quando um arquivo novo de regra não tem entrada, e diz qual", () => {
    const { errors } = checkRulesList({ sourceFiles: [...sourceFiles, "src/ranking-novo.ts"], rules: baseRules(), today });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("src/ranking-novo.ts");
  });

  it("falha quando um módulo da lista deixou de existir ou está repetido", () => {
    const rules = baseRules();
    rules.modules.push({ file: "src/apagado.ts", area: "Ranking" }, { file: "src/ranking.ts", area: "Ranking" });
    const { errors } = checkRulesList({ sourceFiles, rules, today });
    expect(errors.some((error) => error.includes("src/apagado.ts"))).toBe(true);
    expect(errors.some((error) => error.includes("repetido") && error.includes("src/ranking.ts"))).toBe(true);
  });

  it("falha quando o mesmo arquivo está nas duas listas ou quando um padrão de fora não casa com nada", () => {
    const rules = baseRules();
    rules.excluded.push({ pattern: "src/ranking.ts", reason: "engano" }, { pattern: "src/nada-*.ts", reason: "sobrou" });
    const { errors } = checkRulesList({ sourceFiles, rules, today });
    expect(errors.some((error) => error.includes("lista de regra e na lista de fora"))).toBe(true);
    expect(errors.some((error) => error.includes("src/nada-*.ts"))).toBe(true);
  });

  it("exige motivo e prazo nas exceções e falha quando o prazo venceu", () => {
    const rules = baseRules();
    rules.exceptions = [
      { file: "src/ranking.ts", reason: "curto", until: "2027-01-31" },
      { file: "src/visit-domain.ts", reason: "regra legada sem teste de ramo, tickets seguintes cobrem", until: "2026-12-12" },
      { file: "src/fora-da-lista.ts", reason: "motivo escrito por extenso aqui", until: "2027-01-31" },
    ];
    const { errors } = checkRulesList({ sourceFiles, rules, today });
    expect(errors.some((error) => error.includes("src/ranking.ts") && error.includes("motivo"))).toBe(true);
    expect(errors.some((error) => error.includes("src/visit-domain.ts") && error.includes("venceu"))).toBe(true);
    expect(errors.some((error) => error.includes("src/fora-da-lista.ts"))).toBe(true);
  });

  it("a exceção vale até o fim do dia do prazo", () => {
    const rules = baseRules();
    rules.exceptions = [{ file: "src/ranking.ts", reason: "motivo escrito por extenso aqui", until: today }];
    expect(checkRulesList({ sourceFiles, rules, today }).errors).toEqual([]);
  });
});

describe("medida de cobertura", () => {
  it("passa quando a lista e cada módulo estão na meta", () => {
    const summary = summaryFor({ "src/ranking.ts": entry(90, 100), "src/visit-domain.ts": entry(80, 100) });
    const result = evaluateCoverage({ summary, rules: baseRules(), today });
    expect(result.ok).toBe(true);
    expect(result.aggregate).toBe(85);
    expect(result.problems).toEqual([]);
  });

  it("falha e nomeia o módulo abaixo da meta, mesmo com a média da lista acima", () => {
    const summary = summaryFor({ "src/ranking.ts": entry(100, 100), "src/visit-domain.ts": entry(70, 100) });
    const result = evaluateCoverage({ summary, rules: baseRules(), today });
    expect(result.aggregate).toBe(85);
    expect(result.ok).toBe(false);
    expect(result.problems).toEqual(["src/visit-domain.ts: 70% de linhas, abaixo da meta de 80%."]);
  });

  it("falha quando a média da lista cai abaixo da meta", () => {
    const rules = baseRules();
    rules.exceptions = [{ file: "src/visit-domain.ts", reason: "regra legada, testes no ticket seguinte", until: "2027-01-31" }];
    const summary = summaryFor({ "src/ranking.ts": entry(80, 100), "src/visit-domain.ts": entry(10, 100) });
    const result = evaluateCoverage({ summary, rules, today });
    expect(result.ok).toBe(false);
    expect(result.problems.some((problem) => problem.includes("(45%)"))).toBe(true);
  });

  it("uma exceção vigente deixa o módulo abaixo passar, mas continua visível no resumo", () => {
    const rules = baseRules();
    rules.exceptions = [{ file: "src/visit-domain.ts", reason: "regra legada, testes no ticket seguinte", until: "2027-01-31" }];
    const summary = summaryFor({ "src/ranking.ts": entry(100, 100), "src/visit-domain.ts": entry(70, 100) });
    const result = evaluateCoverage({ summary, rules, today });
    expect(result.ok).toBe(true);
    expect(renderSummary(result)).toContain("Exceções temporárias vigentes");
  });

  it("exceção vencida não protege o módulo", () => {
    const rules = baseRules();
    rules.exceptions = [{ file: "src/visit-domain.ts", reason: "regra legada, testes no ticket seguinte", until: "2026-12-01" }];
    const summary = summaryFor({ "src/ranking.ts": entry(100, 100), "src/visit-domain.ts": entry(70, 100) });
    expect(evaluateCoverage({ summary, rules, today }).ok).toBe(false);
  });

  it("falha quando um módulo da lista não aparece no relatório (nunca foi carregado)", () => {
    const summary = summaryFor({ "src/ranking.ts": entry(100, 100) });
    const result = evaluateCoverage({ summary, rules: baseRules(), today });
    expect(result.ok).toBe(false);
    expect(result.missing).toEqual(["src/visit-domain.ts"]);
  });

  it("mostra a porcentagem e os módulos abaixo da meta no resumo do check", () => {
    const summary = summaryFor({ "src/ranking.ts": entry(100, 100), "src/visit-domain.ts": entry(70, 100) });
    const markdown = renderSummary(evaluateCoverage({ summary, rules: baseRules(), today }));
    expect(markdown).toContain("85% (meta 80%)");
    expect(markdown).toContain("abaixo da meta");
    expect(markdown).toContain("src/visit-domain.ts: 70%");
  });

  it("entende caminhos de relatório do Windows e do Linux", () => {
    expect(toSourcePath("C:\\Users\\x\\repo\\src\\ranking.ts")).toBe("src/ranking.ts");
    expect(toSourcePath("/home/runner/work/repo/src/ranking.ts")).toBe("src/ranking.ts");
  });
});
