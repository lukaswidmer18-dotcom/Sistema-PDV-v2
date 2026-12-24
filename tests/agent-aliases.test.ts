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

  it("resolve o código de volta para o id e diz o código de um id", () => {
    expect(aliases.promoterId("PROMOTOR_3")).toBe("u3");
    expect(aliases.promoterId("PDV_1")).toBeNull();
    expect(aliases.promoterId("Maria")).toBeNull();
    expect(aliases.promoterCode("u2")).toBe("PROMOTOR_2");
    expect(aliases.pdvCode("p1")).toBe("PDV_1");
    expect(aliases.pdvCode("sumiu")).toBe("PDV");
  });
});
