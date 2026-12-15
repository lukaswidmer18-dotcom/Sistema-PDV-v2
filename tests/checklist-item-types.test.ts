import { beforeEach, describe, expect, it } from "vitest";
import { parseDraftItems } from "../src/checklist-domain";
import { editorTypeOptions, itemsFromConfig, newEditorItem, toDraftPayload, validateEditorItem, type ChecklistConfigResponse } from "../src/checklist-editor-model";
import {
  CHECKLIST_ITEM_TYPES, RELEASED_ITEM_TYPES, isReleasedType, typesForSql, validateChoices, type ChecklistItemType,
} from "../src/checklist-item-types";
import { createWorld, type TestWorld } from "./photo-fixture";

let world: TestWorld;
beforeEach(async () => { world = await createWorld(); });

const photo = (label: string, extra: Record<string, unknown> = {}) => ({ label, required: true, active: true, minPhotos: 1, maxPhotos: 2, ...extra });
const putDraft = (items: unknown[], user = "a1") => world.request(user, "PUT", "/checklist/draft", { items });
type Row = { answer_type: string; min_photos: number | null; max_photos: number | null; choices_json: string | null; photo_required: number };
const storedItems = () => world.sqlite.prepare("SELECT answer_type,min_photos,max_photos,choices_json,photo_required FROM checklist_items ORDER BY position").all() as Row[];
const versionCount = () => (world.sqlite.prepare("SELECT COUNT(*) AS n FROM checklist_versions").get() as { n: number }).n;

/** Item mínimo válido de cada tipo, para provar que a recusa vem do tipo e não de outro campo. */
const validItem: Record<ChecklistItemType, Record<string, unknown>> = {
  photo: photo("Foto"),
  yes_no: { label: "Preço visível?", required: true, active: true, answerType: "yes_no" },
  text: { label: "Observação", required: false, active: true, answerType: "text" },
  multiple_choice: { label: "Gôndola", required: true, active: true, answerType: "multiple_choice", choices: ["Cheia", "Metade", "Vazia"] },
};

describe("rascunho com tipo de item (pela API)", () => {
  it("sem tipo informado (cliente antigo) vale Foto, como sempre valeu", async () => {
    expect((await putDraft([photo("Exposição")])).status).toBe(200);
    expect(storedItems()).toEqual([{ answer_type: "photo", min_photos: 1, max_photos: 2, choices_json: null, photo_required: 0 }]);
  });

  it("com o tipo Foto explícito grava igual", async () => {
    expect((await putDraft([photo("Exposição", { answerType: "photo" })])).status).toBe(200);
    expect(storedItems()).toEqual([{ answer_type: "photo", min_photos: 1, max_photos: 2, choices_json: null, photo_required: 0 }]);
  });

  it("o item de Foto ignora a marca 'exige foto': a foto já é a resposta", async () => {
    expect((await putDraft([photo("Exposição", { photoRequired: true })])).status).toBe(200);
    expect(storedItems()[0]?.photo_required).toBe(0);
  });

  it.each(["multiple_choice"] as const)("recusa com 422 o tipo %s, ainda não liberado, e não grava nada", async (type) => {
    const response = await putDraft([photo("Antes"), validItem[type]]);
    expect(response.status).toBe(422);
    expect((await world.json<{ error: string }>(response)).error).toMatch(/ainda não está disponível/i);
    expect(versionCount()).toBe(0);
    expect(storedItems()).toEqual([]);
  });

  it("recusa com 400 um tipo que não existe", async () => {
    const response = await putDraft([photo("A", { answerType: "numero" })]);
    expect(response.status).toBe(400);
    expect(versionCount()).toBe(0);
  });

  it("a leitura da configuração devolve tipo, opções e a marca 'exige foto' de cada item", async () => {
    await putDraft([photo("Exposição")]);
    const config = await world.json<{ items: Array<Record<string, unknown>>; unsupportedItems: number }>(await world.request("a1", "GET", "/checklist/config"));
    expect(config.unsupportedItems).toBe(0);
    expect(config.items).toMatchObject([{ label: "Exposição", answer_type: "photo", choices: null, photo_required: 0, min_photos: 1, max_photos: 2 }]);
  });

  it("a leitura devolve também os itens de tipo não liberado e só esses contam como 'não suportados'", async () => {
    world.sqlite.exec(`INSERT INTO checklist_versions(id,company_id,version_number,state,created_by) VALUES ('v1','c1',1,'DRAFT','a1');
      INSERT INTO checklist_items(id,company_id,checklist_version_id,position,label,answer_type,required,min_photos,max_photos) VALUES ('i1','c1','v1',1,'Foto da gôndola','photo',1,1,2);
      INSERT INTO checklist_items(id,company_id,checklist_version_id,position,label,answer_type,required,choices_json,photo_required) VALUES ('i2','c1','v1',2,'Situação','multiple_choice',1,'["Cheia","Vazia"]',1);
      INSERT INTO checklist_items(id,company_id,checklist_version_id,position,label,answer_type,required) VALUES ('i3','c1','v1',3,'Observação','text',0)`);
    const config = await world.json<{ items: Array<Record<string, unknown>>; unsupportedItems: number }>(await world.request("a1", "GET", "/checklist/config"));
    expect(config.unsupportedItems).toBe(1);
    expect(config.items.map((entry) => entry.answer_type)).toEqual(["photo", "multiple_choice", "text"]);
    expect(config.items[1]).toMatchObject({ choices: ["Cheia", "Vazia"], photo_required: 1 });
    // Com item de tipo não liberado, o servidor continua recusando a edição (409), sem perder o item.
    expect((await putDraft([photo("A")])).status).toBe(409);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM checklist_items").get()).toEqual({ n: 3 });
  });

  it("um Checklist só de fotos não é bloqueado e salva normalmente várias vezes", async () => {
    expect((await putDraft([photo("A")])).status).toBe(200);
    expect((await putDraft([photo("A"), photo("B", { required: false, minPhotos: 0 })])).status).toBe(200);
    const config = await world.json<{ unsupportedItems: number }>(await world.request("a1", "GET", "/checklist/config"));
    expect(config.unsupportedItems).toBe(0);
  });

  it("o Admin de outra Empresa não vê nem altera o rascunho", async () => {
    await putDraft([photo("Segredo da Empresa Um")]);
    const other = await world.json<{ draft: unknown; items: unknown[] }>(await world.request("a2", "GET", "/checklist/config"));
    expect(other.draft).toBeNull();
    expect(other.items).toEqual([]);
    expect((await putDraft([photo("Da Empresa Dois")], "a2")).status).toBe(200);
    const first = await world.json<{ items: Array<{ label: string }> }>(await world.request("a1", "GET", "/checklist/config"));
    expect(first.items.map((entry) => entry.label)).toEqual(["Segredo da Empresa Um"]);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM checklist_versions WHERE company_id='c1'").get()).toEqual({ n: 1 });
  });

  it("Promotor e Supervisor não leem nem gravam a configuração", async () => {
    expect((await world.request("p1", "GET", "/checklist/config")).status).toBe(403);
    expect((await putDraft([photo("A")], "s1")).status).toBe(403);
  });
});

describe("lista única de tipos liberados", () => {
  it("o servidor aceita exatamente os tipos liberados e recusa os demais com 422", () => {
    for (const type of CHECKLIST_ITEM_TYPES) {
      const parsed = parseDraftItems([validItem[type]]);
      if (isReleasedType(type)) expect(parsed.error, type).toBeUndefined();
      else expect(parsed, type).toMatchObject({ status: 422 });
    }
  });

  it("o seletor do editor lista exatamente os tipos liberados, nem mais nem menos", () => {
    expect(editorTypeOptions().map((option) => option.value)).toEqual(CHECKLIST_ITEM_TYPES.filter((type) => RELEASED_ITEM_TYPES.includes(type)));
  });

  it("o editor recusa um tipo não liberado e o servidor recusa o mesmo tipo: as duas pontas concordam", () => {
    for (const type of CHECKLIST_ITEM_TYPES) {
      const editorSays = validateEditorItem({ ...newEditorItem("x"), label: "Item", answerType: type, choices: ["A", "B"] }) === null;
      const serverSays = parseDraftItems([validItem[type]]).items !== undefined;
      expect({ type, editorSays }).toEqual({ type, editorSays: serverSays });
    }
  });

  it("hoje Foto, Sim/Não e Texto curto estão liberados", () => {
    expect(RELEASED_ITEM_TYPES).toEqual(["photo", "yes_no", "text"]);
    expect(typesForSql()).toBe("'photo','yes_no','text'");
  });

  it("typesForSql recusa nome de tipo desconhecido", () => {
    expect(() => typesForSql(["photo'); DROP TABLE x;--" as ChecklistItemType])).toThrow(/desconhecido/i);
  });
});

describe("validação por tipo (liberando os tipos só no teste)", () => {
  const all = [...CHECKLIST_ITEM_TYPES];

  it("Sim/Não e Texto não levam fotos nem opções, e guardam a marca 'exige foto'", () => {
    const parsed = parseDraftItems([{ ...validItem.yes_no, photoRequired: true }, validItem.text], all);
    expect(parsed.items).toEqual([
      { label: "Preço visível?", required: true, active: true, answerType: "yes_no", minPhotos: null, maxPhotos: null, choices: null, photoRequired: true },
      { label: "Observação", required: false, active: true, answerType: "text", minPhotos: null, maxPhotos: null, choices: null, photoRequired: false },
    ]);
  });

  it("opções só existem na múltipla escolha", () => {
    expect(parseDraftItems([{ ...validItem.yes_no, choices: ["A", "B"] }], all).error).toMatch(/múltipla escolha/i);
    expect(parseDraftItems([{ ...validItem.text, choices: [] }], all).items).toBeDefined();
  });

  it("a múltipla escolha guarda as opções limpas e valida a lista", () => {
    expect(parseDraftItems([{ ...validItem.multiple_choice, choices: ["  Cheia ", "Vazia"] }], all).items?.[0]?.choices).toEqual(["Cheia", "Vazia"]);
    for (const choices of [undefined, ["só uma"], Array.from({ length: 11 }, (_, i) => `O${i}`), ["A", " "], ["A", "x".repeat(81)], ["Sim", "sim"], ["Opção", "OPCAO"], ["Opção", "opcão"]]) {
      expect(parseDraftItems([{ ...validItem.multiple_choice, choices }], all).error, JSON.stringify(choices)).toBeTruthy();
    }
  });

  it("a marca 'exige foto' precisa ser verdadeiro ou falso", () => {
    expect(parseDraftItems([{ ...validItem.yes_no, photoRequired: "sim" }], all).error).toMatch(/exige foto/i);
  });

  it("validateChoices aceita de 2 a 10 opções de até 80 caracteres", () => {
    expect(validateChoices(["A", "B"]).choices).toEqual(["A", "B"]);
    expect(validateChoices(Array.from({ length: 10 }, (_, i) => `O${i}`)).error).toBeUndefined();
    expect(validateChoices(["x".repeat(80), "y"]).error).toBeUndefined();
    expect(validateChoices("A,B").error).toBeTruthy();
  });
});

describe("modelo do editor com o tipo do item", () => {
  it("carrega tipo, opções e a marca 'exige foto' do que o servidor devolve", () => {
    const config: ChecklistConfigResponse = {
      draft: null, current: { id: "v", version_number: 1 }, unsupportedItems: 1,
      items: [
        { id: "a", label: "Foto", required: 1, active: 1, answer_type: "photo", min_photos: 1, max_photos: 2, choices: null, photo_required: 0 },
        { id: "b", label: "Situação", required: 1, active: 1, answer_type: "multiple_choice", min_photos: null, max_photos: null, choices: ["Cheia", "Vazia"], photo_required: 1 },
      ],
    };
    const items = itemsFromConfig(config, () => "novo");
    expect(items.map((item) => item.answerType)).toEqual(["photo", "multiple_choice"]);
    expect(items[1]).toMatchObject({ choices: ["Cheia", "Vazia"], photoRequired: true });
  });

  it("a regra de fotos só vale para o item de Foto", () => {
    const yesNo = { ...newEditorItem("x"), label: "Preço visível?", answerType: "yes_no" as const, minPhotos: 0, maxPhotos: 0 };
    expect(validateEditorItem(yesNo)).toBeNull();
    // Tipo ainda não liberado é recusado antes de qualquer regra de foto.
    expect(validateEditorItem({ ...yesNo, answerType: "multiple_choice" as const })).toMatch(/ainda não está disponível/i);
    expect(validateEditorItem({ ...newEditorItem("y"), label: "Foto", maxPhotos: 0 })).toMatch(/1 a 30/);
  });

  it("o envio ao servidor depende do tipo: Foto manda fotos; os outros mandam a marca e as opções", () => {
    const base = { ...newEditorItem("x"), label: "Item" };
    expect(toDraftPayload([base]).items[0]).toEqual({ label: "Item", required: true, active: true, answerType: "photo", minPhotos: 1, maxPhotos: 1 });
    expect(toDraftPayload([{ ...base, answerType: "yes_no", photoRequired: true }]).items[0])
      .toEqual({ label: "Item", required: true, active: true, answerType: "yes_no", photoRequired: true });
    expect(toDraftPayload([{ ...base, answerType: "multiple_choice", choices: ["A", "B"] }]).items[0])
      .toEqual({ label: "Item", required: true, active: true, answerType: "multiple_choice", photoRequired: false, choices: ["A", "B"] });
  });
});
