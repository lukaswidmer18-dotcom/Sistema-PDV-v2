import { beforeEach, describe, expect, it } from "vitest";
import { saveChecklistDraft } from "../src/checklist-storage";
import { parseDraftItems } from "../src/checklist-domain";
import { createWorld, type TestWorld } from "./photo-fixture";

let world: TestWorld;
beforeEach(async () => { world = await createWorld(); });

const item = (label: string, extra: Record<string, unknown> = {}) => ({ label, required: true, active: true, minPhotos: 1, maxPhotos: 2, ...extra });
const putDraft = (items: unknown[], user = "a1") => world.request(user, "PUT", "/checklist/draft", { items });
const publish = (body: Record<string, unknown> = {}, user = "a1") => world.request(user, "PATCH", "/checklist/draft/publish", body);
type VersionRow = { version_number: number; state: string; is_current: number; published_at: string | null };
const versions = () => world.sqlite.prepare("SELECT version_number,state,is_current,published_at FROM checklist_versions WHERE company_id='c1' ORDER BY version_number").all() as VersionRow[];

describe("publicação do rascunho", () => {
  it("promove o rascunho a versão publicada e vigente", async () => {
    expect((await putDraft([item("Exposição")])).status).toBe(200);
    const response = await publish();
    expect(response.status).toBe(200);
    expect(await world.json(response)).toMatchObject({ ok: true, version: 1 });
    const [first] = versions();
    expect(first).toMatchObject({ version_number: 1, state: "PUBLISHED", is_current: 1 });
    expect(first.published_at).not.toBeNull();
    const config = await world.json<{ current: { version_number: number }; draft: unknown }>(await world.request("a1", "GET", "/checklist/config"));
    expect(config.current.version_number).toBe(1);
    expect(config.draft).toBeNull();
  });

  it("troca a versão vigente: a anterior continua publicada, mas deixa de ser a atual", async () => {
    await putDraft([item("Exposição")]); await publish();
    await putDraft([item("Exposição"), item("Preço", { required: false, minPhotos: 0 })]); await publish();
    expect(versions().map(({ version_number, state, is_current }) => ({ version_number, state, is_current }))).toEqual([
      { version_number: 1, state: "PUBLISHED", is_current: 0 },
      { version_number: 2, state: "PUBLISHED", is_current: 1 },
    ]);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM checklist_versions WHERE company_id='c1' AND is_current=1").get()).toEqual({ n: 1 });
  });

  it("o índice parcial único exige desativar a vigente antes de ativar a nova", async () => {
    await putDraft([item("A")]); await publish();
    await putDraft([item("B")]);
    const draft = world.sqlite.prepare("SELECT id FROM checklist_versions WHERE state='DRAFT'").get() as { id: string };
    // Ordem errada: ativar primeiro viola checklist_one_current_per_company_idx.
    expect(() => world.sqlite.prepare("UPDATE checklist_versions SET state='PUBLISHED',published_at=datetime('now'),is_current=1 WHERE id=?").run(draft.id)).toThrow(/UNIQUE/);
    expect((await publish()).status).toBe(200);
    expect(versions().filter((version) => version.is_current === 1)).toHaveLength(1);
  });

  it("versão publicada é imutável: itens e versão não mudam nem somem", async () => {
    await putDraft([item("A")]); await publish();
    const published = world.sqlite.prepare("SELECT id FROM checklist_versions WHERE is_current=1").get() as { id: string };
    const entry = world.sqlite.prepare("SELECT id FROM checklist_items WHERE checklist_version_id=?").get(published.id) as { id: string };
    expect(() => world.sqlite.prepare("UPDATE checklist_items SET active=0 WHERE id=?").run(entry.id)).toThrow(/immutable/);
    expect(() => world.sqlite.prepare("UPDATE checklist_items SET label='Outro' WHERE id=?").run(entry.id)).toThrow(/immutable/);
    expect(() => world.sqlite.prepare("DELETE FROM checklist_items WHERE id=?").run(entry.id)).toThrow(/immutable/);
    expect(() => world.sqlite.prepare("INSERT INTO checklist_items(id,company_id,checklist_version_id,position,label,answer_type,required,min_photos,max_photos) VALUES ('x','c1',?,2,'Novo','photo',1,1,1)").run(published.id)).toThrow(/immutable/);
    expect(() => world.sqlite.prepare("UPDATE checklist_versions SET published_at='2020-01-01' WHERE id=?").run(published.id)).toThrow(/immutable/);
    expect(() => world.sqlite.prepare("UPDATE checklist_versions SET state='DRAFT',published_at=NULL WHERE id=?").run(published.id)).toThrow();
    expect(() => world.sqlite.prepare("DELETE FROM checklist_versions WHERE id=?").run(published.id)).toThrow(/cannot be deleted/);
  });

  it("desativar um item exige uma versão nova e não altera a Visita que já começou", async () => {
    await putDraft([item("A"), item("B")]); await publish();
    const visit = await world.startVisit("p1");
    const boundBefore = world.sqlite.prepare("SELECT checklist_version_id FROM visits WHERE id=?").get(visit.id);
    await putDraft([item("A"), item("B", { active: false, required: false, minPhotos: 0 })]); await publish();
    expect(world.sqlite.prepare("SELECT checklist_version_id FROM visits WHERE id=?").get(visit.id)).toEqual(boundBefore);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM checklist_items WHERE checklist_version_id=? AND active=1").get(visit.checklistVersionId)).toEqual({ n: 2 });
    const next = await world.startVisit("p2");
    expect(next.checklistVersionId).not.toBe(visit.checklistVersionId);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM checklist_items WHERE checklist_version_id=? AND active=1").get(next.checklistVersionId)).toEqual({ n: 1 });
  });

  it("o pacote de campo passa a entregar o checklist publicado, com mínimo e máximo", async () => {
    const before = await world.json<{ checklist: unknown }>(await world.request("p1", "GET", "/field/package"));
    expect(before.checklist).toBeNull();
    await putDraft([item("Exposição", { minPhotos: 2, maxPhotos: 3 })]); await publish();
    const pkg = await world.json<{ checklist: { version: number; items: Array<{ label: string; min_photos: number; max_photos: number }> } }>(await world.request("p1", "GET", "/field/package"));
    expect(pkg.checklist.version).toBe(1);
    expect(pkg.checklist.items).toMatchObject([{ label: "Exposição", min_photos: 2, max_photos: 3 }]);
  });
});

describe("regras da publicação", () => {
  it("só o Admin publica; sem rascunho, rascunho vazio e rascunho trocado são recusados", async () => {
    expect((await publish({}, "p1")).status).toBe(403);
    expect((await publish({}, "s1")).status).toBe(403);
    expect((await publish({}, "a2")).status).toBe(404);
    expect((await publish()).status).toBe(404);
    await putDraft([]);
    expect((await publish()).status).toBe(422);
    await putDraft([item("A")]);
    expect((await publish({ draftId: crypto.randomUUID() })).status).toBe(409);
    expect(versions()[0]).toMatchObject({ state: "DRAFT", is_current: 0 });
    expect((await publish()).status).toBe(200);
    expect((await publish()).status).toBe(404);
  });

  it("o rascunho de uma Empresa não é publicado por outra", async () => {
    await putDraft([item("A")]);
    expect((await publish({}, "a2")).status).toBe(404);
    expect(versions()[0].state).toBe("DRAFT");
  });
});

describe("salvar rascunho", () => {
  it("responde 400 para JSON inválido", async () => {
    const response = await world.app("a1", "PUT", "/checklist/draft", "isto não é json");
    expect(response.status).toBe(400);
  });

  it("bloqueia (409) criar rascunho a partir de versão com itens que o editor não suporta", async () => {
    world.sqlite.exec(`INSERT INTO checklist_versions(id,company_id,version_number,state,created_by) VALUES ('v-text','c1',1,'DRAFT','a1');
      INSERT INTO checklist_items(id,company_id,checklist_version_id,position,label,answer_type,required,choices_json) VALUES ('i-text','c1','v-text',1,'Comentário','multiple_choice',1,'["Sim","Não"]');
      UPDATE checklist_versions SET state='PUBLISHED',published_at=datetime('now'),is_current=1 WHERE id='v-text'`);
    const config = await world.json<{ unsupportedItems: number; items: unknown[] }>(await world.request("a1", "GET", "/checklist/config"));
    expect(config).toMatchObject({ unsupportedItems: 1, items: [{ answer_type: "multiple_choice", label: "Comentário" }] });
    const response = await putDraft([item("A")]);
    expect(response.status).toBe(409);
    expect(versions()).toHaveLength(1);
  });

  it("devolve 409, e não 500, quando dois rascunhos disputam o mesmo número de versão", async () => {
    await putDraft([item("A")]); await publish();
    // Leitura obsoleta do MAX(version_number): outro Admin acabou de criar a versão seguinte.
    const stale = { prepare: (sql: string) => /MAX\(version_number\)/.test(sql) ? { bind: () => ({ first: async () => ({ value: 0 }) }) } : world.d1.prepare(sql), batch: world.d1.batch.bind(world.d1) } as unknown as D1Database;
    const result = await saveChecklistDraft(stale, { companyId: "c1", actorId: "a1", items: [{ label: "B", required: true, active: true, minPhotos: 1, maxPhotos: 1 }] });
    expect(result).toMatchObject({ ok: false, status: 409 });
    expect(versions()).toHaveLength(1);
  });

  it("usa o rascunho existente em vez de criar outro", async () => {
    const first = await world.json<{ draftId: string }>(await putDraft([item("A")]));
    const second = await world.json<{ draftId: string }>(await putDraft([item("A"), item("B")]));
    expect(second.draftId).toBe(first.draftId);
    expect(versions()).toHaveLength(1);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM checklist_items WHERE checklist_version_id=?").get(first.draftId)).toEqual({ n: 2 });
  });
});

describe("mínimo e máximo de fotos do item", () => {
  it("valida mínimo entre 0 e o máximo e exige 1 foto no item obrigatório", () => {
    expect(parseDraftItems([{ label: "A", required: true, active: true, maxPhotos: 3 }])).toEqual({ items: [{ label: "A", required: true, active: true, answerType: "photo", minPhotos: 1, maxPhotos: 3, choices: null, photoRequired: false }] });
    expect(parseDraftItems([{ label: "A", required: false, active: true, maxPhotos: 3 }]).items?.[0].minPhotos).toBe(0);
    expect(parseDraftItems([{ label: "A", required: false, active: true, minPhotos: 2, maxPhotos: 3 }]).items?.[0].minPhotos).toBe(2);
    for (const bad of [
      { required: true, minPhotos: 0, maxPhotos: 2 }, { required: false, minPhotos: 4, maxPhotos: 3 }, { required: false, minPhotos: -1, maxPhotos: 3 },
      { required: false, minPhotos: 1.5, maxPhotos: 3 }, { required: false, minPhotos: "1", maxPhotos: 3 }, { required: false, minPhotos: 0, maxPhotos: 0 }, { required: false, minPhotos: 0, maxPhotos: 31 },
    ]) expect(parseDraftItems([{ label: "A", active: true, ...bad }]).error, JSON.stringify(bad)).toBeTruthy();
    expect(parseDraftItems([{ label: "  ", required: true, active: true, maxPhotos: 1 }]).error).toBeTruthy();
    expect(parseDraftItems(Array.from({ length: 51 }, () => item("A"))).error).toBeTruthy();
  });

  it("a API recusa mínimo inválido e guarda o mínimo explícito", async () => {
    expect((await putDraft([item("A", { minPhotos: 0 })])).status).toBe(400);
    expect((await putDraft([item("A", { minPhotos: 5, maxPhotos: 3 })])).status).toBe(400);
    expect((await putDraft([item("A", { required: false, minPhotos: 2, maxPhotos: 3 })])).status).toBe(200);
    expect(world.sqlite.prepare("SELECT required,min_photos,max_photos FROM checklist_items").get()).toEqual({ required: 0, min_photos: 2, max_photos: 3 });
  });
});
