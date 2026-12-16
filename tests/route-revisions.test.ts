import { describe, expect, it } from "vitest";
import { describeChange, diffRevision, isRouteDayEditable, activePdvOrder } from "../src/route-revisions";

describe("diffRevision", () => {
  it("primeira revisão: tudo é incluído", () => {
    expect(diffRevision(null, ["a", "b"])).toEqual({ added: ["a", "b"], removed: [], reordered: false });
  });

  it("inclui, retira e não acusa reordenação quando só o conjunto mudou", () => {
    expect(diffRevision(["a", "b", "c"], ["a", "c", "d"])).toEqual({ added: ["d"], removed: ["b"], reordered: false });
  });

  it("acusa reordenação só entre os PDVs que ficaram", () => {
    expect(diffRevision(["a", "b", "c"], ["c", "a", "b"]).reordered).toBe(true);
    expect(diffRevision(["a", "b", "c"], ["b", "a", "d"]).reordered).toBe(true);
    expect(diffRevision(["a", "b"], ["a", "b"]).reordered).toBe(false);
  });
});

describe("describeChange", () => {
  const names = new Map([["a", "Loja A"], ["b", "Loja B"], ["c", "Loja C"]]);

  it("resume a primeira revisão pela contagem, no singular e no plural", () => {
    expect(describeChange(diffRevision(null, ["a"]), true, names)).toBe("Rota com 1 PDV");
    expect(describeChange(diffRevision(null, ["a", "b"]), true, names)).toBe("Rota com 2 PDVs");
  });

  it("junta incluídos, retirados e ordem com nomes de PDV", () => {
    expect(describeChange(diffRevision(["a", "b"], ["b", "c", "a"]), false, names)).toBe("Incluiu Loja C. Mudou a ordem");
    expect(describeChange(diffRevision(["a", "b"], ["a"]), false, names)).toBe("Retirou Loja B");
  });

  it("PDV que saiu do cadastro não vira id na tela", () => {
    expect(describeChange(diffRevision(["a"], ["a", "zz"]), false, names)).toBe("Incluiu PDV removido do cadastro");
  });

  it("revisão sem diferença na lista diz isso", () => {
    expect(describeChange(diffRevision(["a"], ["a"]), false, names)).toBe("Sem mudança na lista de PDVs");
  });
});

describe("isRouteDayEditable", () => {
  const tz = "America/Sao_Paulo";
  it("hoje e dias futuros no dia local da Região editam; ontem é travado", () => {
    const now = new Date("2026-12-16T15:00:00Z"); // 12:00 em Brasília
    expect(isRouteDayEditable("2026-12-16", tz, now)).toBe(true);
    expect(isRouteDayEditable("2026-12-20", tz, now)).toBe(true);
    expect(isRouteDayEditable("2026-12-15", tz, now)).toBe(false);
  });

  it("usa o dia local, não o UTC: 01:00 UTC ainda é o dia anterior em Brasília", () => {
    const now = new Date("2026-12-17T01:00:00Z"); // 22:00 de 16/12 em Brasília
    expect(isRouteDayEditable("2026-12-16", tz, now)).toBe(true);
    expect(isRouteDayEditable("2026-12-17", tz, now)).toBe(true);
  });

  it("fuso inválido nunca libera a edição", () => {
    expect(isRouteDayEditable("2026-12-20", "Nao/Existe", new Date("2026-12-16T15:00:00Z"))).toBe(false);
  });
});

describe("activePdvOrder", () => {
  it("lista só as paradas não retiradas, pela ordem", () => {
    expect(activePdvOrder([
      { id: "1", pdv_id: "b", order_index: 2, removed_at: null },
      { id: "2", pdv_id: "x", order_index: -1, removed_at: "2026-12-16" },
      { id: "3", pdv_id: "a", order_index: 1, removed_at: null },
    ])).toEqual(["a", "b"]);
  });
});
