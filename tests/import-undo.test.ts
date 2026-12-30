import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany, count, futureDay, importClient, table } from "./import-harness";
import type { ImportKind } from "../src/import-domain";
import type { Table } from "./import-harness";

let h: AppHarness;
let admin: TestUser;
let client: ReturnType<typeof importClient>;

beforeEach(() => {
  h = createAppHarness();
  admin = h.addUser({ role: "admin", username: "Admin Teste" });
  client = importClient(h, admin.token);
});

const run = async (kind: ImportKind, data: Table) => {
  const response = await client.commit(kind, data, { confirmImpact: true });
  expect(response.status).toBe(200);
  return response.json.batchId as string;
};
const undo = (batchId: string, token = admin.token) => h.request(`/api/imports/${batchId}/undo`, { method: "POST", token });
const all = (sql: string) => h.company.sqlite.prepare(sql).all().map((row) => ({ ...(row as object) }));
const exec = (sql: string) => h.company.sqlite.exec(sql);

const regionHead = ["Nome", "Fuso"];
const productHead = ["Código", "Nome", "Marca"];
const pdvHead = ["Clifor", "Nome", "Região", "Classe", "Situação"];
const linkHead = ["Clifor", "Código do Produto", "Ação"];
const promoterHead = ["Nome", "Região"];
const routeHead = ["Promotor", "Data", "Clifor", "Ordem"];

/** Região, dois PDVs e um Promotor, o mínimo para importar Rotas. */
async function fieldSetup() {
  await run("regions", table(regionHead, ["Norte", ""]));
  await run("pdvs", table(pdvHead, ["1", "Mercado Um", "Norte", "", ""], ["2", "Mercado Dois", "Norte", "", ""], ["3", "Mercado Três", "Norte", "", ""]));
  await run("promoters", table(promoterHead, ["Ana Campo", "Norte"]));
}
const activeStops = () => all(`SELECT p.clifor FROM route_stops rs JOIN pdvs p ON p.id=rs.pdv_id JOIN routes r ON r.id=rs.route_id
  WHERE rs.removed_at IS NULL AND r.deleted_at IS NULL ORDER BY rs.order_index`).map((row) => (row as { clifor: string }).clifor);

describe("Desfazer importação: quem e quando", () => {
  it("desfaz só o último lote de cada cadastro, sem abrir o anterior", async () => {
    const first = await run("regions", table(regionHead, ["Norte", ""]));
    const second = await run("regions", table(regionHead, ["Sul", ""]));
    const products = await run("products", table(productHead, ["P1", "Produto Um", ""]));
    const refused = await undo(first);
    expect(refused.status).toBe(409);
    expect(refused.json.code).toBe("not_latest");
    expect((await undo(second)).status).toBe(200);
    expect((await undo(first)).json.code).toBe("not_latest");
    expect((await undo(products)).status).toBe(200);
  });

  it("recusa lote com mais de 7 dias e lote já desfeito, sem alterar nada", async () => {
    const batch = await run("regions", table(regionHead, ["Norte", ""]));
    exec("UPDATE import_batches SET created_at=datetime('now','-8 days')");
    expect((await undo(batch)).json.code).toBe("expired");
    expect(count(h, "SELECT COUNT(*) AS n FROM regions")).toBe(1);
    exec("UPDATE import_batches SET created_at=datetime('now')");
    expect((await undo(batch)).status).toBe(200);
    const again = await undo(batch);
    expect(again.status).toBe(409);
    expect(again.json.code).toBe("already_undone");
  });

  it("recusa lote gravado antes deste recurso, sem dados para desfazer", async () => {
    const batch = await run("regions", table(regionHead, ["Norte", ""]));
    exec("DELETE FROM import_batch_changes");
    expect((await undo(batch)).json.code).toBe("no_undo_data");
  });

  it("só o Admin desfaz, e o Admin de outra Empresa não encontra o lote", async () => {
    const batch = await run("regions", table(regionHead, ["Norte", ""]));
    h.addRegion("r-x");
    for (const role of ["supervisor", "promotor", "diretoria"] as const) {
      const user = h.addUser({ role, regionId: "r-x" });
      expect((await undo(batch, user.token)).status).toBe(403);
    }
    const other = addSecondCompany(h);
    expect((await undo(batch, other.token)).status).toBe(404);
    expect((await undo(crypto.randomUUID())).status).toBe(404);
  });

  it("o histórico diz o que dá para desfazer, o motivo da recusa e quem desfez", async () => {
    await run("regions", table(regionHead, ["Norte", ""]));
    const latest = await run("regions", table(regionHead, ["Sul", ""]));
    const before = (await client.list()).json.batches;
    expect(before.find((batch: { id: string }) => batch.id === latest).undo).toEqual({ allowed: true, reason: null });
    expect(before.find((batch: { id: string }) => batch.id !== latest).undo.reason).toContain("última");
    await undo(latest);
    const after = (await client.list()).json.batches.find((batch: { id: string }) => batch.id === latest);
    expect(after.undo.allowed).toBe(false);
    expect(after.undone).toMatchObject({ byName: "Admin Teste", restored: 0, deleted: 1, deactivated: 0, skipped: [] });
  });

  it("guarda só o necessário para desfazer, e apaga depois de 7 dias", async () => {
    await run("products", table(productHead, ["P1", "Produto Um", "Marca A"]));
    await run("products", table(productHead, ["P1", "Produto Novo", ""]));
    const stored = all("SELECT changes_json FROM import_batch_changes ORDER BY rowid").map((row) => (row as { changes_json: string }).changes_json).join("");
    expect(stored).toContain('"before":{"name":"Produto Um"}');
    expect(stored).not.toContain("Marca A");
    exec("UPDATE import_batches SET created_at=datetime('now','-8 days')");
    await run("regions", table(regionHead, ["Norte", ""]));
    expect(count(h, "SELECT COUNT(*) AS n FROM import_batch_changes")).toBe(1);
  });
});

describe("Desfazer importação: cadastros", () => {
  it("Região criada sem uso é excluída; com PDV ativo continua e aparece no que não voltou", async () => {
    const batch = await run("regions", table(regionHead, ["Norte", ""], ["Sul", ""]));
    await run("pdvs", table(pdvHead, ["1", "Mercado Um", "Norte", "", ""]));
    const response = await undo(batch);
    expect(response.json).toMatchObject({ deleted: 1, deactivated: 0 });
    expect(response.json.skipped).toEqual([{ name: "Norte", reason: "tem PDVs ou usuários ativos" }]);
    expect(all("SELECT name,active FROM regions")).toEqual([{ name: "Norte", active: 1 }]);
  });

  it("Região criada com uso só por cadastro inativo é desativada", async () => {
    const batch = await run("regions", table(regionHead, ["Norte", ""]));
    await run("pdvs", table(pdvHead, ["1", "Mercado Um", "Norte", "", "Inativo"]));
    expect((await undo(batch)).json).toMatchObject({ deleted: 0, deactivated: 1 });
    expect(all("SELECT active FROM regions")).toEqual([{ active: 0 }]);
  });

  it("fuso atualizado volta ao anterior", async () => {
    await run("regions", table(regionHead, ["Norte", "America/Sao_Paulo"]));
    const batch = await run("regions", table(regionHead, ["Norte", "America/Manaus"]));
    expect((await undo(batch)).json).toMatchObject({ restored: 1 });
    expect(all("SELECT time_zone FROM regions")).toEqual([{ time_zone: "America/Sao_Paulo" }]);
  });

  it("Produto criado sem uso é excluído; com vínculo a PDV é desativado", async () => {
    await run("pdvs", table(pdvHead, ["1", "Mercado Um", "", "", ""]));
    const batch = await run("products", table(productHead, ["P1", "Usado", ""], ["P2", "Solto", ""]));
    await run("product_pdvs", table(linkHead, ["1", "P1", ""]));
    expect((await undo(batch)).json).toMatchObject({ deleted: 1, deactivated: 1 });
    expect(all("SELECT sku,active FROM products")).toEqual([{ sku: "P1", active: 0 }]);
  });

  it("campo editado depois não volta; os outros voltam", async () => {
    await run("products", table(productHead, ["P1", "Antigo", "Marca A"], ["P2", "Outro", ""]));
    const batch = await run("products", table(productHead, ["P1", "Da planilha", "Marca B"], ["P2", "Outro da planilha", ""]));
    exec("UPDATE products SET name='Editado à mão' WHERE sku='P1'");
    const response = await undo(batch);
    expect(response.json.restored).toBe(2);
    expect(response.json.skipped).toEqual([{ name: "Editado à mão", reason: "editado depois" }]);
    expect(all("SELECT sku,name,brand FROM products ORDER BY sku")).toEqual([{ sku: "P1", name: "Editado à mão", brand: "Marca A" }, { sku: "P2", name: "Outro", brand: "" }]);
  });

  it("PDV atualizado volta, inclusive a Classe; PDV criado sem uso é excluído", async () => {
    await run("pdvs", table(pdvHead, ["1", "Mercado Um", "", "A", ""]));
    const batch = await run("pdvs", table(pdvHead, ["1", "Outro Nome", "", "C", "Inativo"], ["2", "Novo", "", "", ""]));
    expect((await undo(batch)).json).toMatchObject({ restored: 1, deleted: 1 });
    expect(all("SELECT clifor,name,pdv_class,active FROM pdvs")).toEqual([{ clifor: "1", name: "Mercado Um", pdv_class: "A", active: 1 }]);
  });

  it("PDV criado e já em Rota é desativado e a Rota ganha revisão", async () => {
    await run("regions", table(regionHead, ["Norte", ""]));
    await run("promoters", table(promoterHead, ["Ana Campo", "Norte"]));
    const batch = await run("pdvs", table(pdvHead, ["1", "Mercado Um", "Norte", "", ""]));
    await run("routes", table(routeHead, ["Ana Campo", futureDay(5).br, "1", ""]));
    expect((await undo(batch)).json).toMatchObject({ deleted: 0, deactivated: 1 });
    expect(all("SELECT active FROM pdvs")).toEqual([{ active: 0 }]);
    expect(all("SELECT source FROM route_revisions ORDER BY revision_number").at(-1)).toEqual({ source: "pdv_deactivated" });
  });

  it("vínculo criado sai e vínculo desfeito volta", async () => {
    await run("pdvs", table(pdvHead, ["1", "Mercado Um", "", "", ""]));
    await run("products", table(productHead, ["P1", "Um", ""], ["P2", "Dois", ""]));
    await run("product_pdvs", table(linkHead, ["1", "P1", ""]));
    const batch = await run("product_pdvs", table(linkHead, ["1", "P1", "Desvincular"], ["1", "P2", ""]));
    expect((await undo(batch)).json).toMatchObject({ restored: 1, deleted: 1 });
    expect(all("SELECT p.sku FROM product_pdvs pp JOIN products p ON p.id=pp.product_id")).toEqual([{ sku: "P1" }]);
  });
});

describe("Desfazer importação: Promotores", () => {
  const logins = () => h.control.sqlite.prepare("SELECT username,active FROM auth_users WHERE role='promotor' ORDER BY username").all().map((row) => ({ ...(row as object) }));

  it("quem nunca entrou é excluído e o nome de usuário fica livre; quem já entrou é desativado", async () => {
    await run("regions", table(regionHead, ["Norte", ""]));
    const batch = await run("promoters", table(promoterHead, ["Ana Campo", "Norte"], ["Bia Campo", "Norte"]));
    exec("UPDATE users SET first_access_at=datetime('now') WHERE username='Bia Campo'");
    const response = await undo(batch);
    expect(response.json).toMatchObject({ deleted: 1, deactivated: 1, warnings: [] });
    expect(all("SELECT username,active FROM users WHERE role='promotor'")).toEqual([{ username: "Bia Campo", active: 0 }]);
    expect(logins()).toEqual([{ username: "Bia Campo", active: 0 }]);
    const again = await client.commit("promoters", table(promoterHead, ["Ana Campo", "Norte"]));
    expect(again.json.counts).toMatchObject({ create: 1, errorRows: 0 });
  });

  it("Promotor com Jornada aberta continua ativo e aparece no que não voltou", async () => {
    await run("regions", table(regionHead, ["Norte", ""]));
    const batch = await run("promoters", table(promoterHead, ["Ana Campo", "Norte"]));
    exec(`INSERT INTO journeys (id,company_id,promoter_id,region_id,local_date,time_zone,started_at,location_notice_accepted_at)
      SELECT 'j1','c1',u.id,u.region_id,date('now'),'America/Sao_Paulo',datetime('now'),datetime('now') FROM users u WHERE u.username='Ana Campo'`);
    expect((await undo(batch)).json.skipped).toEqual([{ name: "Ana Campo", reason: "tem Jornada aberta" }]);
    expect(logins()).toEqual([{ username: "Ana Campo", active: 1 }]);
  });
});

describe("Desfazer importação: casos da revisão", () => {
  it("Promotor que entrou com a senha provisória é desativado e os outros acessos saem sem erro", async () => {
    await run("regions", table(regionHead, ["Norte", ""]));
    const batch = await run("promoters", table(promoterHead, ["Ana Campo", "Norte"], ["Bia Campo", "Norte"]));
    h.control.sqlite.exec(`INSERT INTO sessions(id,user_id,token_hash,expires_at) SELECT 's-bia',id,'x',datetime('now','+1 hour') FROM auth_users WHERE username='Bia Campo'`);
    const response = await undo(batch);
    expect(response.status).toBe(200);
    expect(response.json).toMatchObject({ deleted: 1, deactivated: 1, warnings: [] });
    expect(h.control.sqlite.prepare("SELECT username,active FROM auth_users WHERE role='promotor'").all().map((row) => ({ ...(row as object) }))).toEqual([{ username: "Bia Campo", active: 0 }]);
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM sessions WHERE id='s-bia'").get()).toMatchObject({ n: 0 });
  });

  it("lote grande não faz consultas por linha", async () => {
    const rows = Array.from({ length: 300 }, (_, index) => [String(index + 1), `Mercado ${index + 1}`, "", "", ""]);
    await run("pdvs", table(pdvHead, ...rows));
    await run("products", table(productHead, ["P1", "Um", ""]));
    const links = await run("product_pdvs", table(linkHead, ...rows.map(([clifor]) => [clifor, "P1", ""])));
    const spy = vi.spyOn(h.company.d1, "prepare");
    const response = await undo(links);
    expect(response.json).toMatchObject({ deleted: 300 });
    expect(spy.mock.calls.length).toBeLessThan(30);
    expect(count(h, "SELECT COUNT(*) AS n FROM product_pdvs")).toBe(0);
  });

  it("não reativa PDV em Região que ficou inativa", async () => {
    await run("regions", table(regionHead, ["Norte", ""]));
    await run("pdvs", table(pdvHead, ["1", "Mercado Um", "Norte", "", ""]));
    const batch = await run("pdvs", table(pdvHead, ["1", "", "", "", "Inativo"]));
    exec("UPDATE regions SET active=0");
    expect((await undo(batch)).json.skipped).toEqual([{ name: "Mercado Um", reason: "a Região dele está inativa" }]);
    expect(all("SELECT active FROM pdvs")).toEqual([{ active: 0 }]);
  });

  it("PDV que trocou de Região volta, e com Rota na Região nova não", async () => {
    await run("regions", table(regionHead, ["Norte", ""], ["Sul", ""]));
    await run("pdvs", table(pdvHead, ["1", "Mercado Um", "Norte", "", ""], ["2", "Mercado Dois", "Norte", "", ""]));
    await run("promoters", table(promoterHead, ["Sol Campo", "Sul"]));
    const batch = await run("pdvs", table(pdvHead, ["1", "", "Sul", "", ""], ["2", "", "Sul", "", ""]));
    await run("routes", table(routeHead, ["Sol Campo", futureDay(5).br, "1", ""]));
    const response = await undo(batch);
    expect(response.json.restored).toBe(1);
    expect(response.json.skipped).toEqual([{ name: "Mercado Um", reason: "está em Rotas de hoje em diante na Região atual" }]);
    expect(all("SELECT p.clifor,r.name FROM pdvs p JOIN regions r ON r.id=p.region_id ORDER BY p.clifor")).toEqual([{ clifor: "1", name: "Sul" }, { clifor: "2", name: "Norte" }]);
  });

  it("Promotor com transporte configurado é desativado, sem perder o que foi configurado", async () => {
    await run("regions", table(regionHead, ["Norte", ""]));
    const batch = await run("promoters", table(promoterHead, ["Ana Campo", "Norte"]));
    exec("INSERT INTO promoter_transport (user_id,company_id,mode) SELECT id,company_id,'a_pe' FROM users WHERE username='Ana Campo'");
    expect((await undo(batch)).json).toMatchObject({ deleted: 0, deactivated: 1 });
    expect(count(h, "SELECT COUNT(*) AS n FROM promoter_transport")).toBe(1);
  });

  it("Admin Terceiro não desfaz importação de Promotores", async () => {
    await run("regions", table(regionHead, ["Norte", ""]));
    const batch = await run("promoters", table(promoterHead, ["Ana Campo", "Norte"]));
    const third = h.addUser({ role: "admin_terceiro" });
    expect((await undo(batch, third.token)).status).toBe(403);
    expect(count(h, "SELECT COUNT(*) AS n FROM users WHERE username='Ana Campo'")).toBe(1);
  });
});

describe("Desfazer importação: Rotas", () => {
  it("Rota criada pelo lote é apagada", async () => {
    await fieldSetup();
    const batch = await run("routes", table(routeHead, ["Ana Campo", futureDay(5).br, "1", ""]));
    expect((await undo(batch)).json).toMatchObject({ deleted: 1 });
    expect(count(h, "SELECT COUNT(*) AS n FROM routes WHERE deleted_at IS NULL")).toBe(0);
    expect(activeStops()).toEqual([]);
  });

  it("lista substituída volta ao que era, com revisão nova", async () => {
    await fieldSetup();
    const day = futureDay(5).br;
    await run("routes", table(routeHead, ["Ana Campo", day, "1", "1"], ["Ana Campo", day, "2", "2"]));
    const batch = await run("routes", table(routeHead, ["Ana Campo", day, "3", "1"], ["Ana Campo", day, "1", "2"]));
    expect((await undo(batch)).json).toMatchObject({ restored: 1 });
    expect(activeStops()).toEqual(["1", "2"]);
    expect(all("SELECT source FROM route_revisions ORDER BY revision_number").at(-1)).toEqual({ source: "import_undo" });
  });

  it("Rota mexida depois não volta", async () => {
    await fieldSetup();
    const day = futureDay(5).br;
    await run("routes", table(routeHead, ["Ana Campo", day, "1", ""]));
    const batch = await run("routes", table(routeHead, ["Ana Campo", day, "2", ""]));
    exec("UPDATE route_stops SET pdv_id=(SELECT id FROM pdvs WHERE clifor='3') WHERE removed_at IS NULL");
    const response = await undo(batch);
    expect(response.json.restored).toBe(0);
    expect(response.json.skipped[0].reason).toBe("editada depois");
    expect(activeStops()).toEqual(["3"]);
  });

  it("dia fechado nunca é tocado", async () => {
    await fieldSetup();
    const batch = await run("routes", table(routeHead, ["Ana Campo", futureDay(5).br, "1", ""]));
    exec("UPDATE routes SET route_date=date('now','-3 days')");
    const response = await undo(batch);
    expect(response.json.skipped[0].reason).toBe("dia já fechado");
    expect(activeStops()).toEqual(["1"]);
  });
});
