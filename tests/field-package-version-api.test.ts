import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { snapshotRevision } from "./route-seed";
import { addPhoto } from "./scheduled-fixture";

/**
 * Versão do pacote de campo (spec fila-offline, tarefa 06, parte 2), pelo Worker real: o pacote registra o que entregou, e a Visita iniciada
 * com aquele pacote é julgada por ele (fora da rota, Checklist, Produtos), mesmo que a Rota, o Checklist e os vínculos tenham mudado depois.
 */
let h: AppHarness;
let admin: TestUser;
let promoter: TestUser;
let today: string;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const position = { latitude: -23.56, longitude: -46.64, accuracy: 20 };
const rows = (sql: string, ...params: string[]) => h.company.sqlite.prepare(sql).all(...params) as Array<Record<string, any>>;
const pack = (user = promoter) => h.request("/api/field/package", { token: user.token });
const startVisit = (pdvId: string, packageId?: string, justification?: string) => h.request("/api/visits", {
  method: "POST", token: promoter.token,
  body: { pdvId, ...(packageId ? { packageId } : {}), ...(justification ? { justification } : {}) },
});
const editRoute = (routeId: string, pdvIds: string[]) => h.request(`/api/routes/${routeId}/stops`, { method: "PUT", token: admin.token, body: { pdvIds } });
const publishChecklist = async (label: string) => {
  expect((await h.request("/api/checklist/draft", { method: "PUT", token: admin.token, body: { items: [{ label, required: true, active: true, maxPhotos: 1 }] } })).status).toBe(200);
  const published = await h.request("/api/checklist/draft/publish", { method: "PATCH", token: admin.token, body: {} });
  expect(published.status).toBe(200);
  return published.json.versionId as string;
};

function addRoute(routeId: string, date: string, pdvs: string[]) {
  h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(routeId, "c1", promoter.id, date, admin.id);
  pdvs.forEach((pdvId, index) => h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,?)").run(`${routeId}-rs-${pdvId}`, routeId, pdvId, index + 1));
  snapshotRevision(h.company.sqlite, routeId);
}

beforeEach(async () => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  admin = h.addUser({ role: "admin" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Pacote" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES
    ('p1','c1','Loja Um','1','r1'),('p2','c1','Loja Dois','2','r1'),('p3','c1','Loja Três','3','r1')`);
  const opened = await h.request("/api/journeys", { method: "POST", token: promoter.token, body: position });
  expect(opened.status).toBe(201);
  today = rows("SELECT local_date FROM journeys WHERE id=?", opened.json.journey.id)[0].local_date as string;
});

describe("o pacote registra o que entregou", () => {
  it("devolve um id por download e guarda a revisão de cada Rota de hoje em diante", async () => {
    addRoute("rt1", today, ["p1", "p2"]);
    const first = await pack();
    const second = await pack();
    expect(first.json.packageId).toMatch(UUID);
    expect(second.json.packageId).toMatch(UUID);
    expect(second.json.packageId).not.toBe(first.json.packageId);
    const saved = rows("SELECT routes_json,day_off_dates_json,checklist_version_id,local_date FROM field_packages WHERE id=?", first.json.packageId)[0];
    expect(saved.local_date).toBe(today);
    expect(JSON.parse(saved.routes_json)).toMatchObject([{ routeId: "rt1", routeDate: today }]);
    expect(JSON.parse(saved.day_off_dates_json)).toEqual([]);
    expect(first.json.dayOffDates).toEqual([]);
  });

  it("traz o dia sem Rota de hoje, para a Jornada abrir sem rede", async () => {
    const mark = await h.request("/api/day-offs", { method: "POST", token: admin.token, body: { confirm: true, scope: "promoter", promoterId: promoter.id, startDate: today } });
    expect(mark.status).toBe(201);
    const response = await pack();
    expect(response.json.dayOffDates).toEqual([today]);
    expect(JSON.parse(rows("SELECT day_off_dates_json FROM field_packages WHERE id=?", response.json.packageId)[0].day_off_dates_json)).toEqual([today]);
  });

  it("guarda a versão do Checklist vigente na hora do download", async () => {
    const version = await publishChecklist("Foto da fachada");
    const response = await pack();
    expect(rows("SELECT checklist_version_id FROM field_packages WHERE id=?", response.json.packageId)[0].checklist_version_id).toBe(version);
  });

  it("apaga os pacotes velhos sem Visita e mantém os que uma Visita guardou", async () => {
    addRoute("rt1", today, ["p1"]);
    const used = (await pack()).json.packageId as string;
    expect((await startVisit("p1", used)).status).toBe(201);
    const unused = (await pack()).json.packageId as string;
    h.company.sqlite.exec("UPDATE field_packages SET generated_at=datetime('now','-20 days')");
    const latest = (await pack()).json.packageId as string;
    const kept = rows("SELECT id FROM field_packages").map((row) => row.id);
    expect(kept).toContain(used);
    expect(kept).toContain(latest);
    expect(kept).not.toContain(unused);
  });

  it("a limpeza de um Promotor não apaga o pacote velho de outro", async () => {
    const other = h.addUser({ role: "promotor", regionId: "r1", username: "Outro Promotor" });
    const theirs = (await pack(other)).json.packageId as string;
    h.company.sqlite.exec("UPDATE field_packages SET generated_at=datetime('now','-20 days')");
    await pack();
    expect(rows("SELECT id FROM field_packages WHERE id=?", theirs)).toHaveLength(1);
  });
});

describe("a Visita é julgada pelo pacote que o aparelho tinha", () => {
  it("PDV que saiu da Rota depois do download continua na rota, e a Visita guarda o pacote e a revisão dele", async () => {
    addRoute("rt1", today, ["p1", "p2"]);
    const old = (await pack()).json.packageId as string;
    expect((await editRoute("rt1", ["p2"])).status).toBe(200);
    await pack(); // download mais novo, com p1 já fora da Rota

    // Sem informar o pacote, vale o mais recente entregue: p1 está fora da rota e pede justificativa.
    expect((await startVisit("p1")).status).toBe(422);

    const started = await startVisit("p1", old);
    expect(started.status).toBe(201);
    const oldRevision = rows("SELECT id FROM route_revisions WHERE route_id='rt1' AND revision_number=1")[0].id;
    expect(rows("SELECT package_id,route_revision_id FROM visits WHERE id=?", started.json.id)[0]).toEqual({ package_id: old, route_revision_id: oldRevision });
    expect(rows("SELECT reason FROM visit_review_flags WHERE visit_id=?", started.json.id)).toEqual([]);
  });

  it("pacote sem a Rota de hoje: o PDV é fora da rota, mesmo que a Rota tenha sido criada depois", async () => {
    const empty = (await pack()).json.packageId as string;
    addRoute("rt1", today, ["p1"]);
    expect((await startVisit("p1", empty)).status).toBe(422);
    const justified = await startVisit("p1", empty, "Visita fora da rota por pedido do gerente da loja");
    expect(justified.status).toBe(201);
    expect(rows("SELECT reason FROM visit_review_flags WHERE visit_id=?", justified.json.id)).toMatchObject([{ reason: "route_deviation" }]);
  });

  it("id de pacote desconhecido ou de outro Promotor é ignorado e vale a regra sem pacote", async () => {
    addRoute("rt1", today, ["p1"]);
    await pack();
    const other = h.addUser({ role: "promotor", regionId: "r1", username: "Outro Promotor" });
    const foreign = (await pack(other)).json.packageId as string;
    for (const unknown of [crypto.randomUUID(), foreign]) {
      const started = await startVisit("p1", unknown);
      expect(started.status).toBe(201);
      expect(rows("SELECT package_id FROM visits WHERE id=?", started.json.id)[0].package_id).toBeNull();
      h.company.sqlite.prepare("UPDATE visits SET status='INCOMPLETE',incomplete_reason='teste' WHERE id=?").run(started.json.id);
    }
  });

  it("pacote de dias atrás não cobre hoje: não vira tudo fora da rota e vale a regra sem pacote", async () => {
    addRoute("rt1", today, ["p1"]);
    const stale = (await pack()).json.packageId as string;
    h.company.sqlite.prepare("UPDATE field_packages SET local_date=date(local_date,'-10 days') WHERE id=?").run(stale);
    const started = await startVisit("p1", stale);
    expect(started.status).toBe(201);
    expect(rows("SELECT package_id FROM visits WHERE id=?", started.json.id)[0].package_id).toBe(stale);
    expect(rows("SELECT reason FROM visit_review_flags WHERE visit_id=?", started.json.id)).toEqual([]);
  });

  it("reenviar o início com o mesmo UUID e o pacote devolve a Visita original e uma só lista de Produtos", async () => {
    h.company.sqlite.exec("INSERT INTO products(id,company_id,name,brand,sku) VALUES ('pr1','c1','Leite','Marca','S1'); INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('pr1','p1');");
    addRoute("rt1", today, ["p1"]);
    const packageId = (await pack()).json.packageId as string;
    const clientId = crypto.randomUUID();
    const send = () => h.request("/api/visits", { method: "POST", token: promoter.token, body: { pdvId: "p1", clientId, packageId } });
    expect((await send()).status).toBe(201);
    const again = await send();
    expect(again.status).toBe(200);
    expect(again.json).toMatchObject({ id: clientId, duplicate: true });
    expect(rows("SELECT product_id FROM visit_products WHERE visit_id=?", clientId)).toEqual([{ product_id: "pr1" }]);
  });

  it("pacote baixado antes de qualquer Checklist não dá Checklist à Visita, mesmo que um seja publicado depois", async () => {
    const early = (await pack()).json.packageId as string;
    await publishChecklist("Foto da fachada");
    const started = await startVisit("p1", early, "Visita fora da sequência para teste");
    expect(started.status).toBe(201);
    expect(started.json.checklistVersionId).toBeNull();
  });

  it("id do pacote que não é UUID é recusado", async () => {
    const response = await startVisit("p1", "nao-e-uuid");
    expect(response.status).toBe(400);
    expect(rows("SELECT id FROM visits")).toEqual([]);
  });

  it("a Visita usa o Checklist do pacote, mesmo que outro tenha sido publicado depois", async () => {
    const v1 = await publishChecklist("Foto da fachada");
    const old = (await pack()).json.packageId as string;
    const v2 = await publishChecklist("Foto da gôndola");
    expect(v2).not.toBe(v1);
    const withPackage = await startVisit("p1", old, "Visita fora da sequência para teste");
    expect(withPackage.json.checklistVersionId).toBe(v1);
    h.company.sqlite.prepare("UPDATE visits SET status='INCOMPLETE',incomplete_reason='teste' WHERE id=?").run(withPackage.json.id);
    const without = await startVisit("p2", undefined, "Visita fora da sequência para teste");
    expect(without.json.checklistVersionId).toBe(v2);
  });
});

describe("Produtos fixados na Visita", () => {
  beforeEach(() => {
    h.company.sqlite.exec(`INSERT INTO products(id,company_id,name,brand,sku) VALUES ('pr1','c1','Leite','Marca','S1'),('pr2','c1','Queijo','Marca','S2');
      INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('pr1','p1');`);
  });
  const record = (visitId: string, productId: string) => h.request(`/api/visits/${visitId}/form-records`, {
    method: "POST", token: promoter.token, body: { kind: "stockout", productId, observation: "Sem estoque na prateleira" },
  });

  it("grava os Produtos vinculados ao PDV quando a Visita começa", async () => {
    const started = await startVisit("p1", undefined, "Visita fora da sequência para teste");
    expect(rows("SELECT product_id FROM visit_products WHERE visit_id=?", started.json.id)).toEqual([{ product_id: "pr1" }]);
    expect(rows("SELECT products_snapshot_at FROM visits WHERE id=?", started.json.id)[0].products_snapshot_at).not.toBeNull();
  });

  it("Produto vinculado depois do início não entra na Visita; o desvinculado segue recusado, pois o banco exige o vínculo", async () => {
    const started = await startVisit("p1", undefined, "Visita fora da sequência para teste");
    h.company.sqlite.exec("INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('pr2','p1');");
    const late = await record(started.json.id, "pr2");
    expect(late.status).toBe(422);
    expect(late.json.code).toBe("product_not_linked");
    expect((await record(started.json.id, "pr1")).status).toBe(201);
  });

  it("Produto inativo não entra na lista fixada", async () => {
    h.company.sqlite.exec("UPDATE products SET active=0 WHERE id='pr1'");
    const started = await startVisit("p1", undefined, "Visita fora da sequência para teste");
    expect(rows("SELECT product_id FROM visit_products WHERE visit_id=?", started.json.id)).toEqual([]);
  });

  describe("nota", () => {
    const scoreDetail = async (visitId: string) => {
      const validity = await h.request(`/api/visits/${visitId}/form-records`, {
        method: "POST", token: promoter.token, body: { kind: "validity", productId: "pr1", expirationDate: "2027-06-01", quantity: 2 },
      });
      expect(validity.status, validity.text).toBe(201);
      // A fachada abre e fecha a Visita: sem ela o encerramento é recusado.
      addPhoto(h.company.sqlite, { id: crypto.randomUUID(), visitId, capturedAt: "2026-12-10 12:00:00" });
      const finished = await h.request(`/api/visits/${visitId}/finish`, { method: "PATCH", token: promoter.token, body: { boxesGenerated: 1, noProductsFound: false, allAvailable: true } });
      expect(finished.status, finished.text).toBe(200);
      const result = await h.request(`/api/visits/${visitId}/score`, { token: admin.token });
      expect(result.status, result.text).toBe(200);
      return result.json.pillars.find((pillar: { key: string }) => pillar.key === "availability").detail as string;
    };

    it("conta só os Produtos fixados no início: vínculo feito depois não entra na nota", async () => {
      const started = await startVisit("p1", undefined, "Visita fora da sequência para teste");
      h.company.sqlite.exec("INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('pr2','p1');");
      expect(await scoreDetail(started.json.id)).toBe("0 de 1 Produto sem gôndola");
    });

    it("Visita anterior à lista fixada conta os vínculos atuais do PDV", async () => {
      const started = await startVisit("p1", undefined, "Visita fora da sequência para teste");
      h.company.sqlite.prepare("UPDATE visits SET products_snapshot_at=NULL WHERE id=?").run(started.json.id);
      h.company.sqlite.exec("INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('pr2','p1');");
      expect(await scoreDetail(started.json.id)).toBe("0 de 2 Produtos sem gôndola");
    });
  });

  it("Visita anterior à lista fixada segue lendo os vínculos atuais do PDV", async () => {
    const started = await startVisit("p1", undefined, "Visita fora da sequência para teste");
    h.company.sqlite.prepare("UPDATE visits SET products_snapshot_at=NULL WHERE id=?").run(started.json.id);
    h.company.sqlite.exec("DELETE FROM product_pdvs WHERE product_id='pr1'; INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('pr2','p1');");
    expect((await record(started.json.id, "pr2")).status).toBe(201);
    expect((await record(started.json.id, "pr1")).status).toBe(422);
  });
});
