import { describe, expect, it } from "vitest";
import { buildAliases } from "../src/agent-aliases";

/** Nomes de Promotor e PDV saem da entrada do modelo (ficha 05, LGPD): o modelo vê códigos, o Admin vê nomes. */
const aliases = buildAliases({
  promoters: [{ id: "u1", name: "João Silva" }, { id: "u2", name: "Maria Souza" }, { id: "u3", name: "Maria Lima" }],
  pdvs: [{ id: "p1", name: "Sabor da Terra - Cambuí" }, { id: "p2", name: "Sabor da Terra" }],
});

describe("buildAliases", () => {
  it("troca o nome completo por um código, sem ligar para acento nem caixa", () => {
    expect(aliases.hide("Rotas do JOAO SILVA e do PDV sabor da terra - cambui?")).toBe("Rotas do PROMOTOR_1 e do PDV PDV_1?");
  });

  it("troca o primeiro nome e o sobrenome quando são de um Promotor só", () => {
    expect(aliases.hide("Rotas do João, do Silva e da Souza")).toBe("Rotas do PROMOTOR_1, do PROMOTOR_1 e da PROMOTOR_2");
  });

  it("nome de mais de um Promotor vira um código que não resolve para ninguém e volta como foi escrito", () => {
    const hidden = aliases.hide("Rotas da Maria");
    expect(hidden).toBe("Rotas da PROMOTOR_AMBIGUO_1");
    expect(aliases.promoterId("PROMOTOR_AMBIGUO_1")).toBeNull();
    expect(aliases.show(hidden)).toBe("Rotas da Maria");
  });

  it("troca pedaço de nome de PDV com duas palavras ou mais, mas não uma palavra solta", () => {
    const stores = buildAliases({ promoters: [], pdvs: [{ id: "p1", name: "Mercado Alfa Loja 2" }] });
    expect(stores.hide("Como está o mercado alfa?")).toBe("Como está o PDV_1?");
    expect(stores.hide("Qual mercado?")).toBe("Qual mercado?");
  });

  it("não troca preposição nem nome que também é de Região", () => {
    const people = buildAliases({ promoters: [{ id: "u1", name: "Ana da Silva" }, { id: "u2", name: "Rui Campinas" }], pdvs: [], keep: ["Campinas"] });
    expect(people.hide("Resumo da Região Campinas da Ana")).toBe("Resumo da Região Campinas da PROMOTOR_1");
  });

  it("aguenta uma Empresa com muitos PDVs", () => {
    const pdvs = Array.from({ length: 20_000 }, (_, index) => ({ id: `p${index}`, name: `Mercado Central Unidade ${index} Norte` }));
    expect(buildAliases({ promoters: [], pdvs }).hide("Mercado Central Unidade 19999 Norte")).toBe("PDV_20000");
  });

  it("prefere o nome mais longo e respeita o limite da palavra", () => {
    expect(aliases.hide("Sabor da Terra - Cambuí e Sabor da Terra")).toBe("PDV_1 e PDV_2");
    expect(aliases.hide("Joãozinho e Sabor da Terraço")).toBe("Joãozinho e Sabor da Terraço");
  });

  it("devolve os nomes na resposta e deixa código desconhecido como está", () => {
    expect(aliases.show("PROMOTOR_2 passa no PDV_2; PROMOTOR_99 não existe.")).toBe("Maria Souza passa no Sabor da Terra; PROMOTOR_99 não existe.");
  });

  it("devolve o nome também quando o modelo escreve só o número do código", () => {
    expect(aliases.show("Os PDVs 1 e 2 ficam fora do caminho")).toBe("Os PDVs Sabor da Terra - Cambuí e Sabor da Terra ficam fora do caminho");
    expect(aliases.show("Os PDVs 2, 1 aparecem")).toBe("Os PDVs Sabor da Terra, Sabor da Terra - Cambuí aparecem");
    expect(aliases.show("Desvio no PDV 2: 9,5 km")).toBe("Desvio no PDV Sabor da Terra: 9,5 km");
    expect(aliases.show("PDV_1, 2 e PDV2")).toBe("Sabor da Terra - Cambuí, Sabor da Terra e PDV2");
  });

  it("não confunde número que não é código de PDV", () => {
    expect(aliases.show("PDV 2, 1,5 km de desvio")).toBe("PDV Sabor da Terra, 1,5 km de desvio");
    for (const text of ["PDVs 1 e 9", "Total de PDVs: 2", "2 PDVs sem coordenada", "PDVs 2 vezes por semana", "PDV 1,2 km adiante", "PDVs de Classe C", "PDV 2 visitas completas"]) {
      expect(aliases.show(text), text).toBe(text);
    }
  });

  it("resolve o código de volta para o id e diz o código de um id", () => {
    expect(aliases.promoterId("PROMOTOR_3")).toBe("u3");
    expect(aliases.promoterId("PDV_1")).toBeNull();
    expect(aliases.promoterId("Maria")).toBeNull();
    expect(aliases.promoterCode("u2")).toBe("PROMOTOR_2");
    expect(aliases.pdvCode("p1")).toBe("PDV_1");
    expect(aliases.pdvCode("sumiu")).toBe("PDV");
  });
});

describe("sobrenome que também é palavra comum", () => {
  const withCommon = buildAliases({ promoters: [{ id: "1", name: "Carlos Dias" }, { id: "2", name: "Ana Campos" }], pdvs: [] });

  it("escrita em minúscula continua sendo a palavra", () => {
    expect(withCommon.hide("visitar a cada 15 dias, em todos os campos")).toBe("visitar a cada 15 dias, em todos os campos");
  });

  it("com maiúscula, ou no nome completo, continua sendo a pessoa", () => {
    expect(withCommon.hide("A rota do Dias")).toBe("A rota do PROMOTOR_1");
    expect(withCommon.hide("a rota do carlos dias e da campos")).toBe("a rota do PROMOTOR_1 e da campos");
  });

  it("primeiro nome em minúscula continua escondido", () => {
    expect(withCommon.hide("a ana só trabalha de manhã")).toBe("a PROMOTOR_2 só trabalha de manhã");
  });
});
