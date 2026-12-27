import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let ana: TestUser;
let outsider: TestUser;

function addPdv(id: string, name: string, regionId: string) {
  h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES (?,?,?,?,?)").run(id, h.companyId, name, `CL-${id}`, regionId);
}

function addVisit(id: string, promoterId: string, pdvId: string, extra: { justification?: string | null; located?: boolean } = {}) {
  const located = extra.located ?? true;
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,local_date,time_zone,boxes_generated,sequence_justification,
      start_latitude,start_longitude,start_accuracy,end_latitude,end_longitude,end_accuracy)
    VALUES (?,?,?,?,'COMPLETED','2026-12-10 12:00:00','2026-12-10 12:40:00','2026-12-10','America/Sao_Paulo',3,?,?,?,?,?,?,?)`)
    .run(id, h.companyId, promoterId, pdvId, extra.justification ?? null, located ? -22.9 : null, located ? -47.06 : null, located ? 12 : null,
      located ? -22.91 : null, located ? -47.07 : null, located ? 20 : null);
}

function addFlag(visitId: string, reason: string) {
  h.company.sqlite.prepare("INSERT INTO visit_review_flags(id,company_id,visit_id,reason,audience) VALUES (?,?,?,?,'BOTH')")
    .run(`f-${visitId}-${reason}`, h.companyId, visitId, reason);
}

const accessLog = () => h.company.sqlite.prepare("SELECT viewer_id,subject_id,context FROM location_access_log ORDER BY subject_id").all() as Array<Record<string, string>>;

beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Sorocaba");
  admin = h.addUser({ role: "admin", username: "Admin" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Sup" });
  ana = h.addUser({ role: "promotor", regionId: "r1", username: "Ana" });
  outsider = h.addUser({ role: "promotor", regionId: "r2", username: "Carla" });
  addPdv("p1", "Mercado Central", "r1");
  addPdv("p2", "Loja Distante", "r2");
  addVisit("v1", ana.id, "p1", { justification: "PDV estava fechado cedo" });
  addVisit("v2", outsider.id, "p2", { located: false });
  addFlag("v1", "out_of_order");
});

const open = (id: string, token = admin.token) => h.request(`/api/visits/${id}`, { token });

describe("GET /api/visits/:id", () => {
  it("devolve as informações gerais, a marca de sequência e as posições, sem cache", async () => {
    const res = await open("v1");
    expect(res.status, res.text).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.json.visit).toEqual({
      id: "v1", status: "COMPLETED", promoter_name: "Ana", pdv_name: "Mercado Central", clifor: "CL-p1",
      started_at: "2026-12-10 12:00:00", completed_at: "2026-12-10 12:40:00", annulled_at: null,
      boxes_generated: 3, incomplete_reason: null, sequence_justification: "PDV estava fechado cedo", sequence_mark: "out_of_order",
      location: {
        start: { latitude: -22.9, longitude: -47.06, accuracy: 12 },
        end: { latitude: -22.91, longitude: -47.07, accuracy: 20 },
      },
      can_force_close: false,
      can_annul: true,
      annulment_reason: null,
      annulled_by_name: null,
    });
  });

  it("a marca de fora da Rota continua depois de revisada", async () => {
    addFlag("v2", "route_deviation");
    h.company.sqlite.prepare("UPDATE visit_review_flags SET active=0,resolved_at=datetime('now'),resolved_by=?,resolution_note='Conferido' WHERE visit_id='v2'").run(admin.id);
    expect((await open("v2")).json.visit.sequence_mark).toBe("off_route");
  });

  it("sem pendência de sequência a marca é nula", async () => {
    addFlag("v2", "before_facade");
    expect((await open("v2")).json.visit.sequence_mark).toBeNull();
  });

  it("registra o acesso à posição uma vez por dia, só para o Promotor da Visita", async () => {
    await open("v1");
    await open("v1");
    expect(accessLog()).toEqual([{ viewer_id: admin.id, subject_id: ana.id, context: "gps" }]);
  });

  it("Visita sem posição não grava acesso", async () => {
    const res = await open("v2");
    expect(res.json.visit.location).toBeNull();
    expect(accessLog()).toEqual([]);
  });

  it("com a localização desligada não devolve posição nem grava acesso", async () => {
    h.company.sqlite.prepare("INSERT OR REPLACE INTO company_switches(company_id,switch_key,enabled,updated_by) VALUES (?,'location',0,?)").run(h.companyId, admin.id);
    const res = await open("v1");
    expect(res.status).toBe(200);
    expect(res.json.visit.location).toBeNull();
    expect(res.text).not.toContain("latitude");
    expect(accessLog()).toEqual([]);
  });

  it("se o registro de acesso falhar, a posição não sai", async () => {
    h.company.sqlite.exec("CREATE TRIGGER block_access_log BEFORE INSERT ON location_access_log BEGIN SELECT RAISE(ABORT, 'sem registro'); END;");
    const res = await open("v1");
    expect(res.status).toBe(500);
    expect(res.text).not.toContain("latitude");
  });

  it("numa sessão de suporte o registro identifica o Master", async () => {
    const support = h.startSupportSession();
    const res = await h.request("/api/visits/v1", { supportToken: support.token });
    expect(res.status, res.text).toBe(200);
    expect(accessLog().map((row) => row.context)).toEqual(["gps:suporte:m1"]);
  });

  it("Supervisor vê a Visita da Região dele, sem posição e sem registro de acesso", async () => {
    const res = await open("v1", supervisor.token);
    expect(res.status).toBe(200);
    expect(res.json.visit.sequence_mark).toBe("out_of_order");
    expect(res.json.visit.location).toBeNull();
    expect(res.text).not.toContain("latitude");
    expect(accessLog()).toEqual([]);
  });

  it("Supervisor não vê Visita de outra Região", async () => {
    expect((await open("v2", supervisor.token)).status).toBe(403);
  });

  it("Promotor, anônimo e Visita inexistente são recusados", async () => {
    expect((await open("v1", ana.token)).status).toBe(403);
    expect((await h.request("/api/visits/v1")).status).toBe(401);
    expect((await open("nao-existe")).status).toBe(404);
  });
});

describe("GET /api/visits traz a marca de sequência", () => {
  it("cada linha diz se a Visita saiu da ordem ou da Rota", async () => {
    addFlag("v2", "route_deviation");
    const res = await h.request("/api/visits?page=1", { token: admin.token });
    const marks = Object.fromEntries(res.json.visits.map((visit: { id: string; sequence_mark: string | null }) => [visit.id, visit.sequence_mark]));
    expect(marks).toEqual({ v1: "out_of_order", v2: "off_route" });
    expect(res.text).not.toContain("latitude");
  });

  it("a lista não entrega posição nem grava acesso ao Admin, nem com o antigo ?audit=1", async () => {
    const res = await h.request("/api/visits?audit=1&page=1", { token: admin.token });
    expect(res.status).toBe(200);
    expect(res.text).not.toContain("latitude");
    expect(accessLog()).toEqual([]);
  });
});
