import { describe, expect, it } from "vitest";
// @ts-expect-error script .mjs sem tipos
import { changeNotes, parseAheadBehind, planSync } from "../scripts/sync-main-lib.mjs";

/**
 * O merge no GitHub não atualiza o clone local. `sync-main.mjs` adianta o main local, mas só quando é seguro:
 * fast-forward, sem descartar nada, sem forçar e sem trocar de branch.
 */
describe("parseAheadBehind", () => {
  it("lê a saída do git rev-list --left-right --count", () => {
    expect(parseAheadBehind("0\t39\n")).toEqual({ ahead: 0, behind: 39 });
    expect(parseAheadBehind("2 5")).toEqual({ ahead: 2, behind: 5 });
  });

  it("recusa saída inesperada em vez de adivinhar", () => {
    expect(() => parseAheadBehind("")).toThrow(/inesperada/);
    expect(() => parseAheadBehind("fatal: bad revision")).toThrow(/inesperada/);
  });
});

describe("planSync", () => {
  it("main igual ao origin/main: nada a fazer", () => {
    expect(planSync({ branch: "main", clean: true, ahead: 0, behind: 0 }).action).toBe("none");
  });

  it("main com commits que o origin não tem: não mexe", () => {
    const plan = planSync({ branch: "main", clean: true, ahead: 3, behind: 0 });
    expect(plan.action).toBe("none");
    expect(plan.message).toContain("3 commit");
  });

  it("main atrás, na branch main e limpa: fast-forward", () => {
    const plan = planSync({ branch: "main", clean: true, ahead: 0, behind: 39 });
    expect(plan.action).toBe("merge-ff");
    expect(plan.message).toContain("39");
  });

  it("main atrás, na branch main mas com alterações locais: não mexe", () => {
    const plan = planSync({ branch: "main", clean: false, ahead: 0, behind: 4 });
    expect(plan.action).toBe("skip-dirty");
    expect(plan.message).toContain("alterações locais");
  });

  it("main atrás, em outra branch: adianta só a referência, mesmo com alterações locais", () => {
    expect(planSync({ branch: "feat/x", clean: true, ahead: 0, behind: 2 }).action).toBe("update-ref");
    expect(planSync({ branch: "feat/x", clean: false, ahead: 0, behind: 2 }).action).toBe("update-ref");
  });

  it("HEAD solto também só adianta a referência e diz isso", () => {
    const plan = planSync({ branch: null, clean: true, ahead: 0, behind: 1 });
    expect(plan.action).toBe("update-ref");
    expect(plan.message).toContain("HEAD solto");
  });

  it("histórico dos dois lados: não altera nada", () => {
    const plan = planSync({ branch: "main", clean: true, ahead: 1, behind: 1 });
    expect(plan.action).toBe("diverged");
    expect(plan.message).toContain("Nada foi alterado");
  });

  it("nenhuma ação destrutiva existe no plano", () => {
    const actions = new Set<string>();
    for (const branch of ["main", "feat/x", null]) {
      for (const clean of [true, false]) {
        for (const ahead of [0, 2]) {
          for (const behind of [0, 3]) actions.add(planSync({ branch, clean, ahead, behind }).action);
        }
      }
    }
    expect([...actions].sort()).toEqual(["diverged", "merge-ff", "none", "skip-dirty", "update-ref"]);
  });
});

describe("changeNotes", () => {
  it("avisa quando o package-lock.json mudou", () => {
    expect(changeNotes(["src/index.ts", "package-lock.json"])).toEqual(["package-lock.json mudou: rode npm install."]);
  });

  it("avisa sobre migrations novas", () => {
    expect(changeNotes(["db/migrations/0052_x.sql"])).toEqual(["Há migrations novas em db/migrations/."]);
  });

  it("sem arquivos sensíveis, sem avisos", () => {
    expect(changeNotes(["src/index.ts", "docs/x.md"])).toEqual([]);
    expect(changeNotes([])).toEqual([]);
  });
});
