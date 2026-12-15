import { beforeEach, describe, expect, it } from "vitest";
import { createWorld, type TestWorld } from "./photo-fixture";

let world: TestWorld;
beforeEach(async () => { world = await createWorld(); });

type ConfigBody = {
  version: number; isDefault: boolean; weights: Record<string, number>; scoringItems: Record<string, number>;
  checklistPillars: Array<{ id: string; name: string; weight: number }>;
};
const ZERO = { availability: 0, validity: 0, price: 0 };
const getConfig = async (user = "a1") => world.json<ConfigBody>(await world.request(user, "GET", "/score/config"));
const putConfig = (body: unknown, user = "a1") => world.request(user, "PUT", "/score/config", body);
const errorOf = async (response: Response) => (await world.json<{ error: string }>(response)).error;

const photoItem = (label: string, extra: Record<string, unknown> = {}) => ({ label, required: true, active: true, answerType: "photo", minPhotos: 1, maxPhotos: 1, ...extra });
const yesNo = (label: string, extra: Record<string, unknown> = {}) => ({ label, required: true, active: true, answerType: "yes_no", ...extra });
const text = (label: string, extra: Record<string, unknown> = {}) => ({ label, required: true, active: true, answerType: "text", ...extra });
const choice = (label: string, extra: Record<string, unknown> = {}) => ({ label, required: true, active: true, answerType: "multiple_choice", choices: ["Cheia", "Metade", "Vazia"], ...extra });
const putDraft = (items: unknown[], user = "a1") => world.request(user, "PUT", "/checklist/draft", { items });
const publish = async () => world.request("a1", "PATCH", "/checklist/draft/publish", {});

/** Cria Pilares com peso 0 (o peso só vem depois que um item pontua neles) e devolve os ids na ordem dada. */
async function createPillars(names: string[]): Promise<string[]> {
  const response = await putConfig({ weights: { availability: 50, validity: 30, price: 20 }, checklistPillars: names.map((name) => ({ name, weight: 0 })) });
  expect(response.status).toBe(200);
  return (await getConfig()).checklistPillars.map((pillar) => pillar.id);
}
const setWeights = (pillars: Array<{ id: string; name: string; weight: number }>, weights: Record<string, number> = ZERO) => putConfig({ weights, checklistPillars: pillars });

const answer = (visitId: string, itemId: string, value: unknown) =>
  world.request("p1", "POST", `/visits/${visitId}/checklist-answers`, { itemId, answer: value, clientId: crypto.randomUUID() });
const finish = (visitId: string) => world.request("p1", "PATCH", `/visits/${visitId}/finish`, { boxesGenerated: 1, noProductsFound: true });
type Score = { state: string; score: number | null; pillars: Array<{ key: string; label: string; weight: number; value: number | null; applicable: boolean; detail: string }> };
const scoreOf = async (visitId: string, user = "p1") => world.json<Score>(await world.request(user, "GET", `/visits/${visitId}/score`));
async function startedVisit() {
  const visit = await world.startVisit("p1");
  await world.upload("p1", visit.id, { kind: "facade" });
  return { visit, items: await world.itemIds(visit.id) };
}

describe("Pilares do Checklist e pesos (API)", () => {
  it("cria o Pilar com id gerado pelo servidor, renomeia e desliga com peso 0", async () => {
    const [id] = await createPillars(["Espaço na gôndola"]);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    let config = await getConfig();
    expect(config).toMatchObject({ version: 1, isDefault: false, checklistPillars: [{ id, name: "Espaço na gôndola", weight: 0 }], scoringItems: {} });
    expect((await putConfig({ weights: { availability: 50, validity: 30, price: 20 }, checklistPillars: [{ id, name: "Gôndola", weight: 0 }] })).status).toBe(200);
    config = await getConfig();
    expect(config.version).toBe(2);
    expect(config.checklistPillars).toEqual([{ id, name: "Gôndola", weight: 0 }]);
  });

  it("recusa Pilar com id que não existe, repetido, com nome de Pilar do sistema ou sem nome", async () => {
    await createPillars(["Gôndola"]);
    const base = { availability: 50, validity: 30, price: 20 };
    expect(await errorOf(await putConfig({ weights: base, checklistPillars: [{ id: crypto.randomUUID(), name: "X", weight: 0 }] }))).toMatch(/desconhecido/i);
    expect(await errorOf(await putConfig({ weights: base, checklistPillars: [{ name: "gôndola", weight: 0 }, { name: "Gôndola", weight: 0 }] }))).toMatch(/Já existe um Pilar/);
    expect(await errorOf(await putConfig({ weights: base, checklistPillars: [{ name: "Preço", weight: 0 }] }))).toMatch(/Pilar do sistema/);
    expect(await errorOf(await putConfig({ weights: base, checklistPillars: [{ name: "  ", weight: 0 }] }))).toMatch(/nome do Pilar/);
    expect((await getConfig()).version).toBe(1);
  });

  it("recusa remover Pilar já criado: para parar de usá-lo o peso vai a 0", async () => {
    await createPillars(["Gôndola"]);
    const response = await putConfig({ weights: { availability: 50, validity: 30, price: 20 }, checklistPillars: [] });
    expect(response.status).toBe(422);
    expect(await errorOf(response)).toMatch(/não pode ser removido \(Gôndola\)/);
  });

  it("recusa soma diferente de 100, peso fracionado ou fora de 0 a 100", async () => {
    const [id] = await createPillars(["Gôndola"]);
    const pillar = (weight: number) => [{ id, name: "Gôndola", weight }];
    expect(await errorOf(await putConfig({ weights: { availability: 50, validity: 30, price: 10 }, checklistPillars: pillar(0) }))).toMatch(/somar 100/);
    expect(await errorOf(await putConfig({ weights: { availability: 50, validity: 30, price: 20 }, checklistPillars: pillar(0.5) }))).toMatch(/inteiro de 0 a 100/);
    expect(await errorOf(await putConfig({ weights: { availability: 150, validity: -50, price: 0 }, checklistPillars: pillar(0) }))).toMatch(/inteiro de 0 a 100/);
  });

  it("recusa peso maior que 0 num Pilar sem item que pontua na versão do Checklist em uso", async () => {
    const [id] = await createPillars(["Gôndola"]);
    const response = await setWeights([{ id, name: "Gôndola", weight: 40 }], { availability: 30, validity: 20, price: 10 });
    expect(response.status).toBe(422);
    expect(await errorOf(response)).toContain('O Pilar "Gôndola" tem peso e precisa de ao menos um item que pontua');
  });

  it("só o rascunho ainda não publicado não conta: o peso espera a versão em uso", async () => {
    const [id] = await createPillars(["Gôndola"]);
    expect((await putDraft([yesNo("Gôndola cheia?", { scoring: { pillarId: id, correct: true } })])).status).toBe(200);
    expect((await setWeights([{ id, name: "Gôndola", weight: 40 }], { availability: 30, validity: 20, price: 10 })).status).toBe(422);
    expect((await publish()).status).toBe(200);
    expect((await getConfig()).scoringItems).toEqual({ [id]: 1 });
    expect((await setWeights([{ id, name: "Gôndola", weight: 40 }], { availability: 30, validity: 20, price: 10 })).status).toBe(200);
  });

  it("não deixa publicar uma versão que deixaria um Pilar com peso sem item que pontua", async () => {
    const [id] = await createPillars(["Gôndola"]);
    await putDraft([yesNo("Gôndola cheia?", { scoring: { pillarId: id, correct: true } })]);
    await publish();
    await setWeights([{ id, name: "Gôndola", weight: 100 }]);
    await putDraft([yesNo("Gôndola cheia?")]);
    const response = await publish();
    expect(response.status).toBe(422);
    expect(await errorOf(response)).toContain("Pilar com peso precisa de ao menos um item ativo que pontua: Gôndola");
    // Item inativo também não conta.
    await putDraft([yesNo("Gôndola cheia?", { active: false, scoring: { pillarId: id, correct: true } })]);
    expect((await publish()).status).toBe(422);
    await putDraft([yesNo("Gôndola cheia?", { scoring: { pillarId: id, correct: false } })]);
    expect((await publish()).status).toBe(200);
  });

  it("só o Admin lê e edita; Supervisor, Promotor e Diretoria recebem 403; o Admin de outra Empresa vê a própria configuração", async () => {
    const [id] = await createPillars(["Gôndola"]);
    for (const user of ["s1", "p1", "d1"]) {
      expect((await world.request(user, "GET", "/score/config")).status).toBe(403);
      expect((await putConfig({ weights: ZERO, checklistPillars: [] }, user)).status).toBe(403);
    }
    const other = await getConfig("a2");
    expect(other).toMatchObject({ version: 0, isDefault: true, checklistPillars: [] });
    expect(JSON.stringify(other)).not.toContain(id);
    // Cliente antigo que não manda a lista de Pilares mantém os existentes.
    expect((await putConfig({ weights: { availability: 50, validity: 30, price: 20 } })).status).toBe(200);
    expect((await getConfig()).checklistPillars).toEqual([{ id, name: "Gôndola", weight: 0 }]);
  });
});

describe("marca 'pontua' no editor (API)", () => {
  it("grava e publica item Sim/Não, múltipla escolha e Foto que pontuam, e a leitura do Admin os devolve", async () => {
    const [id] = await createPillars(["Gôndola"]);
    const response = await putDraft([
      yesNo("Gôndola cheia?", { scoring: { pillarId: id, correct: false } }),
      choice("Estado da gôndola", { scoring: { pillarId: id, correct: ["Vazia", "Cheia"] } }),
      photoItem("Foto da gôndola", { scoring: { pillarId: id } }),
      text("Observação"),
    ]);
    expect(response.status).toBe(200);
    expect(world.sqlite.prepare("SELECT answer_type,scoring_pillar_id,scoring_correct_json FROM checklist_items ORDER BY position").all()).toEqual([
      { answer_type: "yes_no", scoring_pillar_id: id, scoring_correct_json: "false" },
      // Na ordem das opções, não na ordem em que chegou.
      { answer_type: "multiple_choice", scoring_pillar_id: id, scoring_correct_json: JSON.stringify(["Cheia", "Vazia"]) },
      { answer_type: "photo", scoring_pillar_id: id, scoring_correct_json: null },
      { answer_type: "text", scoring_pillar_id: null, scoring_correct_json: null },
    ]);
    await publish();
    const config = await world.json<{ items: Array<{ scoring_pillar_id: string | null; scoring_correct: unknown }> }>(await world.request("a1", "GET", "/checklist/config"));
    expect(config.items.map((item) => [item.scoring_pillar_id, item.scoring_correct])).toEqual([[id, false], [id, ["Cheia", "Vazia"]], [id, null], [null, null]]);
  });

  it("recusa em português: texto, sem Pilar, Pilar que não existe, sem resposta certa, nenhuma ou todas as opções", async () => {
    const [id] = await createPillars(["Gôndola"]);
    const refused = async (item: unknown) => { const r = await putDraft([item]); expect(r.status).toBe(422); return errorOf(r); };
    expect(await refused(text("Observação", { scoring: { pillarId: id } }))).toBe('"Observação" é de Texto curto e não pontua na Nota.');
    expect(await refused(yesNo("Cheia?", { scoring: { correct: true } }))).toBe('Escolha o Pilar em que "Cheia?" pontua.');
    expect(await refused(yesNo("Cheia?", { scoring: { pillarId: crypto.randomUUID(), correct: true } }))).toContain("não existe");
    expect(await refused(yesNo("Cheia?", { scoring: { pillarId: id } }))).toBe('Diga qual resposta vale ponto em "Cheia?": Sim ou Não.');
    expect(await refused(choice("Estado", { scoring: { pillarId: id, correct: [] } }))).toBe('Escolha ao menos uma opção que vale ponto em "Estado".');
    expect(await refused(choice("Estado", { scoring: { pillarId: id, correct: ["Cheia", "Metade", "Vazia"] } }))).toContain("Nem todas as opções");
    expect(await refused(choice("Estado", { scoring: { pillarId: id, correct: ["Outra"] } }))).toContain("não está na lista de opções");
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM checklist_items").get()).toEqual({ n: 0 });
  });

  it("só o Admin salva a marca: Promotor e Supervisor recebem 403", async () => {
    const [id] = await createPillars(["Gôndola"]);
    for (const user of ["p1", "s1", "d1"]) expect((await putDraft([yesNo("Cheia?", { scoring: { pillarId: id, correct: true } })], user)).status).toBe(403);
  });

  it("o pacote do dia e a leitura do Promotor nunca entregam a marca, o Pilar nem a resposta certa", async () => {
    const [id] = await createPillars(["Gôndola"]);
    await putDraft([yesNo("Gôndola cheia?", { scoring: { pillarId: id, correct: true } }), choice("Estado", { scoring: { pillarId: id, correct: ["Cheia"] } })]);
    await publish();
    const pack = await world.request("p1", "GET", "/field/package");
    const body = await pack.text();
    expect(body).not.toContain(id);
    expect(body).not.toMatch(/scoring|pontua|correct/i);
    const { visit, items } = await startedVisit();
    await answer(visit.id, items[0]!, true);
    const history = await (await world.request("p1", "GET", "/field/package")).text();
    expect(history).not.toContain(id);
  });
});

describe("Nota com Pilares do Checklist (API)", () => {
  /** Dois Pilares (60 e 40): o primeiro com dois itens Sim/Não, o segundo com um. Sistema com peso 0, como no runbook da Nota. */
  async function twoPillars() {
    const [first, second] = await createPillars(["Gôndola", "Material de PDV"]);
    await putDraft([
      yesNo("Gôndola cheia?", { required: false, scoring: { pillarId: first, correct: true } }),
      yesNo("Gôndola limpa?", { required: false, scoring: { pillarId: first, correct: true } }),
      yesNo("Material colocado?", { required: false, scoring: { pillarId: second, correct: true } }),
    ]);
    await publish();
    expect((await setWeights([{ id: first!, name: "Gôndola", weight: 60 }, { id: second!, name: "Material de PDV", weight: 40 }])).status).toBe(200);
    return { first: first!, second: second! };
  }

  it("exemplo do runbook: um acerto e um erro valem 50, o outro Pilar vale 100 e a Nota fica 70", async () => {
    await twoPillars();
    const { visit, items } = await startedVisit();
    await answer(visit.id, items[0]!, true);
    await answer(visit.id, items[1]!, false);
    await answer(visit.id, items[2]!, true);
    expect((await finish(visit.id)).status).toBe(200);
    const score = await scoreOf(visit.id);
    expect(score).toMatchObject({ state: "scored", score: 70 });
    expect(score.pillars.filter((pillar) => pillar.applicable).map((pillar) => [pillar.label, pillar.weight, pillar.value])).toEqual([["Gôndola", 60, 50], ["Material de PDV", 40, 100]]);
    expect(score.pillars.find((pillar) => pillar.label === "Gôndola")?.detail).toBe('1 item errado ou sem resposta de 2: "Gôndola limpa?"');
  });

  it("item que pontua e não foi respondido vale 0, mesmo opcional, sem redistribuir o peso", async () => {
    const [first] = await createPillars(["Gôndola"]);
    await putDraft([yesNo("Cheia?", { required: false, scoring: { pillarId: first, correct: true } }), yesNo("Limpa?", { required: false, scoring: { pillarId: first, correct: true } })]);
    await publish();
    await setWeights([{ id: first!, name: "Gôndola", weight: 100 }]);
    const { visit, items } = await startedVisit();
    await answer(visit.id, items[0]!, true);
    expect((await finish(visit.id)).status).toBe(200);
    expect(await scoreOf(visit.id)).toMatchObject({ state: "scored", score: 50 });
  });

  it("múltipla escolha: vale a opção entre as certas; Foto vale a presença da foto", async () => {
    const [id] = await createPillars(["Gôndola"]);
    await putDraft([
      choice("Estado", { scoring: { pillarId: id, correct: ["Cheia", "Metade"] } }),
      choice("Outro estado", { scoring: { pillarId: id, correct: ["Cheia"] } }),
      photoItem("Foto da gôndola", { scoring: { pillarId: id } }),
      photoItem("Foto do cartaz", { scoring: { pillarId: id } }),
    ]);
    await publish();
    await setWeights([{ id: id!, name: "Gôndola", weight: 100 }]);
    const { visit, items } = await startedVisit();
    await answer(visit.id, items[0]!, "Metade");
    await answer(visit.id, items[1]!, "Metade");
    expect((await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: items[2]! })).status).toBe(201);
    expect((await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: items[3]! })).status).toBe(201);
    expect((await finish(visit.id)).status).toBe(200);
    // Acertos: Estado (Metade está entre as certas), as duas fotos. Erro: Outro estado.
    expect(await scoreOf(visit.id)).toMatchObject({ state: "scored", score: 75 });
  });

  it("item inativo e item de Texto não entram na conta", async () => {
    const [id] = await createPillars(["Gôndola"]);
    await putDraft([
      yesNo("Cheia?", { required: false, scoring: { pillarId: id, correct: true } }),
      yesNo("Desativada?", { active: false, scoring: { pillarId: id, correct: true } }),
      text("Observação", { required: false }),
    ]);
    await publish();
    await setWeights([{ id: id!, name: "Gôndola", weight: 100 }]);
    const { visit, items } = await startedVisit();
    await answer(visit.id, items[0]!, true);
    await finish(visit.id);
    expect(await scoreOf(visit.id)).toMatchObject({ score: 100 });
  });

  it("a Nota gravada não muda com outra resposta certa, outro Pilar ou outros pesos depois", async () => {
    const { first, second } = await twoPillars();
    const { visit, items } = await startedVisit();
    await answer(visit.id, items[0]!, true);
    await answer(visit.id, items[1]!, false);
    await answer(visit.id, items[2]!, true);
    await finish(visit.id);
    const before = await scoreOf(visit.id);
    expect(before.score).toBe(70);
    // Versão nova do Checklist com resposta certa invertida e item em outro Pilar.
    await putDraft([
      yesNo("Gôndola cheia?", { scoring: { pillarId: second, correct: false } }),
      yesNo("Gôndola limpa?", { scoring: { pillarId: second, correct: false } }),
      yesNo("Material colocado?", { scoring: { pillarId: first, correct: false } }),
    ]);
    await publish();
    await setWeights([{ id: first, name: "Gôndola", weight: 10 }, { id: second, name: "Material de PDV", weight: 90 }]);
    expect(await scoreOf(visit.id)).toEqual(before);
    // A correção do Admin recalcula com a definição e os pesos da época (a Visita fixou a versão 1 do Checklist).
    expect((await world.request("a1", "POST", `/visits/${visit.id}/score/recalculate`, {})).status).toBe(200);
    expect(await scoreOf(visit.id)).toMatchObject({ score: 70 });
  });

  it("uma Visita nova usa a versão do Checklist e os pesos vigentes quando termina", async () => {
    const { first, second } = await twoPillars();
    await putDraft([
      yesNo("Gôndola cheia?", { scoring: { pillarId: first, correct: false } }),
      yesNo("Material colocado?", { scoring: { pillarId: second, correct: true } }),
    ]);
    await publish();
    await setWeights([{ id: first, name: "Gôndola", weight: 50 }, { id: second, name: "Material de PDV", weight: 50 }]);
    const { visit, items } = await startedVisit();
    await answer(visit.id, items[0]!, true);
    await answer(visit.id, items[1]!, true);
    await finish(visit.id);
    expect(await scoreOf(visit.id)).toMatchObject({ score: 50 });
  });

  it("o que não pontuou aparece em fato contável e nunca revela a resposta certa", async () => {
    await twoPillars();
    const { visit, items } = await startedVisit();
    await answer(visit.id, items[0]!, false);
    await finish(visit.id);
    const score = await scoreOf(visit.id);
    const body = JSON.stringify(score);
    expect(score.pillars.find((pillar) => pillar.label === "Gôndola")?.detail).toBe('2 itens errados ou sem resposta de 2: "Gôndola cheia?", "Gôndola limpa?"');
    // "correctedAt" é a data da correção do Admin, não a resposta certa.
    expect(body).not.toMatch(/"correct"|resposta certa|vale ponto|scoring/i);
  });

  it("leitura por perfil: Admin e Supervisor da Região leem; Promotor dono lê; outra Região e outra Empresa não encontram; Diretoria não lê a Visita", async () => {
    await twoPillars();
    const { visit, items } = await startedVisit();
    await answer(visit.id, items[0]!, true);
    await finish(visit.id);
    for (const user of ["a1", "s1", "p1"]) expect((await world.request(user, "GET", `/visits/${visit.id}/score`)).status).toBe(200);
    expect((await world.request("s2", "GET", `/visits/${visit.id}/score`)).status).toBe(404);
    expect((await world.request("a2", "GET", `/visits/${visit.id}/score`)).status).toBe(404);
    expect((await world.request("p2", "GET", `/visits/${visit.id}/score`)).status).toBe(404);
    expect((await world.request("d1", "GET", `/visits/${visit.id}/score`)).status).toBe(403);
    const admin = await scoreOf(visit.id, "a1");
    expect(admin.pillars.filter((pillar) => pillar.applicable).map((pillar) => pillar.label)).toEqual(["Gôndola", "Material de PDV"]);
  });

  it("sem item que pontua em um Pilar com peso, o Pilar sai só daquela Visita e os outros se redistribuem", async () => {
    const [first, second] = await createPillars(["Gôndola", "Material de PDV"]);
    await putDraft([yesNo("Gôndola cheia?", { scoring: { pillarId: first, correct: true } }), yesNo("Material colocado?", { scoring: { pillarId: second, correct: true } })]);
    await publish();
    await setWeights([{ id: first!, name: "Gôndola", weight: 50 }, { id: second!, name: "Material de PDV", weight: 50 }]);
    // Versão sem itens do segundo Pilar, publicada com o peso dele zerado primeiro.
    await setWeights([{ id: first!, name: "Gôndola", weight: 100 }, { id: second!, name: "Material de PDV", weight: 0 }]);
    await putDraft([yesNo("Gôndola cheia?", { scoring: { pillarId: first, correct: true } })]);
    await publish();
    const { visit, items } = await startedVisit();
    await answer(visit.id, items[0]!, true);
    await finish(visit.id);
    const score = await scoreOf(visit.id);
    expect(score.score).toBe(100);
    expect(score.pillars.find((pillar) => pillar.label === "Material de PDV")).toMatchObject({ applicable: false, value: null });
  });
});
