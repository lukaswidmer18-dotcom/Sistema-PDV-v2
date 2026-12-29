import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany, importClient, table } from "./import-harness";

let h: AppHarness;
let admin: TestUser;
let client: ReturnType<typeof importClient>;

beforeEach(() => {
  h = createAppHarness();
  admin = h.addUser({ role: "admin", username: "Admin Teste" });
  client = importClient(h, admin.token);
});

const head = ["Clifor", "Nome", "Classe"];
const classes = () => h.company.sqlite.prepare("SELECT clifor,name,pdv_class FROM pdvs ORDER BY clifor").all();
const notes = () => h.company.sqlite.prepare("SELECT note FROM import_batches ORDER BY rowid").all().map((row) => (row as { note: string | null }).note);

describe("Classe do PDV pela planilha", () => {
  it("cria com a Classe da planilha, em maiúscula, e com C quando a célula está vazia", async () => {
    const response = await client.commit("pdvs", table(head, ["1", "Mercado A", "A"], ["2", "Mercado B", "b"], ["3", "Mercado C", ""]));
    expect(response.json.counts).toMatchObject({ create: 3, errorRows: 0 });
    expect(classes()).toEqual([
      { clifor: "1", name: "Mercado A", pdv_class: "A" }, { clifor: "2", name: "Mercado B", pdv_class: "B" }, { clifor: "3", name: "Mercado C", pdv_class: "C" }]);
    expect(response.json.classChanges).toEqual([]);
    expect(response.json.fileWarnings.join(" ")).not.toContain("Classe");
    expect(notes()).toEqual([null]);
  });

  it("atualiza a Classe, preserva com célula vazia e mostra quem muda antes de gravar", async () => {
    await client.commit("pdvs", table(head, ["1", "Mercado A", "A"], ["2", "Mercado B", "B"], ["3", "Mercado C", ""]));
    const file = table(head, ["1", "", ""], ["2", "", "b"], ["3", "", "a"]);

    const preview = await client.preview("pdvs", file);
    expect(preview.json.counts).toMatchObject({ update: 1, unchanged: 2, create: 0, warnings: 0 });
    expect(preview.json.classChanges).toEqual([{ line: 4, pdvName: "Mercado C", from: "C", to: "A" }]);
    expect(preview.json.extra.classChanged).toBe(1);
    expect(preview.json.routeImpact).toEqual([]);

    expect((await client.commit("pdvs", file)).status).toBe(200);
    expect(classes()).toEqual([
      { clifor: "1", name: "Mercado A", pdv_class: "A" }, { clifor: "2", name: "Mercado B", pdv_class: "B" }, { clifor: "3", name: "Mercado C", pdv_class: "A" }]);
    expect(notes()).toEqual([null, "1 PDV mudou de Classe"]);

    const again = await client.commit("pdvs", file);
    expect(again.json).toMatchObject({ batchId: null, counts: { update: 0, unchanged: 3 } });
    expect(notes()).toHaveLength(2);
  });

  it("Classe inválida derruba só a linha, sem alterar nenhum campo do PDV", async () => {
    await client.commit("pdvs", table(head, ["1", "Mercado A", "A"], ["2", "Mercado B", "B"]));
    const response = await client.commit("pdvs", table(head, ["1", "Nome novo", "D"], ["2", "", "C"]));
    expect(response.json.counts).toMatchObject({ update: 1, errorRows: 1 });
    expect(response.json.issues).toEqual([expect.objectContaining({ line: 2, column: "Classe", value: "D", severity: "error" })]);
    expect(classes()).toEqual([{ clifor: "1", name: "Mercado A", pdv_class: "A" }, { clifor: "2", name: "Mercado B", pdv_class: "C" }]);
  });

  it("o relatório PDVs em atraso usa o intervalo da Classe importada", async () => {
    await client.commit("pdvs", table(head, ["1", "Mercado A", "C"]));
    h.company.sqlite.exec("UPDATE pdvs SET created_at=datetime('now','-20 days'),activated_at=NULL");
    const overdue = async () => (await h.request("/api/frequency/overdue", { token: admin.token })).json.items;
    expect(await overdue()).toEqual([]);

    await client.commit("pdvs", table(head, ["1", "", "A"]));
    expect(await overdue()).toEqual([expect.objectContaining({ pdvClass: "A", limit: 7 })]);
  });

  it("um Admin de outra Empresa não vê nem altera o PDV", async () => {
    await client.commit("pdvs", table(head, ["1", "Mercado A", "A"]));
    const second = addSecondCompany(h);
    const response = await importClient(h, second.token).commit("pdvs", table(head, ["1", "Outro", "B"]));
    expect(response.json.counts).toMatchObject({ create: 1, update: 0 });
    expect(classes()).toEqual([{ clifor: "1", name: "Mercado A", pdv_class: "A" }]);
  });
});
