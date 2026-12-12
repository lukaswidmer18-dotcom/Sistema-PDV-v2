import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let diretoria: TestUser;
let promoterUser: TestUser;

function addPdv(id: string, region: string, pdvClass: string, createdAt = "2025-01-01 12:00:00", active = 1) {
  h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id,pdv_class,created_at,active) VALUES (?,?,?,?,?,?,?,?)").run(id, "c1", `Loja ${id}`, `cl-${id}`, region, pdvClass, createdAt, active);
}
const PROMOTER_OF_REGION: Record<string, string> = { r1: "ana", r2: "bia", r3: "kia" };
/** Visita sempre por um Promotor da Região do PDV (regra do banco). */
function addVisit(id: string, pdv: string, day: string, status = "COMPLETED", annulled = false, promoterOverride?: string) {
  const region = (h.company.sqlite.prepare("SELECT region_id FROM pdvs WHERE id=?").get(pdv) as { region_id: string }).region_id;
  const promoter = promoterOverride ?? PROMOTER_OF_REGION[region];
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,local_date,time_zone,annulled_at)
    VALUES (?,?,?,?,?,?,?,'America/Sao_Paulo',?)`).run(id, "c1", promoter, pdv, status, `${day} 14:00:00`, day, annulled ? "2026-12-11 10:00:00" : null);
}
function addRoute(id: string, promoter: string, date: string, pdv: string, removed = false) {
  h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(id, "c1", promoter, date, "adm");
  h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,1)").run(`${id}-s`, id, pdv);
  if (removed) h.company.sqlite.prepare("UPDATE route_stops SET removed_at='2026-12-01 00:00:00',removed_by='adm',removal_reason='teste',removed_order_index=1 WHERE id=?").run(`${id}-s`);
}

beforeEach(() => {
  // 15:00Z de 12/12: 12:00 em São Paulo, 11:00 em Manaus e 04:00 de 13/12 em Auckland.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T15:00:00Z"));
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Manaus", "America/Manaus");
  h.addRegion("r3", "Auckland", "Pacific/Auckland");
  h.addUser({ id: "ana", username: "Ana Promotora", role: "promotor", regionId: "r1" });
  h.addUser({ id: "bia", username: "Bia Promotora", role: "promotor", regionId: "r2" });
  h.addUser({ id: "kia", username: "Kia Promotora", role: "promotor", regionId: "r3" });
  admin = h.addUser({ id: "adm", role: "admin" });
  supervisor = h.addUser({ id: "sup", role: "supervisor", regionId: "r1", username: "Sup Um" });
  diretoria = h.addUser({ id: "dir", role: "diretoria", username: "Diretoria Um" });
  promoterUser = h.addUser({ id: "pro", role: "promotor", regionId: "r1", username: "Pro Dois" });
});
afterEach(() => vi.useRealTimers());

describe("Classe do PDV no cadastro e na edição", () => {
  it("PDV novo sem Classe vale C; com Classe grava a escolhida", async () => {
    const plain = await h.request("/api/pdvs", { method: "POST", token: admin.token, body: { name: "Loja X", clifor: "X1", regionId: "r1" } });
    expect(plain.status).toBe(201);
    const withClass = await h.request("/api/pdvs", { method: "POST", token: admin.token, body: { name: "Loja Y", clifor: "Y1", regionId: "r1", pdvClass: "a" } });
    expect(withClass.status).toBe(201);
    const list = await h.request("/api/pdvs", { token: admin.token });
    const byClifor = Object.fromEntries(list.json.pdvs.map((pdv: { clifor: string; pdv_class: string }) => [pdv.clifor, pdv.pdv_class]));
    expect(byClifor).toMatchObject({ X1: "C", Y1: "A" });
  });
  it("recusa Classe inválida no cadastro e na edição, sem gravar nada", async () => {
    const created = await h.request("/api/pdvs", { method: "POST", token: admin.token, body: { name: "Loja Z", clifor: "Z1", regionId: "r1", pdvClass: "D" } });
    expect(created.status).toBe(422);
    addPdv("p1", "r1", "B");
    const patched = await h.request("/api/pdvs/p1", { method: "PATCH", token: admin.token, body: { pdvClass: "Z" } });
    expect(patched.status).toBe(422);
    expect(h.company.sqlite.prepare("SELECT pdv_class FROM pdvs WHERE id='p1'").get()).toEqual({ pdv_class: "B" });
  });
  it("só o Admin muda a Classe; editar outro campo não mexe nela", async () => {
    addPdv("p1", "r1", "B");
    expect((await h.request("/api/pdvs/p1", { method: "PATCH", token: supervisor.token, body: { pdvClass: "A" } })).status).toBe(403);
    expect((await h.request("/api/pdvs/p1", { method: "PATCH", token: promoterUser.token, body: { pdvClass: "A" } })).status).toBe(403);
    expect((await h.request("/api/pdvs/p1", { method: "PATCH", token: admin.token, body: { name: "Outro nome" } })).status).toBe(200);
    expect(h.company.sqlite.prepare("SELECT pdv_class FROM pdvs WHERE id='p1'").get()).toEqual({ pdv_class: "B" });
    expect((await h.request("/api/pdvs/p1", { method: "PATCH", token: admin.token, body: { pdvClass: "A" } })).status).toBe(200);
    expect(h.company.sqlite.prepare("SELECT pdv_class FROM pdvs WHERE id='p1'").get()).toEqual({ pdv_class: "A" });
  });
  it("reativar o PDV registra a data da reativação; desativar e editar outro campo não", async () => {
    addPdv("p1", "r1", "A");
    await h.request("/api/pdvs/p1", { method: "PATCH", token: admin.token, body: { active: true } });
    expect(h.company.sqlite.prepare("SELECT activated_at FROM pdvs WHERE id='p1'").get()).toEqual({ activated_at: null });
    await h.request("/api/pdvs/p1", { method: "DELETE", token: admin.token });
    expect(h.company.sqlite.prepare("SELECT activated_at FROM pdvs WHERE id='p1'").get()).toEqual({ activated_at: null });
    await h.request("/api/pdvs/p1", { method: "PATCH", token: admin.token, body: { active: true } });
    expect((h.company.sqlite.prepare("SELECT activated_at FROM pdvs WHERE id='p1'").get() as { activated_at: string | null }).activated_at).toMatch(/^\d{4}-\d{2}-\d{2} /);
  });
});

describe("tabela de Frequência", () => {
  it("sem ajuste, vale o padrão 7/14/30; o Admin ajusta e a leitura reflete", async () => {
    const before = await h.request("/api/frequency/settings", { token: admin.token });
    expect(before.json).toMatchObject({ settings: { A: 7, B: 14, C: 30 }, custom: false, canEdit: true });
    const saved = await h.request("/api/frequency/settings", { method: "PUT", token: admin.token, body: { A: 5, B: 10, C: 45 } });
    expect(saved.status).toBe(200);
    expect((await h.request("/api/frequency/settings", { token: admin.token })).json).toMatchObject({ settings: { A: 5, B: 10, C: 45 }, custom: true });
    await h.request("/api/frequency/settings", { method: "PUT", token: admin.token, body: { A: 6, B: 12, C: 40 } });
    expect(h.company.sqlite.prepare("SELECT COUNT(*) AS n FROM frequency_settings").get()).toEqual({ n: 1 });
  });
  it("Supervisor lê mas não edita; Promotor e Diretoria não acessam; sem sessão é 401", async () => {
    const read = await h.request("/api/frequency/settings", { token: supervisor.token });
    expect(read.status).toBe(200);
    expect(read.json.canEdit).toBe(false);
    expect((await h.request("/api/frequency/settings", { method: "PUT", token: supervisor.token, body: { A: 5, B: 10, C: 45 } })).status).toBe(403);
    expect((await h.request("/api/frequency/settings", { token: promoterUser.token })).status).toBe(403);
    expect((await h.request("/api/frequency/settings", { token: diretoria.token })).status).toBe(403);
    expect((await h.request("/api/frequency/settings")).status).toBe(401);
  });
  it("recusa valores inválidos e corpo que não é objeto", async () => {
    for (const body of [{ A: 0, B: 14, C: 30 }, { A: 7, B: 14, C: 400 }, { A: 7.5, B: 14, C: 30 }, { A: "7", B: 14, C: 30 }, { A: 7, B: 14 }, []]) {
      expect((await h.request("/api/frequency/settings", { method: "PUT", token: admin.token, body })).status).toBe(400);
    }
    expect((await h.request("/api/frequency/settings", { method: "PUT", token: admin.token, rawBody: "{nao-json" })).status).toBe(400);
    expect((await h.request("/api/frequency/settings", { token: admin.token })).json.custom).toBe(false);
  });
});

describe("GET /api/frequency/overdue", () => {
  beforeEach(() => {
    addPdv("pA", "r1", "A");                       // última completa 01/12: 11 dias, limite 7, atraso 4
    addVisit("v1", "pA", "2026-12-01");
    addPdv("pB", "r1", "B");                       // 10/12: em dia
    addVisit("v2", "pB", "2026-12-10");
    addPdv("pC", "r2", "C", "2026-10-01 12:00:00"); // nunca visitado desde 01/10: 72 dias, limite 30, atraso 42
    addPdv("pAnn", "r1", "A");                     // completa válida 20/11; incompleta e anulada recentes não contam: atraso 15
    addVisit("v3", "pAnn", "2026-11-20");
    addVisit("v4", "pAnn", "2026-12-11", "INCOMPLETE");
    addVisit("v5", "pAnn", "2026-12-11", "COMPLETED", true);
    addPdv("pOff", "r1", "A", "2025-01-01 12:00:00", 0); // inativo: fora do relatório
  });

  it("Admin recebe só os em atraso, do mais atrasado ao menos atrasado, com os números do ticket", async () => {
    const result = await h.request("/api/frequency/overdue", { token: admin.token });
    expect(result.status).toBe(200);
    expect(result.json.items.map((item: { id: string }) => item.id)).toEqual(["pC", "pAnn", "pA"]);
    expect(result.json.items[0]).toMatchObject({ pdvClass: "C", neverVisited: true, daysSince: 72, limit: 30, overdueDays: 42, lastCompletedDate: null, regionName: "Manaus" });
    expect(result.json.items[1]).toMatchObject({ lastCompletedDate: "2026-11-20", overdueDays: 15 });
    expect(result.json.items[2]).toMatchObject({ lastCompletedDate: "2026-12-01", daysSince: 11, overdueDays: 4, status: "overdue" });
    expect(result.json).toMatchObject({ total: 3, activeTotal: 4, overdueTotal: 3, page: 1 });
    expect(result.json.counts).toMatchObject({ A: { active: 2, overdue: 2 }, B: { active: 1, overdue: 0 }, C: { active: 1, overdue: 1 } });
  });
  it("situation=all traz também os em dia", async () => {
    const result = await h.request("/api/frequency/overdue", { token: admin.token, query: { situation: "all" } });
    expect(result.json.items.map((item: { id: string }) => item.id)).toEqual(["pC", "pAnn", "pA", "pB"]);
    expect(result.json.items[3].status).toBe("ok");
  });
  it("usa a tabela de Frequência da Empresa", async () => {
    await h.request("/api/frequency/settings", { method: "PUT", token: admin.token, body: { A: 30, B: 14, C: 100 } });
    const result = await h.request("/api/frequency/overdue", { token: admin.token });
    expect(result.json.items.map((item: { id: string }) => item.id)).toEqual([]);
  });
  it("filtra por Região, Classe e Promotor e recusa filtro inválido", async () => {
    const byRegion = await h.request("/api/frequency/overdue", { token: admin.token, query: { regionId: "r2" } });
    expect(byRegion.json.items.map((item: { id: string }) => item.id)).toEqual(["pC"]);
    const byClass = await h.request("/api/frequency/overdue", { token: admin.token, query: { pdvClass: "a" } });
    expect(byClass.json.items.map((item: { id: string }) => item.id)).toEqual(["pAnn", "pA"]);
    expect((await h.request("/api/frequency/overdue", { token: admin.token, query: { pdvClass: "Q" } })).status).toBe(400);
    expect((await h.request("/api/frequency/overdue", { token: admin.token, query: { situation: "x" } })).status).toBe(400);
    expect((await h.request("/api/frequency/overdue", { token: admin.token, query: { page: "0" } })).status).toBe(400);
    expect((await h.request("/api/frequency/overdue", { token: admin.token, query: { promoterId: "inexistente" } })).status).toBe(404);
    expect((await h.request("/api/frequency/overdue", { token: admin.token, query: { promoterId: "adm" } })).status).toBe(404);
  });
  it("filtro de Promotor: quem fez a última Visita completa ou tem o PDV em Rota dele de hoje em diante", async () => {
    addPdv("pC2", "r2", "C", "2026-10-01 12:00:00");
    addVisit("v6", "pC2", "2026-11-01");           // Visita completa da Bia
    addRoute("rb", "bia", "2026-12-14", "pC");     // Rota futura da Bia
    addPdv("pC3", "r2", "C", "2026-10-01 12:00:00");
    addRoute("rbOld", "bia", "2026-12-01", "pC3"); // Rota passada não conta
    const bia = await h.request("/api/frequency/overdue", { token: admin.token, query: { promoterId: "bia", situation: "all" } });
    expect(bia.json.items.map((item: { id: string }) => item.id).sort()).toEqual(["pC", "pC2"]);
    const ana = await h.request("/api/frequency/overdue", { token: admin.token, query: { promoterId: "ana", situation: "all" } });
    expect(ana.json.items.map((item: { id: string }) => item.id).sort()).toEqual(["pA", "pAnn", "pB"].sort());
  });
  it("a data de hoje segue o fuso da Região do PDV", async () => {
    addPdv("pAkl", "r3", "A");
    addVisit("v7", "pAkl", "2026-12-05");        // Auckland já está em 13/12: 8 dias, atrasado em 1
    addPdv("pSp", "r1", "A");
    addVisit("v8", "pSp", "2026-12-05");         // São Paulo ainda está em 12/12: 7 dias, vence hoje, sem atraso
    const result = await h.request("/api/frequency/overdue", { token: admin.token, query: { situation: "all" } });
    const byId = Object.fromEntries(result.json.items.map((item: { id: string }) => [item.id, item]));
    expect(byId.pAkl).toMatchObject({ daysSince: 8, status: "overdue", overdueDays: 1 });
    expect(byId.pSp).toMatchObject({ daysSince: 7, status: "due", overdueDays: 0 });
  });
  it("reativar o PDV reinicia a contagem de atraso", async () => {
    await h.request("/api/pdvs/pA", { method: "DELETE", token: admin.token });
    expect((await h.request("/api/frequency/overdue", { token: admin.token })).json.items.map((item: { id: string }) => item.id)).not.toContain("pA");
    await h.request("/api/pdvs/pA", { method: "PATCH", token: admin.token, body: { active: true } });
    const all = await h.request("/api/frequency/overdue", { token: admin.token, query: { situation: "all" } });
    expect(all.json.items.find((item: { id: string }) => item.id === "pA")).toMatchObject({ status: "ok", daysSince: 0 });
  });
  it("Supervisor vê só a Região dele e não consegue olhar outra", async () => {
    const own = await h.request("/api/frequency/overdue", { token: supervisor.token });
    expect(own.status).toBe(200);
    expect(own.json.items.map((item: { id: string }) => item.id)).toEqual(["pAnn", "pA"]);
    expect(own.json.activeTotal).toBe(3);
    expect((await h.request("/api/frequency/overdue", { token: supervisor.token, query: { regionId: "r2" } })).status).toBe(403);
    expect((await h.request("/api/frequency/overdue", { token: supervisor.token, query: { regionId: "r1" } })).status).toBe(200);
    // Promotor de outra Região não pode ser usado como filtro (nem revela se existe): 404, igual a um Promotor inexistente
    expect((await h.request("/api/frequency/overdue", { token: supervisor.token, query: { promoterId: "bia" } })).status).toBe(404);
    expect((await h.request("/api/frequency/overdue", { token: supervisor.token, query: { promoterId: "ana" } })).status).toBe(200);
    const noRegion = h.addUser({ role: "supervisor", username: "Sup Sem Região" });
    expect((await h.request("/api/frequency/overdue", { token: noRegion.token })).status).toBe(403);
  });
  it("Promotor, Diretoria e anônimo não acessam o relatório", async () => {
    expect((await h.request("/api/frequency/overdue", { token: promoterUser.token })).status).toBe(403);
    expect((await h.request("/api/frequency/overdue", { token: diretoria.token })).status).toBe(403);
    expect((await h.request("/api/frequency/overdue")).status).toBe(401);
  });
  it("estado vazio: Empresa sem PDV ativo devolve lista vazia", async () => {
    h.company.sqlite.exec("UPDATE pdvs SET active=0");
    const result = await h.request("/api/frequency/overdue", { token: admin.token });
    expect(result.json).toMatchObject({ items: [], total: 0, activeTotal: 0, overdueTotal: 0 });
  });
  it("pagina de 50 em 50", async () => {
    for (let index = 0; index < 55; index += 1) addPdv(`bulk${index}`, "r1", "C", "2025-01-01 12:00:00");
    const first = await h.request("/api/frequency/overdue", { token: admin.token });
    expect(first.json.items).toHaveLength(50);
    expect(first.json.total).toBe(58);
    const second = await h.request("/api/frequency/overdue", { token: admin.token, query: { page: "2" } });
    expect(second.json.items).toHaveLength(8);
  });
});

describe("GET /api/frequency/summary", () => {
  beforeEach(() => {
    addPdv("pA", "r1", "A"); addVisit("v1", "pA", "2026-12-01");
    addPdv("pC", "r2", "C", "2026-10-01 12:00:00");
  });
  it("Diretoria recebe só contagens por Classe, sem nome de PDV, Região ou Promotor", async () => {
    const result = await h.request("/api/frequency/summary", { token: diretoria.token });
    expect(result.status).toBe(200);
    expect(result.json).toMatchObject({ active: 2, overdue: 2, overduePercent: 100, counts: { A: { active: 1, overdue: 1 }, B: { active: 0, overdue: 0 }, C: { active: 1, overdue: 1 } } });
    expect(result.text).not.toMatch(/Loja|cl-|Campinas|Manaus|Promotora/);
  });
  it("Supervisor soma só a Região dele; Promotor não acessa; sem PDV não divide por zero", async () => {
    expect((await h.request("/api/frequency/summary", { token: supervisor.token })).json).toMatchObject({ active: 1, overdue: 1 });
    expect((await h.request("/api/frequency/summary", { token: promoterUser.token })).status).toBe(403);
    h.company.sqlite.exec("UPDATE pdvs SET active=0");
    expect((await h.request("/api/frequency/summary", { token: admin.token })).json).toMatchObject({ active: 0, overdue: 0, overduePercent: null });
  });
});

describe("GET /api/frequency/suggestions", () => {
  beforeEach(() => {
    addPdv("pA", "r1", "A"); addVisit("v1", "pA", "2026-12-01");       // vencida desde 08/12
    addPdv("pB", "r1", "B"); addVisit("v2", "pB", "2026-12-10");       // vence em 24/12
    addPdv("pD", "r1", "A"); addVisit("v3", "pD", "2026-12-09");       // vence em 16/12
    addPdv("pN", "r1", "C", "2026-10-01 12:00:00");                    // nunca visitado, muito atrasado
    addPdv("pX", "r2", "A");                                           // outra Região
    addPdv("pOff", "r1", "A", "2025-01-01 12:00:00", 0);               // inativo
  });
  const ask = (query: Record<string, string>, token = admin.token) => h.request("/api/frequency/suggestions", { token, query });
  const ids = (list: Array<{ id: string }>) => list.map((item) => item.id);

  it("sugere os PDVs da Região do Promotor cujo vencimento chega até a data da Rota, do mais atrasado ao menos", async () => {
    const result = await ask({ promoterId: "ana", date: "2026-12-15" });
    expect(result.status).toBe(200);
    expect(ids(result.json.suggestions)).toEqual(["pN", "pA"]);
    expect(result.json.suggestions[1]).toMatchObject({ daysSince: 14, overdueDays: 7, dueDate: "2026-12-08" });
    const later = await ask({ promoterId: "ana", date: "2026-12-16" });
    expect(ids(later.json.suggestions)).toEqual(["pN", "pA", "pD"]);
    expect(later.json.suggestions[2]).toMatchObject({ status: "due", overdueDays: 0 });
  });
  it("PDV já em Rota de hoje em diante de qualquer Promotor sai da lista e mostra a data; Rota passada ou parada retirada não conta", async () => {
    addRoute("r-a", "pro", "2026-12-14", "pA");
    addRoute("r-n-old", "ana", "2026-12-10", "pN");
    addRoute("r-d", "ana", "2026-12-20", "pD", true); // parada retirada
    const result = await ask({ promoterId: "ana", date: "2026-12-16" });
    expect(ids(result.json.suggestions)).toEqual(["pN", "pD"]);
    expect(result.json.alreadyScheduled).toHaveLength(1);
    expect(result.json.alreadyScheduled[0]).toMatchObject({ id: "pA", scheduledFor: "2026-12-14" });
  });
  it("é só sugestão: nada é gravado em Rotas", async () => {
    await ask({ promoterId: "ana", date: "2026-12-15" });
    expect(h.company.sqlite.prepare("SELECT COUNT(*) AS n FROM routes").get()).toEqual({ n: 0 });
    expect(h.company.sqlite.prepare("SELECT COUNT(*) AS n FROM route_stops").get()).toEqual({ n: 0 });
  });
  it("Promotor de outra Região recebe os PDVs da Região dele", async () => {
    const result = await ask({ promoterId: "bia", date: "2026-12-15" });
    expect(ids(result.json.suggestions)).toEqual(["pX"]);
  });
  it("só o Admin; entradas inválidas; Promotor sem Região", async () => {
    expect((await ask({ promoterId: "ana", date: "2026-12-15" }, supervisor.token)).status).toBe(403);
    expect((await ask({ promoterId: "ana", date: "2026-12-15" }, promoterUser.token)).status).toBe(403);
    expect((await ask({ promoterId: "ana", date: "2026-12-15" }, diretoria.token)).status).toBe(403);
    expect((await h.request("/api/frequency/suggestions", { query: { promoterId: "ana", date: "2026-12-15" } })).status).toBe(401);
    expect((await ask({ date: "2026-12-15" })).status).toBe(400);
    expect((await ask({ promoterId: "ana", date: "2026-02-31" })).status).toBe(400);
    expect((await ask({ promoterId: "ana", date: "15/12/2026" })).status).toBe(400);
    expect((await ask({ promoterId: "nao-existe", date: "2026-12-15" })).status).toBe(404);
    expect((await ask({ promoterId: "sup", date: "2026-12-15" })).status).toBe(404);
    const loose = h.addUser({ id: "solto", role: "promotor", username: "Sem Região" });
    expect((await ask({ promoterId: loose.id, date: "2026-12-15" })).json).toMatchObject({ suggestions: [], alreadyScheduled: [] });
  });
});
