import { beforeEach, describe, expect, it, vi } from "vitest";
import { editorTypeOptions, newEditorItem, validateEditorItem } from "../src/checklist-editor-model";
import { createWorld, type TestWorld } from "./photo-fixture";

/**
 * Hoje os quatro tipos estão liberados. A proteção que impede o editor de apagar item de tipo não liberado continua
 * valendo para o futuro (ou para uma lista que encolha); aqui a lista de liberados é trocada só neste arquivo, para
 * a múltipla escolha voltar a ser um tipo que o app ainda não responde.
 */
vi.mock("../src/checklist-item-types", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/checklist-item-types")>();
  const released = ["photo", "yes_no", "text"] as const;
  return {
    ...original,
    RELEASED_ITEM_TYPES: released,
    isReleasedType: (type: string, list: readonly string[] = released) => list.includes(type),
    typesForSql: (types: readonly string[] = released) => types.map((type) => `'${type}'`).join(","),
    selectableItemTypes: (list: readonly string[] = released) => original.selectableItemTypes(list as never),
  };
});

let world: TestWorld;
beforeEach(async () => { world = await createWorld(); });

const photo = (label: string) => ({ label, required: true, active: true, minPhotos: 1, maxPhotos: 2 });
const choiceItem = { label: "Gôndola", required: true, active: true, answerType: "multiple_choice", choices: ["Cheia", "Vazia"] };
const putDraft = (items: unknown[]) => world.request("a1", "PUT", "/checklist/draft", { items });
const storedCount = () => (world.sqlite.prepare("SELECT COUNT(*) AS n FROM checklist_items").get() as { n: number }).n;

describe("tipo ainda não liberado", () => {
  it("o servidor recusa com 422 e não grava nada", async () => {
    const response = await putDraft([photo("Antes"), choiceItem]);
    expect(response.status).toBe(422);
    expect((await world.json<{ error: string }>(response)).error).toMatch(/ainda não está disponível/i);
    expect(storedCount()).toBe(0);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM checklist_versions").get()).toEqual({ n: 0 });
  });

  it("o editor não o lista nem o aceita: as duas pontas concordam", () => {
    expect(editorTypeOptions().map((option) => option.value)).toEqual(["photo", "text", "yes_no"]);
    expect(validateEditorItem({ ...newEditorItem("x"), label: "Item", answerType: "multiple_choice", choices: ["A", "B"] })).toMatch(/ainda não está disponível/i);
  });

  it("a leitura devolve o item de tipo não liberado, só ele conta como 'não suportado' e a edição fica bloqueada (409)", async () => {
    world.sqlite.exec(`INSERT INTO checklist_versions(id,company_id,version_number,state,created_by) VALUES ('v1','c1',1,'DRAFT','a1');
      INSERT INTO checklist_items(id,company_id,checklist_version_id,position,label,answer_type,required,min_photos,max_photos) VALUES ('i1','c1','v1',1,'Foto da gôndola','photo',1,1,2);
      INSERT INTO checklist_items(id,company_id,checklist_version_id,position,label,answer_type,required,choices_json) VALUES ('i2','c1','v1',2,'Situação','multiple_choice',1,'["Cheia","Vazia"]')`);
    const config = await world.json<{ items: Array<Record<string, unknown>>; unsupportedItems: number }>(await world.request("a1", "GET", "/checklist/config"));
    expect(config.unsupportedItems).toBe(1);
    expect(config.items[1]).toMatchObject({ answer_type: "multiple_choice", choices: ["Cheia", "Vazia"] });
    expect((await putDraft([photo("A")])).status).toBe(409);
    expect(storedCount()).toBe(2);
  });

  it("bloqueia (409) criar rascunho a partir de versão publicada com item de tipo não liberado", async () => {
    world.sqlite.exec(`INSERT INTO checklist_versions(id,company_id,version_number,state,created_by) VALUES ('v-mc','c1',1,'DRAFT','a1');
      INSERT INTO checklist_items(id,company_id,checklist_version_id,position,label,answer_type,required,choices_json) VALUES ('i-mc','c1','v-mc',1,'Comentário','multiple_choice',1,'["Sim","Não"]');
      UPDATE checklist_versions SET state='PUBLISHED',published_at=datetime('now'),is_current=1 WHERE id='v-mc'`);
    const config = await world.json<{ unsupportedItems: number }>(await world.request("a1", "GET", "/checklist/config"));
    expect(config.unsupportedItems).toBe(1);
    expect((await putDraft([photo("A")])).status).toBe(409);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM checklist_versions WHERE company_id='c1'").get()).toEqual({ n: 1 });
  });
});
