import { describe, expect, it } from "vitest";
import {
  COMPLETENESS_WEIGHT_COORDINATES,
  COMPLETENESS_WEIGHT_TRANSPORT,
  MAX_SUMMARY_DAYS,
  classCAboveFrequency,
  completeness,
  kmByClass,
  kmPerCompletedVisit,
  validateSummaryPeriod,
} from "../src/route-planner-summary";

/** Funções puras do resumo do período do Planejador (spec agentes-planejador-de-rotas, ficha 03): sem banco e sem rede. */

describe("kmByClass", () => {
  it("atribui o km de cada perna ao PDV de chegada e soma por Classe, junto com as Visitas completas", () => {
    const result = kmByClass(
      [{ toPdvClass: "A", meters: 1000 }, { toPdvClass: "C", meters: 2500 }, { toPdvClass: "C", meters: 500 }, { toPdvClass: "B", meters: 100 }],
      ["A", "A", "C", "B", "C", "C"],
    );
    expect(result.A).toEqual({ meters: 1000, completedVisits: 2 });
    expect(result.B).toEqual({ meters: 100, completedVisits: 1 });
    expect(result.C).toEqual({ meters: 3000, completedVisits: 3 });
  });
  it("sem pernas nem Visitas, as três Classes vêm zeradas", () => {
    expect(kmByClass([], [])).toEqual({ A: { meters: 0, completedVisits: 0 }, B: { meters: 0, completedVisits: 0 }, C: { meters: 0, completedVisits: 0 } });
  });
  it("não altera as listas recebidas", () => {
    const legs = [{ toPdvClass: "A" as const, meters: 10 }];
    const copy = [...legs];
    kmByClass(legs, ["A"]);
    expect(legs).toEqual(copy);
  });
});

describe("kmPerCompletedVisit", () => {
  it("divide o km pelas Visitas completas e arredonda a uma casa", () => {
    expect(kmPerCompletedVisit(25_000, 10)).toBe(2.5);
    expect(kmPerCompletedVisit(10_000, 3)).toBe(3.3);
  });
  it("sem Visita completa ou sem km, não há número (nunca zero nem infinito)", () => {
    expect(kmPerCompletedVisit(10_000, 0)).toBeNull();
    expect(kmPerCompletedVisit(null, 5)).toBeNull();
  });
});

describe("classCAboveFrequency", () => {
  const period = { from: "2026-12-01", to: "2026-12-31" };
  const visit = (pdvId: string, date: string, name = `Loja ${pdvId}`) => ({ pdvId, name, date });

  it("intervalo menor que a Frequência da Classe C: aparece", () => {
    const result = classCAboveFrequency([visit("p1", "2026-12-01"), visit("p1", "2026-12-20")], 30, period);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ pdvId: "p1", name: "Loja p1", count: 1 });
    expect(result[0].occurrences).toEqual([{ date: "2026-12-20", previousDate: "2026-12-01", daysBetween: 19 }]);
  });
  it("intervalo igual à Frequência: não aparece (a Visita estava no prazo)", () => {
    expect(classCAboveFrequency([visit("p1", "2026-12-01"), visit("p1", "2026-12-31")], 30, period)).toEqual([]);
  });
  it("intervalo maior que a Frequência: não aparece", () => {
    expect(classCAboveFrequency([visit("p1", "2026-11-01"), visit("p1", "2026-12-20")], 30, period)).toEqual([]);
  });
  it("usa a Frequência da Empresa: com 10 dias, 19 dias de intervalo não aparece; com 45, aparece", () => {
    const visits = [visit("p1", "2026-12-01"), visit("p1", "2026-12-20")];
    expect(classCAboveFrequency(visits, 10, period)).toEqual([]);
    expect(classCAboveFrequency(visits, 45, period)).toHaveLength(1);
  });
  it("a Visita anterior pode ser de antes do período; só a Visita atual precisa estar dentro dele", () => {
    const result = classCAboveFrequency([visit("p1", "2026-11-25"), visit("p1", "2026-12-05")], 30, period);
    expect(result[0].occurrences).toEqual([{ date: "2026-12-05", previousDate: "2026-11-25", daysBetween: 10 }]);
    // Visita atual antes do período não conta, mesmo com intervalo curto.
    expect(classCAboveFrequency([visit("p1", "2026-11-20"), visit("p1", "2026-11-25")], 30, period)).toEqual([]);
  });
  it("primeira Visita conhecida do PDV não tem anterior e não conta", () => {
    expect(classCAboveFrequency([visit("p1", "2026-12-10")], 30, period)).toEqual([]);
  });
  it("duas Visitas no mesmo dia (dois Promotores) têm intervalo zero e contam", () => {
    const result = classCAboveFrequency([visit("p1", "2026-12-10"), visit("p1", "2026-12-10")], 30, period);
    expect(result[0].occurrences[0].daysBetween).toBe(0);
  });
  it("conta quantas vezes por PDV e ordena do que mais repete ao que menos, depois pelo nome", () => {
    const visits = [
      visit("p1", "2026-12-01"), visit("p1", "2026-12-05"), visit("p1", "2026-12-09"),
      visit("p2", "2026-12-01", "Loja A"), visit("p2", "2026-12-05", "Loja A"),
      visit("p3", "2026-12-01", "Loja B"), visit("p3", "2026-12-05", "Loja B"),
    ];
    const result = classCAboveFrequency(visits, 30, period);
    expect(result.map((item) => [item.pdvId, item.count])).toEqual([["p1", 2], ["p2", 1], ["p3", 1]]);
  });
  it("Visita fora do escopo (inScope falso) serve de anterior, mas não é listada", () => {
    const visits = [{ ...visit("p1", "2026-12-01") }, { ...visit("p1", "2026-12-05"), inScope: false }, { ...visit("p1", "2026-12-08") }];
    const result = classCAboveFrequency(visits, 30, period);
    expect(result).toHaveLength(1);
    expect(result[0].occurrences).toEqual([{ date: "2026-12-08", previousDate: "2026-12-05", daysBetween: 3 }]);
  });
  it("não depende da ordem em que as Visitas chegam", () => {
    const visits = [visit("p1", "2026-12-20"), visit("p1", "2026-12-01")];
    expect(classCAboveFrequency(visits, 30, period)[0].occurrences[0].previousDate).toBe("2026-12-01");
  });
});

describe("completeness", () => {
  it("pesos 70% coordenadas e 30% transporte dos Promotores", () => {
    expect(COMPLETENESS_WEIGHT_COORDINATES).toBe(70);
    expect(COMPLETENESS_WEIGHT_TRANSPORT).toBe(30);
  });
  it("0%: nenhum PDV com coordenada e nenhum Promotor com transporte; diz o que falta", () => {
    const result = completeness({ activePdvs: 10, pdvsWithCoordinates: 0, activePromoters: 4, promotersWithTransport: 0 });
    expect(result.percent).toBe(0);
    expect(result.label).toBe("Planejador de Rotas: 0%");
    expect(result.missing).toEqual(["10 de 10 PDVs ativos sem coordenada", "4 de 4 Promotores ativos sem transporte cadastrado"]);
  });
  it("parcial: 4 de 10 PDVs com coordenada e nenhum transporte dá 28%", () => {
    const result = completeness({ activePdvs: 10, pdvsWithCoordinates: 4, activePromoters: 4, promotersWithTransport: 0 });
    expect(result.percent).toBe(28);
    expect(result.coordinatesPercent).toBe(40);
  });
  it("a parte do transporte é proporcional: metade dos Promotores cadastrados soma 15 pontos", () => {
    expect(completeness({ activePdvs: 10, pdvsWithCoordinates: 4, activePromoters: 4, promotersWithTransport: 2 }).percent).toBe(43);
  });
  it("parcial: 4 de 10 com todos os Promotores cadastrados dá 58%", () => {
    expect(completeness({ activePdvs: 10, pdvsWithCoordinates: 4, activePromoters: 4, promotersWithTransport: 4 }).percent).toBe(58);
  });
  it("100%: todos com coordenada e todos os Promotores com transporte, nada falta", () => {
    const result = completeness({ activePdvs: 10, pdvsWithCoordinates: 10, activePromoters: 4, promotersWithTransport: 4 });
    expect(result.percent).toBe(100);
    expect(result.missing).toEqual([]);
  });
  it("sem PDV ativo, a parte das coordenadas é zero e o texto diz isso", () => {
    const result = completeness({ activePdvs: 0, pdvsWithCoordinates: 0, activePromoters: 3, promotersWithTransport: 3 });
    expect(result.percent).toBe(30);
    expect(result.missing).toEqual(["Nenhum PDV ativo cadastrado"]);
  });
  it("sem Promotor ativo, a parte do transporte é zero e o texto diz isso", () => {
    const result = completeness({ activePdvs: 5, pdvsWithCoordinates: 5, activePromoters: 0, promotersWithTransport: 0 });
    expect(result.percent).toBe(70);
    expect(result.missing).toEqual(["Nenhum Promotor ativo cadastrado"]);
  });
  it("só o transporte de alguns Promotores faltando", () => {
    const result = completeness({ activePdvs: 5, pdvsWithCoordinates: 5, activePromoters: 3, promotersWithTransport: 1 });
    expect(result.percent).toBe(80);
    expect(result.missing).toEqual(["2 de 3 Promotores ativos sem transporte cadastrado"]);
  });
  it("cadastro a mais do que Promotores ativos não passa de 100% da parte do transporte", () => {
    expect(completeness({ activePdvs: 5, pdvsWithCoordinates: 5, activePromoters: 2, promotersWithTransport: 9 }).percent).toBe(100);
  });
  it("o percentual é inteiro", () => {
    expect(Number.isInteger(completeness({ activePdvs: 3, pdvsWithCoordinates: 1, activePromoters: 3, promotersWithTransport: 1 }).percent)).toBe(true);
  });
});

describe("validateSummaryPeriod", () => {
  it("aceita um período válido e de até 92 dias (inclusive)", () => {
    expect(MAX_SUMMARY_DAYS).toBe(92);
    expect(validateSummaryPeriod("2026-12-01", "2026-12-31")).toEqual({ ok: true, from: "2026-12-01", to: "2026-12-31" });
    expect(validateSummaryPeriod("2026-10-01", "2026-12-31").ok).toBe(true); // 92 dias
  });
  it("recusa 93 dias", () => {
    const result = validateSummaryPeriod("2026-09-30", "2026-12-31");
    expect(result).toEqual({ ok: false, error: "O período do resumo vai até 92 dias" });
  });
  it("recusa data inexistente, formato errado, vazio e início depois do fim", () => {
    for (const [from, to] of [["2026-02-30", "2026-03-10"], ["01/12/2026", "2026-12-31"], ["", "2026-12-31"], ["2026-12-31", "2026-12-01"], [undefined, undefined]] as const) {
      expect(validateSummaryPeriod(from, to).ok, `${from} ${to}`).toBe(false);
    }
  });
});
