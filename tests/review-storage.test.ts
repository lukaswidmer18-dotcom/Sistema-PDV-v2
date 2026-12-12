import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let otherSupervisor: TestUser;
let promoter: TestUser;

function addVisit(id: string, options: { promoterId?: string; status?: string; journey?: boolean; pdvId?: string } = {}) {
  const sql = h.company.sqlite;
  sql.prepare("INSERT OR IGNORE INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('pdv','c1','Loja Centro','100','r1'),('pdv-m','c1','Loja Manaus','200','r2')").run();
  sql.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,no_products_found,local_date,time_zone,journey_id)
    VALUES (?,?,?,?,?,?,0,'2026-12-11','America/Sao_Paulo',?)`).run(id, "c1", options.promoterId ?? promoter.id, options.pdvId ?? "pdv", options.status ?? "IN_PROGRESS", "2026-12-11 12:00:00", options.journey ? "j1" : null);
}
function addFlag(id: string, visitId: string, reason = "route_deviation", audience = "BOTH", createdAt = "2026-12-11 12:00:00") {
  h.company.sqlite.prepare("INSERT INTO visit_review_flags(id,company_id,visit_id,reason,audience,created_at) VALUES (?,?,?,?,?,?)").run(id, "c1", visitId, reason, audience, createdAt);
}
const flagRow = (id: string) => h.company.sqlite.prepare("SELECT active,resolved_at,resolved_by,resolution_note,resolved_support_session_id FROM visit_review_flags WHERE id=?").get(id) as Record<string, unknown>;
const resolve = (id: string, token: string | undefined, note = "Conferido com o Promotor, sem irregularidade") => h.request(`/api/review/${id}/resolve`, { method: "PATCH", token, body: { note } });
const list = (token: string, state = "pending", page = "1") => h.request("/api/review", { token, query: { state, page } });
const ids = (result: { json: { items: Array<{ id: string }> } }) => result.json.items.map((item) => item.id);

beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Manaus", "America/Manaus");
  admin = h.addUser({ id: "adm", username: "Admin Maria", role: "admin" });
  supervisor = h.addUser({ id: "sup1", username: "Sup Campinas", role: "supervisor", regionId: "r1" });
  otherSupervisor = h.addUser({ id: "sup2", username: "Sup Manaus", role: "supervisor", regionId: "r2" });
  promoter = h.addUser({ id: "pro1", username: "Promotor Um", role: "promotor", regionId: "r1" });
  addVisit("v1");
  addVisit("v2", { status: "INCOMPLETE" });
});

describe("PATCH /api/review/:id/resolve", () => {
  it("guarda autor, data e decisão sem mexer no estado da Visita", async () => {
    addFlag("f1", "v1");
    const result = await resolve("f1", admin.token);
    expect(result.status).toBe(200);
    expect(flagRow("f1")).toMatchObject({ active: 0, resolved_by: admin.id, resolution_note: "Conferido com o Promotor, sem irregularidade", resolved_support_session_id: null });
    expect(flagRow("f1").resolved_at).toEqual(expect.any(String));
    expect(h.company.sqlite.prepare("SELECT status FROM visits WHERE id='v1'").get()).toEqual({ status: "IN_PROGRESS" });
    expect(ids(await list(admin.token))).toEqual([]);
    const resolved = await list(admin.token, "resolved");
    expect(resolved.json.items[0]).toMatchObject({ id: "f1", reviewer_name: "Admin Maria", reviewer_role: "admin", resolution_note: "Conferido com o Promotor, sem irregularidade" });
  });

  it("valida a decisão, o corpo e quem pode decidir", async () => {
    addFlag("f1", "v1");
    expect((await resolve("f1", admin.token, "ok")).status).toBe(400);
    expect((await h.request("/api/review/f1/resolve", { method: "PATCH", token: admin.token, rawBody: "{" })).status).toBe(400);
    expect((await resolve("f1", undefined)).status).toBe(401);
    expect((await resolve("f1", promoter.token)).status).toBe(403);
    expect((await resolve("nao-existe", admin.token)).status).toBe(404);
    expect(flagRow("f1")).toMatchObject({ active: 1, resolved_by: null });
  });

  it("não resolve duas vezes nem muda a decisão já registrada", async () => {
    addFlag("f1", "v1");
    expect((await resolve("f1", admin.token, "Primeira decisão registrada")).status).toBe(200);
    const again = await resolve("f1", admin.token, "Segunda decisão que não vale");
    expect(again.status).toBe(404);
    expect(flagRow("f1").resolution_note).toBe("Primeira decisão registrada");
  });

  it("Supervisor decide só pendência da própria Região e da audiência dele", async () => {
    addFlag("both", "v1", "route_deviation", "BOTH");
    addFlag("adm", "v2", "incomplete_without_facade", "ADMIN");
    expect((await resolve("both", otherSupervisor.token)).status).toBe(403);
    expect((await resolve("adm", supervisor.token)).status).toBe(403);
    expect((await resolve("both", supervisor.token)).status).toBe(200);
    expect(flagRow("both")).toMatchObject({ active: 0, resolved_by: supervisor.id });
    expect(flagRow("adm")).toMatchObject({ active: 1 });
  });

  it("Pendência decidida pelo Supervisor sai da fila do Admin, mas fica visível nas Revisadas com quem decidiu", async () => {
    addFlag("both", "v1", "route_deviation", "BOTH");
    expect(ids(await list(admin.token))).toEqual(["both"]);
    await resolve("both", supervisor.token, "Rota trocada com autorização do Supervisor");
    expect(ids(await list(admin.token))).toEqual([]);
    const resolved = await list(admin.token, "resolved");
    expect(resolved.json.items).toHaveLength(1);
    expect(resolved.json.items[0]).toMatchObject({ id: "both", reviewer_name: "Sup Campinas", reviewer_role: "supervisor" });
  });

  it("Sessão de suporte registra a sessão e aparece como Suporte Primor, não como o primeiro Admin", async () => {
    addFlag("f1", "v1");
    const support = h.startSupportSession();
    const result = await h.request("/api/review/f1/resolve", { method: "PATCH", supportToken: support.token, body: { note: "Verificado durante atendimento de suporte" } });
    expect(result.status).toBe(200);
    expect(flagRow("f1")).toMatchObject({ active: 0, resolved_by: admin.id, resolved_support_session_id: support.sessionId });
    const resolved = await list(admin.token, "resolved");
    expect(resolved.json.items[0]).toMatchObject({ reviewer_name: "Suporte Primor", reviewer_role: "support" });
  });
});

describe("GET /api/review", () => {
  it("o Admin vê ADMIN e BOTH; o Supervisor, SUPERVISOR e BOTH só da Região dele", async () => {
    addVisit("vm", { promoterId: h.addUser({ id: "pro2", username: "Promotor Manaus", role: "promotor", regionId: "r2" }).id, pdvId: "pdv-m" });
    addFlag("both-r1", "v1", "route_deviation", "BOTH");
    addFlag("adm-r1", "v2", "incomplete_without_facade", "ADMIN");
    addFlag("both-r2", "vm", "route_deviation", "BOTH");
    expect((ids(await list(admin.token))).sort()).toEqual(["adm-r1", "both-r1", "both-r2"]);
    expect(ids(await list(supervisor.token))).toEqual(["both-r1"]);
    expect(ids(await list(otherSupervisor.token))).toEqual(["both-r2"]);
  });

  it("Revisadas ordena pela data da decisão, mais recente primeiro", async () => {
    addVisit("v3"); addVisit("v4");
    addFlag("antiga-criada-por-ultimo", "v1", "route_deviation", "BOTH", "2026-12-11 18:00:00");
    addFlag("meio", "v2", "route_deviation", "BOTH", "2026-12-11 10:00:00");
    addFlag("recente", "v3", "route_deviation", "BOTH", "2026-12-11 12:00:00");
    const sql = h.company.sqlite;
    const resolveAt = (id: string, at: string) => sql.prepare("UPDATE visit_review_flags SET active=0,resolved_at=?,resolved_by=?,resolution_note='Decisão registrada' WHERE id=?").run(at, admin.id, id);
    resolveAt("antiga-criada-por-ultimo", "2026-12-12 08:00:00");
    resolveAt("meio", "2026-12-12 09:00:00");
    resolveAt("recente", "2026-12-12 10:00:00");
    expect(ids(await list(admin.token, "resolved"))).toEqual(["recente", "meio", "antiga-criada-por-ultimo"]);
  });

  it("pagina de 20 em 20 e avisa se há mais", async () => {
    for (let index = 0; index < 21; index += 1) { addVisit(`bulk${index}`); addFlag(`flag${index}`, `bulk${index}`, "route_deviation", "BOTH", `2026-12-11 12:${String(index).padStart(2, "0")}:00`); }
    const first = await list(admin.token, "pending", "1");
    const second = await list(admin.token, "pending", "2");
    expect(first.json.items).toHaveLength(20);
    expect(first.json.hasMore).toBe(true);
    expect(second.json.items).toHaveLength(1);
    expect(second.json.hasMore).toBe(false);
    expect((await list(admin.token, "pending", "0")).status).toBe(400);
  });

  it("Supervisor sem Região recebe 403", async () => {
    const lost = h.addUser({ id: "sup3", username: "Sup Sem Regiao", role: "supervisor" });
    expect((await list(lost.token)).status).toBe(403);
  });
});

describe("pendência incompleta sem fachada", () => {
  it("nasce só para o Admin: o Supervisor não a vê", async () => {
    h.company.sqlite.exec(`INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at) VALUES ('j1','c1','${promoter.id}','r1','2026-12-11','America/Sao_Paulo','2026-12-11 11:00:00')`);
    addVisit("vinc", { journey: true });
    const result = await h.request("/api/visits/vinc/incomplete", { method: "PATCH", token: promoter.token, body: { reason: "Loja fechada ao chegar" } });
    expect(result.status).toBe(200);
    expect(h.company.sqlite.prepare("SELECT reason,audience FROM visit_review_flags WHERE visit_id='vinc'").get()).toEqual({ reason: "incomplete_without_facade", audience: "ADMIN" });
    expect(ids(await list(admin.token))).toHaveLength(1);
    expect(ids(await list(supervisor.token))).toEqual([]);
  });
});

describe("integridade da resolução no banco", () => {
  const raw = (sql: string, ...params: Array<string | number | null>) => () => h.company.sqlite.prepare(sql).run(...params);

  it("não aceita pendência resolvida sem data, autor ou decisão", () => {
    addFlag("f1", "v1");
    expect(raw("UPDATE visit_review_flags SET active=0 WHERE id='f1'")).toThrow(/Resolved review flags need/);
    expect(raw("UPDATE visit_review_flags SET active=0,resolved_at=datetime('now'),resolved_by=? WHERE id='f1'", admin.id)).toThrow();
    expect(raw("UPDATE visit_review_flags SET active=0,resolved_at=datetime('now'),resolved_by=?,resolution_note='curt' WHERE id='f1'", admin.id)).toThrow();
    expect(raw("INSERT INTO visit_review_flags(id,company_id,visit_id,reason,audience,active) VALUES ('f2','c1','v2','x','BOTH',0)")).toThrow(/Resolved review flags need/);
    expect(flagRow("f1")).toMatchObject({ active: 1 });
  });

  it("pendência aberta não carrega marcas de resolução", () => {
    expect(raw("INSERT INTO visit_review_flags(id,company_id,visit_id,reason,audience,resolution_note) VALUES ('f2','c1','v2','x','BOTH','nota')")).toThrow(/Open review flags/);
  });

  it("depois de resolvida, nada da decisão pode ser reescrito, reaberto ou apagado", async () => {
    addFlag("f1", "v1");
    await resolve("f1", admin.token, "Decisão original registrada");
    expect(raw("UPDATE visit_review_flags SET resolution_note='Outra decisão qualquer' WHERE id='f1'")).toThrow(/immutable/);
    expect(raw("UPDATE visit_review_flags SET resolved_by=? WHERE id='f1'", supervisor.id)).toThrow(/immutable/);
    expect(raw("UPDATE visit_review_flags SET resolved_at='2020-01-01 00:00:00' WHERE id='f1'")).toThrow(/immutable/);
    expect(raw("UPDATE visit_review_flags SET resolved_support_session_id='x' WHERE id='f1'")).toThrow(/immutable/);
    expect(raw("UPDATE visit_review_flags SET active=1,resolved_at=NULL,resolved_by=NULL,resolution_note=NULL WHERE id='f1'")).toThrow();
    expect(raw("UPDATE visit_review_flags SET audience='ADMIN' WHERE id='f1'")).toThrow(/immutable/);
    expect(raw("DELETE FROM visit_review_flags WHERE id='f1'")).toThrow(/cannot be deleted/);
    expect(flagRow("f1")).toMatchObject({ active: 0, resolution_note: "Decisão original registrada" });
  });
});
