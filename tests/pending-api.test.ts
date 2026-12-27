import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { shiftDay } from "../src/content-report-domain";
import { ADMIN_PENDING, PENDING_PAGE_SIZE, SUPERVISOR_PENDING, badgeText } from "../src/pending-domain";
import { localDateInTimeZone } from "../src/visit-domain";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

const TODAY = localDateInTimeZone(new Date(), "America/Sao_Paulo") as string;
const TOMORROW = shiftDay(TODAY, 1);

let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;

const sql = (statement: string, ...values: Array<string | number | null>) => h.company.sqlite.prepare(statement).run(...values);
const summary = (token: string) => h.request("/api/pending", { token });
const listOf = (token: string, type: string, query: Record<string, string> = {}) => h.request(`/api/pending/${type}`, { token, query });
const countsOf = async (token: string) => Object.fromEntries(((await summary(token)).json.types as Array<{ type: string; count: number }>).map((entry) => [entry.type, entry.count]));
const titlesOf = async (token: string, type: string) => ((await listOf(token, type)).json.items as Array<{ title: string }>).map((item) => item.title).sort();

function visit(promoter: string, pdv: string, company = "c1", day = TODAY): string {
  const id = randomUUID();
  sql("INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,local_date) VALUES (?,?,?,?,'COMPLETED',?,?,?)",
    id, company, promoter, pdv, `${day}T12:00:00.000Z`, `${day}T13:00:00.000Z`, day);
  return id;
}

function flag(visitId: string, audience: "ADMIN" | "SUPERVISOR" | "BOTH", options: { active?: boolean; company?: string } = {}) {
  const resolved = options.active === false;
  sql("INSERT INTO visit_review_flags(id,company_id,visit_id,reason,audience,active,resolved_at,resolved_by,resolution_note) VALUES (?,?,?,?,?,?,?,?,?)",
    randomUUID(), options.company ?? "c1", visitId, `motivo-${randomUUID()}`, audience, resolved ? 0 : 1,
    resolved ? `${TODAY} 10:00:00` : null, resolved ? "adm" : null, resolved ? "Conferida" : null);
}

function justification(promoter: string, pdv: string, regionId: string, company = "c1") {
  sql("INSERT INTO stop_justifications(id,company_id,promoter_id,pdv_id,route_date,region_id,text) VALUES (?,?,?,?,?,?,'Loja fechada para balanço')",
    randomUUID(), company, promoter, pdv, TODAY, regionId);
}

function releaseRequest(userId: string, status = "pending", company = "c1") {
  sql("INSERT INTO device_release_requests(id,company_id,user_id,device_hash,label,status) VALUES (?,?,?,?,'Celular novo',?)", randomUUID(), company, userId, randomUUID(), status);
}

function degustation(eventDate: string, storeName: string, status = "PENDING", company = "c1") {
  const decided = status !== "PENDING";
  sql(`INSERT INTO degustation_requests(id,company_id,receipt_hash,supervisor,event_date,starts_at,ends_at,city,address,store_name,clifor,product_event,seller,promoter,justification,pdf_filename,pdf_size,pdf_chunks,pdf_sha256,status,decided_by,decided_at,decision_note)
    VALUES (?,?,?,'Sup',?,'09:00','12:00','Campinas','Rua 1',?,'111','Linguiça','Vendedor','Ana',?,'a.pdf',10,1,'sha',?,?,?,?)`,
  randomUUID(), company, randomUUID(), eventDate, storeName, "Justificativa de teste com mais de cinquenta caracteres para passar.", status, decided ? "adm" : null, decided ? `${TODAY} 10:00:00` : null, decided ? "Aprovado" : null);
}

function route(promoter: string, date: string, options: { deleted?: boolean; removedStop?: boolean; company?: string; pdv?: string } = {}) {
  const id = randomUUID();
  sql("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by,deleted_at) VALUES (?,?,?,?,?,?)",
    id, options.company ?? "c1", promoter, date, "adm", options.deleted ? `${TODAY} 10:00:00` : null);
  const stop = randomUUID();
  sql("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,1)", stop, id, options.pdv ?? "p1");
  if (options.removedStop) sql("UPDATE route_stops SET removed_at=?,removed_by='adm',removal_reason='Loja fechada',removed_order_index=1 WHERE id=?", `${TODAY} 10:00:00`, stop);
}

function systemClosedJourney(promoter: string, date: string, company = "c1") {
  sql(`INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at,ended_at,ended_by_system,end_reason)
    VALUES (?,?,?,?,?,'America/Sao_Paulo',?,?,1,'Encerrada pelo sistema')`, randomUUID(), company, promoter, (h.company.sqlite.prepare("SELECT region_id FROM users WHERE id=?").get(promoter) as { region_id: string }).region_id, date, `${date}T11:00:00.000Z`, `${date}T23:00:00.000Z`);
}

function repetition(promoter: string, pdvs: string[], weekdays = [1]) {
  const id = randomUUID();
  sql("INSERT INTO route_repetitions(id,company_id,promoter_id,cycle_weeks,start_date,created_by,updated_by) VALUES (?,'c1',?,1,?,'adm','adm')", id, promoter, TODAY);
  for (const weekday of weekdays) pdvs.forEach((pdv, index) => sql("INSERT INTO route_repetition_entries(id,repetition_id,week_index,weekday,pdv_id,order_index) VALUES (?,?,0,?,?,?)", randomUUID(), id, weekday, pdv, index + 1));
}

function refusal(promoter: string, receivedAt: string, company = "c1") {
  sql(`INSERT INTO queue_refusals(id,company_id,promoter_id,visit_id,kind,code,reason,record_json,format_version,raw_at,received_at)
    VALUES (?,?,?,'v','visit_start','invalid','A Visita já estava encerrada','{}',1,?,?)`, randomUUID(), company, promoter, receivedAt, receivedAt);
}

const daysAgo = (days: number) => `${shiftDay(TODAY, -days)} 12:00:00`;

beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Sorocaba");
  admin = h.addUser({ id: "adm", role: "admin", username: "Admin Um" });
  supervisor = h.addUser({ id: "sup", role: "supervisor", regionId: "r1", username: "Sup Um" });
  h.addUser({ id: "ana", username: "Ana Promotora", role: "promotor", regionId: "r1" });
  h.addUser({ id: "bia", username: "Bia Promotora", role: "promotor", regionId: "r2" });
  sql(`INSERT INTO pdvs(id,company_id,name,clifor,region_id,latitude,longitude) VALUES
    ('p1','c1','Loja Centro','111','r1',-22.9,-47.06),('p2','c1','Loja Norte','222','r2',-23.5,-47.4),('p3','c1','Loja Sem Mapa','333','r1',NULL,NULL)`);
});

describe("GET /api/pending: contadores do Admin", () => {
  it("conta cada tipo com os dados semeados e a lista bate com o contador", async () => {
    flag(visit("ana", "p1"), "ADMIN");
    flag(visit("bia", "p2"), "BOTH");
    flag(visit("ana", "p3"), "SUPERVISOR");
    flag(visit("bia", "p2", "c1", shiftDay(TODAY, -1)), "ADMIN", { active: false });
    justification("ana", "p1", "r1");
    justification("bia", "p2", "r2");
    releaseRequest("ana");
    releaseRequest("bia", "granted");
    degustation(shiftDay(TODAY, -1), "Loja Vencida");
    degustation(TODAY, "Loja Hoje");
    degustation(shiftDay(TODAY, 5), "Loja Futura");
    degustation(shiftDay(TODAY, -3), "Loja Decidida", "APPROVED");
    systemClosedJourney("ana", shiftDay(TODAY, -1));
    systemClosedJourney("bia", shiftDay(TODAY, -20));
    repetition("ana", ["p1", "p2"], [1, 3]);
    refusal("ana", daysAgo(1));
    refusal("bia", daysAgo(30));
    h.addUser({ id: "caio", username: "Caio Sem Termo", role: "promotor", regionId: "r1", acceptedTerm: false });

    expect(await countsOf(admin.token)).toEqual({
      review: 2, justification: 1, device_release: 1, degustation_overdue: 1, degustation: 2, no_route_tomorrow: 3,
      journey_system: 1, repetition_suspended: 1, consent: 1, refusals: 1, pdv_no_coordinates: 1,
    });
    const result = await summary(admin.token);
    expect(result.json.total).toBe(15);
    expect(result.json.generatedAt).toEqual(expect.any(String));
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    for (const { type, count } of result.json.types as Array<{ type: string; count: number }>) {
      const list = await listOf(admin.token, type);
      expect({ type, items: list.json.items.length }).toEqual({ type, items: count });
    }
  });

  it("traz os tipos na ordem combinada e nenhum texto proibido nem coordenada", async () => {
    flag(visit("ana", "p1"), "ADMIN");
    systemClosedJourney("ana", TODAY);
    const result = await summary(admin.token);
    expect((result.json.types as Array<{ type: string }>).map((entry) => entry.type)).toEqual([...ADMIN_PENDING]);
    const texts = [result.text];
    for (const type of ADMIN_PENDING) texts.push((await listOf(admin.token, type)).text);
    expect(texts.join(" ")).not.toMatch(/suspeit|atraso|ranking|horas|latitude|longitude|-22\.9|-47\.0/i);
  });

  it("justificativa de Região com Supervisor ativo não conta para o Admin", async () => {
    justification("ana", "p1", "r1");
    expect((await countsOf(admin.token)).justification).toBe(0);
    sql("UPDATE users SET active=0 WHERE id='sup'");
    expect((await countsOf(admin.token)).justification).toBe(1);
  });

  it("degustação: data de hoje não é vencida, a de ontem é", async () => {
    degustation(TODAY, "Loja Hoje");
    degustation(shiftDay(TODAY, -1), "Loja Ontem");
    expect(await titlesOf(admin.token, "degustation_overdue")).toEqual(["Loja Ontem"]);
    expect(await titlesOf(admin.token, "degustation")).toEqual(["Loja Hoje"]);
  });

  it("sem Rota amanhã: Rota apagada ou sem parada conta; Rota válida, Dia sem Rota e inativo não", async () => {
    h.addUser({ id: "caio", username: "Caio", role: "promotor", regionId: "r1" });
    h.addUser({ id: "duda", username: "Duda", role: "promotor", regionId: "r1" });
    h.addUser({ id: "edu", username: "Edu", role: "promotor", regionId: "r1" });
    h.addUser({ id: "fabi", username: "Fabi", role: "promotor", regionId: "r1", active: false });
    route("ana", TOMORROW);
    route("bia", TOMORROW, { deleted: true, pdv: "p2" });
    route("caio", TOMORROW, { removedStop: true });
    route("duda", TODAY);
    sql("INSERT INTO route_day_offs(id,company_id,scope,promoter_id,start_date,end_date,created_by) VALUES ('off-1','c1','promoter','edu',?,?,'adm')", TOMORROW, TOMORROW);
    expect(await titlesOf(admin.token, "no_route_tomorrow")).toEqual(["Bia Promotora", "Caio", "Duda"]);
    sql("INSERT INTO route_day_offs(id,company_id,scope,region_id,start_date,end_date,created_by) VALUES ('off-2','c1','region','r1',?,?,'adm')", TODAY, TOMORROW);
    expect(await titlesOf(admin.token, "no_route_tomorrow")).toEqual(["Bia Promotora"]);
  });

  it("entrada suspensa aparece uma vez por Promotor e PDV, com o motivo", async () => {
    repetition("ana", ["p1", "p2"], [1, 2, 3]);
    const list = await listOf(admin.token, "repetition_suspended");
    expect(list.json.items).toEqual([expect.objectContaining({ title: "Ana Promotora · Loja Norte", detail: "PDV fora da Região do Promotor" })]);
  });

  it("quem deixou de ser Promotor não deixa entrada suspensa sem conserto", async () => {
    repetition("ana", ["p1"]);
    sql("UPDATE users SET role='admin',region_id=NULL WHERE id='ana'");
    expect((await countsOf(admin.token)).repetition_suspended).toBe(0);
  });

  it("pedido e recusa mostram o dia no fuso da Região, não o dia em UTC", async () => {
    releaseRequest("ana");
    refusal("ana", `${TODAY} 01:30:00`);
    sql("UPDATE device_release_requests SET requested_at=?", `${TODAY} 01:30:00`);
    const yesterday = shiftDay(TODAY, -1);
    expect((await listOf(admin.token, "device_release")).json.items[0].date).toBe(yesterday);
    expect((await listOf(admin.token, "refusals")).json.items[0].date).toBe(yesterday);
  });

  it("pagina a lista e o contador mostra o total", async () => {
    for (let index = 0; index < PENDING_PAGE_SIZE + 2; index += 1) sql("INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES (?,'c1',?,?,'r1')", `extra-${index}`, `Extra ${String(index).padStart(3, "0")}`, `x${index}`);
    expect((await countsOf(admin.token)).pdv_no_coordinates).toBe(PENDING_PAGE_SIZE + 3);
    const first = await listOf(admin.token, "pdv_no_coordinates");
    expect(first.json).toMatchObject({ page: 1, hasMore: true });
    expect(first.json.items).toHaveLength(PENDING_PAGE_SIZE);
    const second = await listOf(admin.token, "pdv_no_coordinates", { page: "2" });
    expect(second.json).toMatchObject({ page: 2, hasMore: false });
    expect(second.json.items).toHaveLength(3);
  });
});

describe("GET /api/pending: perfis e escopo", () => {
  it("Supervisor vê só os três tipos dele, só da Região dele", async () => {
    flag(visit("ana", "p1"), "SUPERVISOR");
    flag(visit("ana", "p3"), "BOTH");
    flag(visit("ana", "p1", "c1", shiftDay(TODAY, -1)), "ADMIN");
    flag(visit("bia", "p2"), "SUPERVISOR");
    justification("ana", "p1", "r1");
    justification("bia", "p2", "r2");
    releaseRequest("ana");
    releaseRequest("bia");
    expect(await countsOf(supervisor.token)).toEqual({ review: 2, justification: 1, device_release: 1 });
    expect(await titlesOf(supervisor.token, "device_release")).toEqual(["Ana Promotora"]);
    expect((await listOf(supervisor.token, "justification")).text).not.toContain("Bia");
    expect((await listOf(supervisor.token, "review")).text).not.toContain("Bia");
    expect((await summary(supervisor.token)).json.types.map((entry: { type: string }) => entry.type)).toEqual([...SUPERVISOR_PENDING]);
    for (const type of ADMIN_PENDING.filter((entry) => !SUPERVISOR_PENDING.includes(entry))) expect((await listOf(supervisor.token, type)).status).toBe(404);
  });

  it("Supervisor sem Região, Diretoria e Promotor recebem 403; anônimo 401", async () => {
    const lost = h.addUser({ id: "sup2", role: "supervisor", username: "Sup Sem Região" });
    const board = h.addUser({ id: "dir", role: "diretoria" });
    const promoter = h.addUser({ id: "gil", role: "promotor", regionId: "r1" });
    for (const token of [lost.token, board.token, promoter.token]) {
      expect((await summary(token)).status).toBe(403);
      expect((await listOf(token, "review")).status).toBe(403);
    }
    expect((await h.request("/api/pending")).status).toBe(401);
    expect((await h.request("/api/pending/review")).status).toBe(401);
  });

  it("tipo desconhecido é 404 e página inválida é 400", async () => {
    expect((await listOf(admin.token, "nada")).status).toBe(404);
    expect((await listOf(admin.token, "review", { page: "0" })).status).toBe(400);
  });

  it("a Empresa A nunca vê contagem nem item da Empresa B", async () => {
    h.company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra');
      INSERT INTO regions(id,company_id,name,time_zone) VALUES ('rx','c2','Outra Região','America/Sao_Paulo');
      INSERT INTO users(id,company_id,username,role,region_id,active) VALUES ('zed','c2','Zed De Fora','promotor','rx',1);
      INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('px','c2','Loja De Fora','999','rx');`);
    flag(visit("zed", "px", "c2"), "BOTH", { company: "c2" });
    justification("zed", "px", "rx", "c2");
    releaseRequest("zed", "pending", "c2");
    degustation(shiftDay(TODAY, -1), "Degustação De Fora", "PENDING", "c2");
    systemClosedJourney("zed", TODAY, "c2");
    refusal("zed", daysAgo(1), "c2");
    for (const token of [admin.token, supervisor.token]) {
      const result = await summary(token);
      for (const { type } of result.json.types as Array<{ type: string }>) expect((await listOf(token, type)).text).not.toContain("De Fora");
    }
    expect(await countsOf(admin.token)).toMatchObject({ review: 0, justification: 0, device_release: 0, degustation_overdue: 0, journey_system: 0, refusals: 0, no_route_tomorrow: 2, pdv_no_coordinates: 1 });
  });
});

describe("badgeText", () => {
  it("some em zero e limita em 99+", () => {
    expect([badgeText(0), badgeText(7), badgeText(99), badgeText(100)]).toEqual([null, "7", "99", "99+"]);
  });
});
