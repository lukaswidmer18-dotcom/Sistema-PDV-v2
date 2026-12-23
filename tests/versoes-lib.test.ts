import { describe, expect, it } from "vitest";
// @ts-expect-error script .mjs sem tipos
import { WORKER_URLS, formatReport, judgeEnvironment, judgePublished, parseHealth, shortSha } from "../scripts/versoes-lib.mjs";

const FULL = "93a647f0123456789abcdef0123456789abcdef0";

/**
 * `npm run versoes` compara a main com o que homologação e produção estão rodando; `verifica-versao.mjs` roda no fim do deploy
 * e deixa o run vermelho se o ambiente não subiu na versão do commit. Estas são as regras puras dos dois: sem git, sem rede.
 */
describe("shortSha", () => {
  it("devolve os 7 primeiros caracteres, em minúsculas", () => {
    expect(shortSha(FULL)).toBe("93a647f");
    expect(shortSha("93A647F")).toBe("93a647f");
    expect(shortSha(" 93a647f0 ")).toBe("93a647f");
  });

  it.each([[""], ["dev"], ["93a64"], ["zzzzzzz"], [undefined], [null], [42]])("%j não é commit", (value) => {
    expect(shortSha(value)).toBeNull();
  });
});

describe("parseHealth", () => {
  it("lê ambiente e versão", () => {
    expect(parseHealth({ ok: true, environment: "staging", version: FULL })).toEqual({ environment: "staging", version: "93a647f" });
  });

  it("Worker antigo, sem version, fica com versão null", () => {
    expect(parseHealth({ ok: true, environment: "production" })).toEqual({ environment: "production", version: null });
  });

  it("ambiente desconhecido não vira produção em silêncio", () => {
    expect(parseHealth({ ok: true, environment: "qa", version: FULL })).toEqual({ environment: null, version: "93a647f" });
  });

  it("corpo que não é objeto, ou com ok diferente de true, não vale", () => {
    expect(parseHealth(null)).toBeNull();
    expect(parseHealth("ok")).toBeNull();
    expect(parseHealth({ ok: false, environment: "production", version: FULL })).toBeNull();
  });
});

describe("WORKER_URLS", () => {
  it("tem um endereço por ambiente e eles são diferentes", () => {
    expect(Object.keys(WORKER_URLS).sort()).toEqual(["production", "staging"]);
    expect(WORKER_URLS.production).not.toBe(WORKER_URLS.staging);
    expect(WORKER_URLS.staging).toContain("-staging.");
  });
});

describe("judgePublished (checagem no fim do deploy)", () => {
  const health = (over: object = {}) => ({ environment: "production", version: "93a647f", ...over });

  it("versão publicada igual à do commit: ok", () => {
    const result = judgePublished({ mode: "production", expectedSha: FULL, health: health() });
    expect(result).toMatchObject({ ok: true, retry: false });
    expect(result.message).toContain("93a647f");
  });

  it("não depende de a SHA esperada vir completa ou curta", () => {
    expect(judgePublished({ mode: "production", expectedSha: "93a647f", health: health() }).ok).toBe(true);
  });

  it("não leu o /api/health: tenta de novo (o ambiente pode estar subindo)", () => {
    expect(judgePublished({ mode: "production", expectedSha: FULL, health: null })).toMatchObject({ ok: false, retry: true });
  });

  it("ainda no ar a versão antiga, ou sem carimbo: tenta de novo", () => {
    const old = judgePublished({ mode: "production", expectedSha: FULL, health: health({ version: "1111111" }) });
    expect(old).toMatchObject({ ok: false, retry: true });
    expect(old.message).toContain("1111111");
    expect(old.message).toContain("93a647f");
    expect(judgePublished({ mode: "production", expectedSha: FULL, health: health({ version: null }) })).toMatchObject({ ok: false, retry: true });
  });

  it("endereço de outro ambiente é erro na hora, sem nova tentativa", () => {
    const result = judgePublished({ mode: "production", expectedSha: FULL, health: health({ environment: "staging" }) });
    expect(result).toMatchObject({ ok: false, retry: false });
    expect(result.message).toMatch(/staging/);
  });

  it("SHA esperada inválida é erro de uso, não passa em silêncio", () => {
    expect(() => judgePublished({ mode: "production", expectedSha: "", health: health() })).toThrow(/commit/i);
  });
});

describe("judgeEnvironment (o que `npm run versoes` diz de cada ambiente)", () => {
  it("sem versões pendentes na main: em dia", () => {
    expect(judgeEnvironment({ version: "93a647f", known: true, onMain: true, pending: 0 }).status).toBe("em-dia");
  });

  it("com publicações pendentes: atrás, dizendo quantas", () => {
    const result = judgeEnvironment({ version: "93a647f", known: true, onMain: true, pending: 2 });
    expect(result.status).toBe("atras");
    expect(result.text).toContain("2");
  });

  it("Worker sem carimbo: não adivinha", () => {
    expect(judgeEnvironment({ version: null, known: false, onMain: false, pending: 0 }).status).toBe("sem-carimbo");
  });

  it("commit que o clone não conhece: manda rodar git fetch", () => {
    const result = judgeEnvironment({ version: "93a647f", known: false, onMain: false, pending: 0 });
    expect(result.status).toBe("desconhecida");
    expect(result.text).toMatch(/git fetch/);
  });

  it("versão publicada que não está na main: avisa", () => {
    expect(judgeEnvironment({ version: "93a647f", known: true, onMain: false, pending: 0 }).status).toBe("fora-da-main");
  });
});

describe("formatReport", () => {
  const report = formatReport({
    main: { sha: "cccfd1b", subject: "Merge pull request #94" },
    rows: [
      { label: "homologação", version: "cccfd1b", status: "em-dia", text: "em dia", subject: "Merge pull request #94" },
      { label: "produção", version: "93a647f", status: "atras", text: "1 publicação pendente", subject: "Merge pull request #93" },
      { label: "extra", version: null, status: "sem-carimbo", text: "sem carimbo", subject: null },
    ],
  });

  it("mostra main e cada ambiente, com a versão", () => {
    expect(report).toContain("main");
    expect(report).toContain("cccfd1b");
    expect(report).toContain("93a647f");
    expect(report).toContain("produção");
  });

  it("destaca o ambiente atrás e não marca OK nele", () => {
    const line = report.split("\n").find((row: string) => row.includes("produção"));
    expect(line).toContain("ATRASADO");
    expect(line).not.toContain("OK");
    expect(report.split("\n").find((row: string) => row.includes("homologação"))).toContain("OK");
  });

  it("versão ausente aparece como traço, não como 'null'", () => {
    expect(report).not.toContain("null");
  });
});
