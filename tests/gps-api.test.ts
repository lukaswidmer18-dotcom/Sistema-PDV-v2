import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/index";
import { createTestDatabase } from "./d1-sqlite";

let ctx: ReturnType<typeof createTestDatabase>;
const sha = (token: string) => createHash("sha256").update(token).digest("base64");

function call(path: string, options: { token?: string; support?: string; method?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const cookies = [options.token ? `session=${options.token}` : "", options.support ? `support-session=${options.support}` : ""].filter(Boolean);
  if (cookies.length) headers.Cookie = cookies.join("; ");
  const env = { DB: ctx.d1, COMPANY_C1: ctx.d1, COMPANY_C2: ctx.d1 };
  return app.request(path, { method: options.method ?? "GET", headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) }, env);
}
async function json(response: Response) { return await response.json() as Record<string, any>; }
const logRows = () => ctx.sqlite.prepare("SELECT viewer_id,subject_id,context,company_id FROM location_access_log WHERE accessed_at >= datetime('now','-1 hour') ORDER BY subject_id,context").all();

beforeEach(() => {
  ctx = createTestDatabase();
  ctx.sqlite.exec(`
    INSERT INTO customers(id,name) VALUES ('cu1','Cliente');
    INSERT INTO companies(id,name,customer_id,d1_binding_name,d1_provisioned) VALUES ('c1','Empresa Um','cu1','COMPANY_C1',1),('c2','Empresa Dois','cu1','COMPANY_C2',1);
    INSERT INTO regions(id,company_id,name,time_zone) VALUES ('r1','c1','São Paulo','America/Sao_Paulo'),('r2','c1','Manaus','America/Manaus'),('r3','c2','Outra','America/Sao_Paulo');
    INSERT INTO users(id,company_id,username,username_key,role,region_id) VALUES
      ('a1','c1','Admin Um','admin um','admin',NULL),('u1','c1','Ana Costa','ana costa','promotor','r1'),('u2','c1','Bruno Lima','bruno lima','promotor','r2'),
      ('a2','c2','Admin Dois','admin dois','admin',NULL),('u3','c2','Carlos Dias','carlos dias','promotor','r3');
    INSERT INTO auth_users(id,company_id,username,username_key,role) VALUES
      ('a1','c1','Admin Um','admin um','admin'),('u1','c1','Ana Costa','ana costa','promotor'),('a2','c2','Admin Dois','admin dois','admin');
    INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES
      ('s1','a1','${sha("admin-token")}',datetime('now','+1 hour')),('s2','u1','${sha("promotor-token")}',datetime('now','+1 hour')),('s3','a2','${sha("admin2-token")}',datetime('now','+1 hour'));
    INSERT INTO pdvs(id,company_id,name,clifor,region_id,latitude,longitude) VALUES
      ('p1','c1','Loja Centro','100','r1',-23.5515,-46.6333),('p2','c1','Loja Sem Coordenada','101','r1',NULL,NULL),('p3','c2','Loja Outra','300','r3',-23.0,-46.0);
    INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at,started_latitude,started_longitude,started_accuracy) VALUES
      ('j1','c1','u1','r1','2026-12-11','America/Sao_Paulo','2026-12-11 11:00:00',-23.55,-46.63,25),
      ('j2','c1','u2','r2','2026-12-11','America/Manaus','2026-12-11 12:00:00',-3.12,-60.02,40),
      ('j3','c2','u3','r3','2026-12-11','America/Sao_Paulo','2026-12-11 11:00:00',-23.1,-46.1,10);
    INSERT INTO live_locations(user_id,company_id,journey_id,latitude,longitude,accuracy,received_at) VALUES
      ('u1','c1','j1',-23.5517,-46.6335,12,datetime('now')),('u2','c1','j2',-3.1191,-60.0218,30,datetime('now')),('u3','c2','j3',-23.1,-46.1,8,datetime('now'));
    INSERT INTO consent_terms(id,company_id,version_number,title,body,published_by) VALUES ('ct1','c1',1,'Termo de teste','Texto de teste.','Teste'),('ct2','c2',1,'Termo de teste','Texto de teste.','Teste');
    INSERT INTO consent_acceptances(id,company_id,user_id,term_id,version_number) VALUES ('ca1','c1','u1','ct1',1),('ca2','c1','u2','ct1',1),('ca3','c2','u3','ct2',1);
    INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,local_date,time_zone,journey_id) VALUES ('v1','c1','u1','p1','IN_PROGRESS',datetime('now','-10 minutes'),'2026-12-11','America/Sao_Paulo','j1');
  `);
});

describe("coordenadas do PDV na API", () => {
  const base = { name: "Loja Nova", clifor: "900", regionId: "r1" };

  it("grava o par validado ao criar e devolve na lista com a Região", async () => {
    const created = await call("/api/pdvs", { token: "admin-token", method: "POST", body: { ...base, latitude: -23.55052, longitude: -46.63331 } });
    expect(created.status).toBe(201);
    const list = await json(await call("/api/pdvs", { token: "admin-token" }));
    const row = list.pdvs.find((pdv: { clifor: string }) => pdv.clifor === "900");
    expect(row).toMatchObject({ latitude: -23.55052, longitude: -46.63331, region_id: "r1", region_name: "São Paulo", region_time_zone: "America/Sao_Paulo" });
    expect(list.pdvs.find((pdv: { clifor: string }) => pdv.clifor === "101")).toMatchObject({ latitude: null, longitude: null });
    expect(list.pdvs.some((pdv: { id: string }) => pdv.id === "p3")).toBe(false);
  });

  it("cria sem coordenada quando o par não vem", async () => {
    expect((await call("/api/pdvs", { token: "admin-token", method: "POST", body: base })).status).toBe(201);
    expect(ctx.sqlite.prepare("SELECT latitude,longitude FROM pdvs WHERE clifor='900'").get()).toEqual({ latitude: null, longitude: null });
  });

  it.each([
    [{ latitude: -23.5 }, "Latitude e longitude devem vir juntas"],
    [{ longitude: -46.6 }, "Latitude e longitude devem vir juntas"],
    [{ latitude: 95, longitude: 10 }, "Coordenadas inválidas"],
    [{ latitude: "-23.5", longitude: "-46.6" }, "Coordenadas inválidas"],
  ])("recusa %j ao criar", async (coordinates, message) => {
    const response = await call("/api/pdvs", { token: "admin-token", method: "POST", body: { ...base, ...coordinates } });
    expect(response.status).toBe(422);
    expect((await json(response)).error).toBe(message);
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM pdvs WHERE clifor='900'").get()).toEqual({ n: 0 });
  });

  it("edita, mantém e limpa a coordenada no PATCH", async () => {
    const patch = (body: unknown, id = "p2") => call(`/api/pdvs/${id}`, { token: "admin-token", method: "PATCH", body });
    const read = (id: string) => ctx.sqlite.prepare("SELECT latitude,longitude FROM pdvs WHERE id=?").get(id);
    expect((await patch({ latitude: -22.9, longitude: -47.06 })).status).toBe(200);
    expect(read("p2")).toEqual({ latitude: -22.9, longitude: -47.06 });
    expect((await patch({ city: "Campinas" })).status).toBe(200);
    expect(read("p2")).toEqual({ latitude: -22.9, longitude: -47.06 });
    expect((await patch({ latitude: -23.5 })).status).toBe(422);
    expect((await patch({ latitude: 100, longitude: 0 })).status).toBe(422);
    expect(read("p2")).toEqual({ latitude: -22.9, longitude: -47.06 });
    expect((await patch({ latitude: null, longitude: null })).status).toBe(200);
    expect(read("p2")).toEqual({ latitude: null, longitude: null });
  });

  it("não deixa outra Empresa alterar o PDV", async () => {
    const response = await call("/api/pdvs/p1", { token: "admin2-token", method: "PATCH", body: { latitude: 0, longitude: 0 } });
    expect(response.status).toBe(404);
    expect(ctx.sqlite.prepare("SELECT latitude FROM pdvs WHERE id='p1'").get()).toEqual({ latitude: -23.5515 });
  });
});

describe("GET /api/gps/live", () => {
  it("exige sessão de Admin", async () => {
    expect((await call("/api/gps/live")).status).toBe(401);
    expect((await call("/api/gps/live", { token: "promotor-token" })).status).toBe(403);
    expect((await call("/api/gps/access-log", { token: "promotor-token" })).status).toBe(403);
    expect(logRows()).toEqual([]);
  });

  it("devolve só a Empresa, com Região e Visita em andamento, e registra o acesso sem ?audit=1", async () => {
    const body = await json(await call("/api/gps/live", { token: "admin-token" }));
    expect(body.locations.map((row: { user_id: string }) => row.user_id)).toEqual(["u1", "u2"]);
    expect(body.locations[0]).toMatchObject({ region_name: "São Paulo", visit_id: "v1", pdv_name: "Loja Centro", pdv_clifor: "100", pdv_latitude: -23.5515 });
    expect(body.truncated).toBe(false);
    expect(logRows()).toEqual([
      { viewer_id: "a1", subject_id: "u1", context: "gps", company_id: "c1" },
      { viewer_id: "a1", subject_id: "u2", context: "gps", company_id: "c1" },
    ]);
  });

  it("não repete o registro no refresh e só registra os Promotores devolvidos pelo filtro", async () => {
    await call("/api/gps/live?promoterId=u2", { token: "admin-token" });
    expect(logRows()).toEqual([{ viewer_id: "a1", subject_id: "u2", context: "gps", company_id: "c1" }]);
    await call("/api/gps/live?promoterId=u2", { token: "admin-token" });
    await call("/api/gps/live?regionId=r1", { token: "admin-token" });
    expect(logRows()).toHaveLength(2);
    await call("/api/gps/live?promoterId=inexistente", { token: "admin-token" });
    expect(logRows()).toHaveLength(2);
  });

  it("valida o limite", async () => {
    expect((await call("/api/gps/live?limit=5000", { token: "admin-token" })).status).toBe(400);
    const limited = await json(await call("/api/gps/live?limit=1", { token: "admin-token" }));
    expect(limited.locations).toHaveLength(1);
    expect(limited.truncated).toBe(true);
    expect(logRows()).toHaveLength(1);
  });

  it("numa sessão de suporte, o contexto identifica o Master e a linha é separada da do Admin", async () => {
    ctx.sqlite.exec(`INSERT INTO master_users(id,username,username_key,email,password_hash) VALUES ('m1','Suporte Maria','suporte maria','m@x.com','x');
      INSERT INTO support_sessions(id,master_user_id,company_id,reason,token_hash,expires_at) VALUES ('ss1','m1','c1','Chamado 123 de teste','${sha("support-token")}',datetime('now','+30 minutes'));`);
    await call("/api/gps/live?promoterId=u1", { token: "admin-token" });
    const response = await call("/api/gps/live?promoterId=u1", { support: "support-token" });
    expect(response.status).toBe(200);
    expect(logRows()).toEqual([
      { viewer_id: "a1", subject_id: "u1", context: "gps", company_id: "c1" },
      { viewer_id: "a1", subject_id: "u1", context: "gps:suporte:m1", company_id: "c1" },
    ]);
  });
});

describe("GET /api/gps/history", () => {
  beforeEach(() => {
    ctx.sqlite.exec(`
      INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at,started_latitude,started_longitude,started_accuracy,ended_at,ended_latitude,ended_longitude,ended_accuracy)
        VALUES ('jold','c1','u1','r1','2024-01-05','America/Sao_Paulo','2024-01-05 11:00:00',-23.5,-46.6,10,'2024-01-05 20:00:00',-23.6,-46.7,12);
      INSERT INTO location_access_log(id,company_id,viewer_id,subject_id,context,accessed_at) VALUES ('old','c1','a1','u1','gps','2024-01-05 10:00:00');
      INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,end_latitude,end_longitude,end_accuracy,local_date,time_zone,journey_id)
        VALUES ('v0','c1','u1','p1','COMPLETED','2026-12-11 12:00:00','2026-12-11 13:00:00',-23.5516,-46.6334,15,'2026-12-11','America/Sao_Paulo','j1');
    `);
  });

  it("filtra por datas, Promotor e Região e devolve PDV, Região e tipo do evento", async () => {
    const body = await json(await call("/api/gps/history?from=2026-12-11&to=2026-12-11&promoterId=u1", { token: "admin-token" }));
    expect(body.locations.map((row: { id: string }) => row.id).sort()).toEqual(["j1:start", "v0:end"]);
    const visit = body.locations.find((row: { id: string }) => row.id === "v0:end");
    expect(visit).toMatchObject({ event_type: "visit_end", pdv_name: "Loja Centro", region_name: "São Paulo", region_time_zone: "America/Sao_Paulo", accuracy: 15 });
    expect(body).toMatchObject({ from: "2026-12-11", to: "2026-12-11", limit: 500, truncated: false });
    expect(logRows()).toEqual([{ viewer_id: "a1", subject_id: "u1", context: "gps", company_id: "c1" }]);
  });

  it("recusa intervalo inválido, grande demais ou invertido", async () => {
    expect((await call("/api/gps/history?from=2026-12-01", { token: "admin-token" })).status).toBe(400);
    expect((await call("/api/gps/history?from=2026-01-01&to=2026-12-01", { token: "admin-token" })).status).toBe(400);
    expect((await call("/api/gps/history?from=2026-12-10&to=2026-12-01", { token: "admin-token" })).status).toBe(400);
    expect((await call("/api/gps/history?from=2026-02-30&to=2026-03-01", { token: "admin-token" })).status).toBe(400);
  });

  it("um GET nunca apaga: coordenadas e registros vencidos continuam até o encerramento de uma Jornada", async () => {
    await call("/api/gps/history?from=2024-01-01&to=2024-01-31", { token: "admin-token" });
    await call("/api/gps/live", { token: "admin-token" });
    await call("/api/gps/access-log", { token: "admin-token" });
    expect(ctx.sqlite.prepare("SELECT started_latitude FROM journeys WHERE id='jold'").get()).toEqual({ started_latitude: -23.5 });
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM location_access_log WHERE id='old'").get()).toEqual({ n: 1 });
  });

  it("a limpeza de 12 meses roda quando o Promotor encerra a Jornada, sem tocar em dados recentes", async () => {
    ctx.sqlite.exec("UPDATE visits SET status='INCOMPLETE',completed_at=datetime('now') WHERE id='v1'");
    const response = await call("/api/journeys/j1/finish", { token: "promotor-token", method: "PATCH", body: { latitude: -23.56, longitude: -46.64, accuracy: 20 } });
    expect(response.status).toBe(200);
    expect(ctx.sqlite.prepare("SELECT started_latitude,ended_latitude FROM journeys WHERE id='jold'").get()).toEqual({ started_latitude: null, ended_latitude: null });
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM location_access_log WHERE id='old'").get()).toEqual({ n: 0 });
    expect(ctx.sqlite.prepare("SELECT started_latitude,ended_latitude FROM journeys WHERE id='j1'").get()).toEqual({ started_latitude: -23.55, ended_latitude: -23.56 });
    expect(ctx.sqlite.prepare("SELECT end_latitude FROM visits WHERE id='v0'").get()).toEqual({ end_latitude: -23.5516 });
  });
});

describe("GET /api/gps/access-log", () => {
  beforeEach(() => {
    ctx.sqlite.exec(`
      INSERT INTO master_users(id,username,username_key,email,password_hash) VALUES ('m1','Suporte Maria','suporte maria','m@x.com','x');
      INSERT INTO location_access_log(id,company_id,viewer_id,subject_id,context,accessed_at) VALUES
        ('l1','c1','a1','u1','gps','2026-12-10 10:00:00'),('l2','c1','a1','u2','gps:suporte:m1','2026-12-11 10:00:00'),
        ('l3','c1','a1','u1',NULL,'2026-12-09 10:00:00'),('lx','c2','a2','u3','gps','2026-12-12 10:00:00');
    `);
  });

  it("lista quem, quando, qual Promotor e o contexto, só da Empresa, e identifica o Master do suporte", async () => {
    const body = await json(await call("/api/gps/access-log", { token: "admin-token" }));
    expect(body.items.map((item: { id: string }) => item.id)).toEqual(["l2", "l1", "l3"]);
    expect(body.items[0]).toMatchObject({ viewer_name: "Admin Um", subject_name: "Bruno Lima", context: "gps:suporte:m1", via_support: true, support_master_id: "m1", support_master_name: "Suporte Maria" });
    expect(body.items[1]).toMatchObject({ via_support: false, support_master_name: null, context: "gps" });
    expect(body.items[2]).toMatchObject({ context: null, via_support: false });
    expect(body).toMatchObject({ page: 1, pageSize: 25, hasMore: false });
  });

  it("pagina e valida os parâmetros", async () => {
    const second = await json(await call("/api/gps/access-log?page=2&pageSize=10", { token: "admin-token" }));
    expect(second.items).toEqual([]);
    expect((await call("/api/gps/access-log?page=0", { token: "admin-token" })).status).toBe(400);
    expect((await call("/api/gps/access-log?pageSize=5", { token: "admin-token" })).status).toBe(400);
    expect((await call("/api/gps/access-log?pageSize=500", { token: "admin-token" })).status).toBe(400);
  });

  it("consultar o registro não cria linha de acesso", async () => {
    await call("/api/gps/access-log", { token: "admin-token" });
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM location_access_log").get()).toEqual({ n: 4 });
  });
});

describe("GET /api/gps/access-log: filtro por coluna (ticket 30)", () => {
  beforeEach(() => {
    ctx.sqlite.exec(`
      INSERT INTO master_users(id,username,username_key,email,password_hash) VALUES ('m1','Suporte Maria','suporte maria','m@x.com','x');
      INSERT INTO location_access_log(id,company_id,viewer_id,subject_id,context,accessed_at) VALUES
        ('l1','c1','a1','u1','gps','2026-12-10 10:00:00'),('l2','c1','a1','u2','gps:suporte:m1','2026-12-11 10:00:00');
    `);
  });
  const ids = async (query: string) => (await json(await call(`/api/gps/access-log?${query}`, { token: "admin-token" }))).items.map((item: { id: string }) => item.id);

  it("filtra pelo Promotor, pela origem e ordena pelo título", async () => {
    expect(await ids("f.subject=bruno")).toEqual(["l2"]);
    expect(await ids("f.origin=maria")).toEqual(["l2"]);
    expect(await ids("csort=subject&cdir=asc")).toEqual(["l1", "l2"]);
  });
});
