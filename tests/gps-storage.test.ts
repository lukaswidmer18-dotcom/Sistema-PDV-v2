import { beforeEach, describe, expect, it } from "vitest";
import { accessContext, listLocationAccess, parseAccessContext, purgeExpiredLocationData, recordLocationAccess } from "../src/gps-access";
import type { GpsFilters } from "../src/gps-filters";
import { queryGpsHistory, queryLiveLocations } from "../src/gps-storage";
import { createTestDatabase } from "./d1-sqlite";

let ctx: ReturnType<typeof createTestDatabase>;

const filters = (overrides: Partial<GpsFilters> = {}): GpsFilters => ({ from: "2026-12-01", to: "2026-12-31", promoterId: null, regionId: null, limit: 500, ...overrides });

beforeEach(() => {
  ctx = createTestDatabase();
  ctx.sqlite.exec(`
    INSERT INTO companies(id,name) VALUES ('c1','Empresa Um'),('c2','Empresa Dois');
    INSERT INTO regions(id,company_id,name,time_zone) VALUES ('r1','c1','São Paulo','America/Sao_Paulo'),('r2','c1','Manaus','America/Manaus'),('r3','c2','Outra','America/Sao_Paulo');
    INSERT INTO users(id,company_id,username,role,region_id) VALUES
      ('a1','c1','Admin Um','admin',NULL),('u1','c1','Ana Costa','promotor','r1'),('u2','c1','Bruno Lima','promotor','r2'),
      ('a2','c2','Admin Dois','admin',NULL),('u3','c2','Carlos Dias','promotor','r3');
    INSERT INTO pdvs(id,company_id,name,clifor,region_id,latitude,longitude) VALUES
      ('p1','c1','Loja Centro','100','r1',-23.5515,-46.6333),('p2','c1','Loja Sem Coordenada','101','r1',NULL,NULL),
      ('p4','c1','Loja Manaus','400','r2',-3.1190,-60.0217),('p3','c2','Loja Outra','300','r3',-23.0,-46.0);
    INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at,started_latitude,started_longitude,started_accuracy,ended_at,ended_latitude,ended_longitude,ended_accuracy) VALUES
      ('j1','c1','u1','r1','2026-12-11','America/Sao_Paulo','2026-12-11 11:00:00',-23.55,-46.63,25,NULL,NULL,NULL,NULL),
      ('j2','c1','u2','r2','2026-12-11','America/Manaus','2026-12-11 12:00:00',-3.12,-60.02,40,NULL,NULL,NULL,NULL),
      ('j0','c1','u1','r1','2026-12-05','America/Sao_Paulo','2026-12-05 11:00:00',-23.56,-46.64,20,'2026-12-05 21:00:00',-23.57,-46.65,22),
      ('j3','c2','u3','r3','2026-12-11','America/Sao_Paulo','2026-12-11 11:00:00',-23.1,-46.1,10,NULL,NULL,NULL,NULL);
    INSERT INTO live_locations(user_id,company_id,journey_id,latitude,longitude,accuracy,received_at) VALUES
      ('u1','c1','j1',-23.5517,-46.6335,12,'2026-12-11 14:00:00'),('u2','c1','j2',-3.1191,-60.0218,30,'2026-12-11 14:01:00'),('u3','c2','j3',-23.1,-46.1,8,'2026-12-11 14:02:00');
    INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,end_latitude,end_longitude,end_accuracy,local_date,time_zone,journey_id) VALUES
      ('v1','c1','u1','p1','IN_PROGRESS','2026-12-11 13:30:00',NULL,NULL,NULL,NULL,'2026-12-11','America/Sao_Paulo','j1'),
      ('v0','c1','u1','p1','COMPLETED','2026-12-05 12:00:00','2026-12-05 13:00:00',-23.5516,-46.6334,15,'2026-12-05','America/Sao_Paulo','j0'),
      ('v2','c1','u1','p2','INCOMPLETE','2026-12-05 14:00:00','2026-12-05 14:20:00',-23.58,-46.66,60,'2026-12-05','America/Sao_Paulo','j0'),
      ('v4','c1','u2','p4','COMPLETED','2026-12-10 12:00:00','2026-12-10 13:00:00',-3.1192,-60.0219,20,'2026-12-10','America/Manaus',NULL),
      ('v5','c1','u1','p1','COMPLETED','2026-12-04 12:00:00','2026-12-04 13:00:00',NULL,NULL,NULL,'2026-12-04','America/Sao_Paulo','j0');
  `);
});

describe("posições ao vivo", () => {
  it("devolve só a Empresa, com Região e a Visita em andamento ligada ao PDV", async () => {
    const { rows, truncated } = await queryLiveLocations(ctx.d1, "c1", filters());
    expect(truncated).toBe(false);
    expect(rows.map((row) => row.username)).toEqual(["Ana Costa", "Bruno Lima"]);
    expect(rows[0]).toMatchObject({
      user_id: "u1", region_id: "r1", region_name: "São Paulo", region_time_zone: "America/Sao_Paulo", visit_id: "v1",
      pdv_id: "p1", pdv_name: "Loja Centro", pdv_clifor: "100", pdv_latitude: -23.5515, pdv_longitude: -46.6333,
    });
    expect(rows[1]).toMatchObject({ user_id: "u2", visit_id: null, pdv_id: null, pdv_name: null });
  });

  it("filtra por Promotor e por Região", async () => {
    expect((await queryLiveLocations(ctx.d1, "c1", filters({ promoterId: "u2" }))).rows.map((row) => row.user_id)).toEqual(["u2"]);
    expect((await queryLiveLocations(ctx.d1, "c1", filters({ regionId: "r1" }))).rows.map((row) => row.user_id)).toEqual(["u1"]);
    expect((await queryLiveLocations(ctx.d1, "c1", filters({ promoterId: "u2", regionId: "r1" }))).rows).toEqual([]);
  });

  it("não vaza Promotor de outra Empresa nem pelo id", async () => {
    expect((await queryLiveLocations(ctx.d1, "c1", filters({ promoterId: "u3" }))).rows).toEqual([]);
    expect((await queryLiveLocations(ctx.d1, "c2", filters())).rows.map((row) => row.user_id)).toEqual(["u3"]);
  });

  it("ignora Jornada encerrada e Promotor inativo", async () => {
    ctx.sqlite.exec("UPDATE journeys SET ended_at='2026-12-11 15:00:00',ended_latitude=-23.5,ended_longitude=-46.6 WHERE id='j2'");
    expect((await queryLiveLocations(ctx.d1, "c1", filters())).rows.map((row) => row.user_id)).toEqual(["u1"]);
    ctx.sqlite.exec("UPDATE users SET active=0 WHERE id='u1'");
    expect((await queryLiveLocations(ctx.d1, "c1", filters())).rows).toEqual([]);
  });

  it("limita as linhas e avisa que cortou", async () => {
    const result = await queryLiveLocations(ctx.d1, "c1", filters({ limit: 1 }));
    expect(result.rows).toHaveLength(1);
    expect(result.truncated).toBe(true);
  });
});

describe("histórico de evidências", () => {
  it("lista início e fim da Jornada e fim da Visita, da mais nova para a mais antiga", async () => {
    const { rows } = await queryGpsHistory(ctx.d1, "c1", filters());
    expect(rows.map((row) => row.id)).toEqual(["j2:start", "j1:start", "v4:end", "j0:end", "v2:end", "v0:end", "j0:start"]);
    expect(rows.map((row) => row.captured_at)).toEqual([...rows.map((row) => row.captured_at)].sort().reverse());
  });

  it("não traz Visita sem posição, nem Jornada em andamento como fim", async () => {
    const ids = (await queryGpsHistory(ctx.d1, "c1", filters())).rows.map((row) => row.id);
    expect(ids).not.toContain("v5:end");
    expect(ids).not.toContain("j1:end");
    expect(ids).not.toContain("v1:end");
  });

  it("identifica tipo do evento, PDV, coordenadas do PDV, Região e fuso", async () => {
    const { rows } = await queryGpsHistory(ctx.d1, "c1", filters());
    const visit = rows.find((row) => row.id === "v0:end");
    expect(visit).toMatchObject({
      event_type: "visit_end", event: "Fim da Visita", user_id: "u1", username: "Ana Costa", visit_id: "v0", visit_status: "COMPLETED",
      pdv_id: "p1", pdv_name: "Loja Centro", pdv_clifor: "100", pdv_latitude: -23.5515, pdv_longitude: -46.6333, latitude: -23.5516, accuracy: 15,
      region_id: "r1", region_name: "São Paulo", region_time_zone: "America/Sao_Paulo",
    });
    const manaus = rows.find((row) => row.id === "v4:end");
    expect(manaus).toMatchObject({ region_id: "r2", region_name: "Manaus", region_time_zone: "America/Manaus" });
    const start = rows.find((row) => row.id === "j1:start");
    expect(start).toMatchObject({ event_type: "journey_start", event: "Início da Jornada", pdv_id: null, visit_id: null, accuracy: 25 });
    expect(rows.find((row) => row.id === "j0:end")).toMatchObject({ event_type: "journey_end", event: "Fim da Jornada", captured_at: "2026-12-05 21:00:00" });
    expect(rows.find((row) => row.id === "v2:end")).toMatchObject({ pdv_id: "p2", pdv_latitude: null, pdv_longitude: null });
  });

  it("filtra por dia local, Promotor e Região", async () => {
    const ids = async (overrides: Partial<GpsFilters>) => (await queryGpsHistory(ctx.d1, "c1", filters(overrides))).rows.map((row) => row.id).sort();
    expect(await ids({ from: "2026-12-05", to: "2026-12-05" })).toEqual(["j0:end", "j0:start", "v0:end", "v2:end"]);
    expect(await ids({ from: "2026-12-10", to: "2026-12-10" })).toEqual(["v4:end"]);
    expect(await ids({ from: "2026-12-11", to: "2026-12-11", promoterId: "u2" })).toEqual(["j2:start"]);
    expect(await ids({ regionId: "r2" })).toEqual(["j2:start", "v4:end"]);
    expect(await ids({ from: "2026-12-12", to: "2026-12-20" })).toEqual([]);
  });

  it("usa a data de início quando a Visita antiga não tem local_date", async () => {
    ctx.sqlite.exec("UPDATE visits SET local_date=NULL WHERE id='v0'");
    const ids = (await queryGpsHistory(ctx.d1, "c1", filters({ from: "2026-12-05", to: "2026-12-05" }))).rows.map((row) => row.id);
    expect(ids).toContain("v0:end");
  });

  it("isola as Empresas", async () => {
    expect((await queryGpsHistory(ctx.d1, "c2", filters())).rows.map((row) => row.id)).toEqual(["j3:start"]);
    expect((await queryGpsHistory(ctx.d1, "c1", filters({ promoterId: "u3" }))).rows).toEqual([]);
  });

  it("respeita o limite e marca como cortado, mantendo as mais novas", async () => {
    const result = await queryGpsHistory(ctx.d1, "c1", filters({ limit: 2 }));
    expect(result.rows).toHaveLength(2);
    expect(result.truncated).toBe(true);
    expect(result.rows[0].captured_at >= result.rows[1].captured_at).toBe(true);
    expect(result.rows[0].id).toBe("j2:start");
  });
});

describe("registro de acesso", () => {
  it("monta e lê o contexto, identificando o Master da sessão de suporte", () => {
    expect(accessContext()).toBe("gps");
    expect(accessContext(null)).toBe("gps");
    expect(accessContext("m-123")).toBe("gps:suporte:m-123");
    expect(parseAccessContext("gps")).toEqual({ source: "gps", supportMasterId: null });
    expect(parseAccessContext("gps:suporte:m-123")).toEqual({ source: "gps", supportMasterId: "m-123" });
    expect(parseAccessContext(null)).toEqual({ source: "legacy", supportMasterId: null });
    expect(parseAccessContext("outra coisa")).toEqual({ source: "unknown", supportMasterId: null });
  });

  it("grava uma linha por Promotor devolvido e não repete no mesmo dia", async () => {
    expect(await recordLocationAccess(ctx.d1, { companyId: "c1", viewerId: "a1", subjectIds: ["u1", "u2", "u1"], context: "gps" })).toBe(2);
    expect(await recordLocationAccess(ctx.d1, { companyId: "c1", viewerId: "a1", subjectIds: ["u1", "u2"], context: "gps" })).toBe(0);
    const rows = ctx.sqlite.prepare("SELECT viewer_id,subject_id,context,company_id FROM location_access_log ORDER BY subject_id").all();
    expect(rows).toEqual([
      { viewer_id: "a1", subject_id: "u1", context: "gps", company_id: "c1" },
      { viewer_id: "a1", subject_id: "u2", context: "gps", company_id: "c1" },
    ]);
  });

  it("só registra os Promotores devolvidos: lista vazia não grava nada", async () => {
    expect(await recordLocationAccess(ctx.d1, { companyId: "c1", viewerId: "a1", subjectIds: [], context: "gps" })).toBe(0);
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM location_access_log").get()).toEqual({ n: 0 });
  });

  it("grava de novo no dia seguinte e separa o suporte do Admin", async () => {
    ctx.sqlite.exec("INSERT INTO location_access_log(id,company_id,viewer_id,subject_id,context,accessed_at) VALUES ('ontem','c1','a1','u1','gps',datetime('now','-1 day'))");
    expect(await recordLocationAccess(ctx.d1, { companyId: "c1", viewerId: "a1", subjectIds: ["u1"], context: "gps" })).toBe(1);
    expect(await recordLocationAccess(ctx.d1, { companyId: "c1", viewerId: "a1", subjectIds: ["u1"], context: accessContext("m-1") })).toBe(1);
    expect(await recordLocationAccess(ctx.d1, { companyId: "c1", viewerId: "a1", subjectIds: ["u1"], context: accessContext("m-2") })).toBe(1);
    expect(await recordLocationAccess(ctx.d1, { companyId: "c1", viewerId: "a1", subjectIds: ["u1"], context: accessContext("m-1") })).toBe(0);
    const contexts = ctx.sqlite.prepare("SELECT context FROM location_access_log ORDER BY context").all().map((row) => (row as { context: string }).context);
    expect(contexts).toEqual(["gps", "gps", "gps:suporte:m-1", "gps:suporte:m-2"]);
  });

  it("mantém o INSERT antigo (sem contexto) funcionando, mesmo repetido", () => {
    const insert = "INSERT INTO location_access_log (id,company_id,viewer_id,subject_id) VALUES (lower(hex(randomblob(16))),'c1','a1','u1')";
    ctx.sqlite.exec(insert);
    ctx.sqlite.exec(insert);
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM location_access_log WHERE context IS NULL").get()).toEqual({ n: 2 });
  });

  it("lista da mais nova para a mais antiga, com nomes e paginação, só da Empresa", async () => {
    ctx.sqlite.exec(`INSERT INTO location_access_log(id,company_id,viewer_id,subject_id,context,accessed_at) VALUES
      ('l1','c1','a1','u1','gps','2026-12-10 10:00:00'),('l2','c1','a1','u2','gps:suporte:m-1','2026-12-11 10:00:00'),
      ('l3','c1','a1','u1',NULL,'2026-12-09 10:00:00'),('l4','c2','a2','u3','gps','2026-12-12 10:00:00')`);
    const first = await listLocationAccess(ctx.d1, "c1", { page: 1, pageSize: 2 });
    expect(first.items.map((item) => item.id)).toEqual(["l2", "l1"]);
    expect(first.hasMore).toBe(true);
    expect(first.items[0]).toMatchObject({ viewer_name: "Admin Um", subject_name: "Bruno Lima", context: "gps:suporte:m-1" });
    const second = await listLocationAccess(ctx.d1, "c1", { page: 2, pageSize: 2 });
    expect(second.items.map((item) => item.id)).toEqual(["l3"]);
    expect(second.hasMore).toBe(false);
    expect(second.items[0].context).toBeNull();
  });
});

describe("retenção de 12 meses", () => {
  beforeEach(() => {
    ctx.sqlite.exec(`
      INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at,started_latitude,started_longitude,started_accuracy,ended_at,ended_latitude,ended_longitude,ended_accuracy)
        VALUES ('jold','c1','u1','r1','2024-01-05','America/Sao_Paulo','2024-01-05 11:00:00',-23.5,-46.6,10,'2024-01-05 20:00:00',-23.6,-46.7,12);
      INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,start_latitude,start_longitude,start_accuracy,end_latitude,end_longitude,end_accuracy,local_date,time_zone,journey_id)
        VALUES ('vold','c1','u1','p1','COMPLETED','2024-01-05 12:00:00','2024-01-05 13:00:00',-23.5,-46.6,9,-23.5,-46.6,9,'2024-01-05','America/Sao_Paulo','jold');
      INSERT INTO location_access_log(id,company_id,viewer_id,subject_id,context,accessed_at) VALUES
        ('old1','c1','a1','u1','gps','2024-01-05 10:00:00'),('old2','c1','a1','u2','gps','2024-01-06 10:00:00'),('recent','c1','a1','u1','gps',datetime('now','-1 day')),
        ('other','c2','a2','u3','gps','2024-01-05 10:00:00');
    `);
  });

  it("zera coordenadas e precisão vencidas, apaga o registro vencido e preserva o resto", async () => {
    const result = await purgeExpiredLocationData(ctx.d1, "c1");
    expect(result).toEqual({ journeys: 1, visits: 1, accessLog: 2 });
    expect(ctx.sqlite.prepare("SELECT started_latitude,started_longitude,started_accuracy,ended_latitude,ended_longitude,ended_accuracy,ended_at FROM journeys WHERE id='jold'").get())
      .toEqual({ started_latitude: null, started_longitude: null, started_accuracy: null, ended_latitude: null, ended_longitude: null, ended_accuracy: null, ended_at: "2024-01-05 20:00:00" });
    expect(ctx.sqlite.prepare("SELECT start_latitude,end_latitude,end_accuracy,status FROM visits WHERE id='vold'").get()).toEqual({ start_latitude: null, end_latitude: null, end_accuracy: null, status: "COMPLETED" });
    expect(ctx.sqlite.prepare("SELECT started_latitude FROM journeys WHERE id='j1'").get()).toEqual({ started_latitude: -23.55 });
    expect(ctx.sqlite.prepare("SELECT end_latitude FROM visits WHERE id='v0'").get()).toEqual({ end_latitude: -23.5516 });
    const logs = ctx.sqlite.prepare("SELECT id FROM location_access_log ORDER BY id").all().map((row) => (row as { id: string }).id);
    expect(logs).toEqual(["other", "recent"]);
  });

  it("não mexe em outra Empresa e é idempotente", async () => {
    await purgeExpiredLocationData(ctx.d1, "c2");
    expect(ctx.sqlite.prepare("SELECT started_latitude FROM journeys WHERE id='jold'").get()).toEqual({ started_latitude: -23.5 });
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM location_access_log WHERE company_id='c1'").get()).toEqual({ n: 3 });
    await purgeExpiredLocationData(ctx.d1, "c1");
    expect(await purgeExpiredLocationData(ctx.d1, "c1")).toEqual({ journeys: 0, visits: 0, accessLog: 0 });
  });

  it("é limitada a um lote por chamada", async () => {
    const first = await purgeExpiredLocationData(ctx.d1, "c1", 1);
    expect(first.accessLog).toBe(1);
    const second = await purgeExpiredLocationData(ctx.d1, "c1", 1);
    expect(second.accessLog).toBe(1);
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM location_access_log WHERE company_id='c1'").get()).toEqual({ n: 1 });
  });
});
