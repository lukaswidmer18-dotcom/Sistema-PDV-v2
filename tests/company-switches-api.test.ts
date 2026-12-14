import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

/**
 * Chaves por Empresa (Localização, Mapa de terceiro, Início e fim da Jornada, mais o Almoço), pelo Worker real:
 * valores padrão, só o Master muda, trilha na auditoria, efeito de cada chave no servidor e isolamento entre Empresas.
 */
let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let promoter: TestUser;
let master: string;

const position = { latitude: -23.56, longitude: -46.64, accuracy: 20 };
const company = (sql: string, ...params: string[]) => h.company.sqlite.prepare(sql).all(...params) as Array<Record<string, any>>;
const setSwitch = (key: string, enabled: unknown, token: string | undefined = master, companyId = "c1") =>
  h.request(`/api/master/companies/${companyId}/switches/${key}`, { method: "PUT", masterToken: token, body: { enabled } });
const openJourney = (user = promoter) => h.request("/api/journeys", { method: "POST", token: user.token, body: position });

beforeEach(() => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  admin = h.addUser({ role: "admin" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Chaves" });
  master = h.addMasterSession();
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1','c1','Loja Um','1','r1')`);
});

describe("valores padrão e quem lê", () => {
  it("Empresa nova: Almoço desligado e as outras três chaves ligadas", async () => {
    expect(company("SELECT * FROM company_switches")).toEqual([]);
    for (const user of [admin, supervisor, promoter]) {
      const read = await h.request("/api/company/switches", { token: user.token });
      expect(read.status).toBe(200);
      expect(read.json.switches).toEqual({ lunch: false, location: true, thirdPartyMap: true, journeyTimes: true });
    }
  });

  it("sem sessão não lê", async () => {
    expect((await h.request("/api/company/switches")).status).toBe(401);
  });

  it("o Master lê as quatro chaves com rótulo e padrão", async () => {
    const read = await h.request("/api/master/companies/c1/switches", { masterToken: master });
    expect(read.status).toBe(200);
    expect(read.json.switches.map((entry: { key: string; enabled: boolean; defaultEnabled: boolean }) => [entry.key, entry.enabled, entry.defaultEnabled])).toEqual([
      ["lunch", false, false], ["location", true, true], ["third_party_map", true, true], ["journey_times", true, true],
    ]);
    expect(read.json.switches[1].label).toBe("Localização (GPS)");
  });
});

describe("só o Master muda, e a trilha guarda o que mudou", () => {
  it.each(["location", "third_party_map", "journey_times"] as const)("o Master desliga e religa %s, com trilha", async (key) => {
    expect((await setSwitch(key, false)).json).toEqual({ key, enabled: false, changed: true });
    expect(company("SELECT switch_key,enabled,updated_by FROM company_switches")).toEqual([{ switch_key: key, enabled: 0, updated_by: expect.any(String) }]);
    expect((await setSwitch(key, false)).json.changed).toBe(false);
    expect((await setSwitch(key, true)).json).toEqual({ key, enabled: true, changed: true });
    const audit = h.control.sqlite.prepare("SELECT action,detail FROM master_audit_log WHERE action LIKE 'company.switch.%' ORDER BY rowid").all() as Array<Record<string, string>>;
    expect(audit.map((entry) => entry.action)).toEqual([`company.switch.${key}.disable`, `company.switch.${key}.disable`, `company.switch.${key}.enable`]);
    expect(audit[0].detail).toMatch(/desligado/);
  });

  it("o Almoço passa pela mesma rota e mantém a trilha company.lunch.*", async () => {
    expect((await setSwitch("lunch", true)).json).toEqual({ key: "lunch", enabled: true, changed: true });
    expect(company("SELECT enabled FROM lunch_settings")).toEqual([{ enabled: 1 }]);
    const audit = h.control.sqlite.prepare("SELECT action FROM master_audit_log WHERE action LIKE 'company.lunch.%'").all();
    expect(audit).toEqual([{ action: "company.lunch.enable" }]);
    const read = await h.request("/api/company/switches", { token: admin.token });
    expect(read.json.switches.lunch).toBe(true);
  });

  it("Admin, Supervisor e Promotor não escrevem (403) e sem Master não muda (401)", async () => {
    for (const user of [admin, supervisor, promoter]) {
      for (const method of ["PUT", "PATCH", "POST", "DELETE"]) {
        expect((await h.request("/api/company/switches", { method, token: user.token, body: { location: false } })).status, `${method} ${user.role}`).toBe(403);
        expect((await h.request("/api/company/switches/location", { method, token: user.token, body: { enabled: false } })).status).toBe(403);
      }
    }
    expect((await h.request("/api/master/companies/c1/switches/location", { method: "PUT", body: { enabled: false } })).status).toBe(401);
    expect((await h.request("/api/master/companies/c1/switches")).status).toBe(401);
    expect(company("SELECT * FROM company_switches")).toEqual([]);
  });

  it("chave desconhecida, valor inválido e Empresa que não existe são recusados", async () => {
    expect((await setSwitch("gps_secreto", false)).status).toBe(404);
    for (const value of ["false", 0, null, undefined]) expect((await setSwitch("location", value)).status).toBe(400);
    expect((await setSwitch("location", false, master, "nao-existe")).status).toBe(404);
  });

  it("cada Empresa tem as suas chaves", async () => {
    await setSwitch("location", false);
    const other = createAppHarness("c2");
    const otherAdmin = other.addUser({ role: "admin" });
    expect((await other.request("/api/company/switches", { token: otherAdmin.token })).json.switches.location).toBe(true);
    expect((await h.request("/api/company/switches", { token: admin.token })).json.switches.location).toBe(false);
  });

  it("a tabela só aceita as três chaves conhecidas", () => {
    const insert = (key: string) => h.company.sqlite.prepare("INSERT INTO company_switches(company_id,switch_key,enabled) VALUES ('c1',?,1)").run(key);
    expect(() => insert("location")).not.toThrow();
    expect(() => insert("gps_secreto")).toThrow();
  });
});

describe("Localização desligada", () => {
  it("ligada (padrão): a posição enviada fica gravada", async () => {
    h.acceptTerm(promoter.id);
    const opened = await openJourney();
    expect(opened.status).toBe(201);
    expect(company("SELECT started_latitude FROM journeys")[0].started_latitude).toBe(position.latitude);
    expect((await h.request("/api/journeys/current", { token: promoter.token })).json.locationEnabled).toBe(true);
  });

  it("desligada: a Jornada abre e encerra sem gravar coordenada, mesmo que o app mande", async () => {
    h.acceptTerm(promoter.id);
    await setSwitch("location", false);
    const opened = await openJourney();
    expect(opened.status).toBe(201);
    const journeyId = opened.json.journey.id as string;
    const finished = await h.request(`/api/journeys/${journeyId}/finish`, { method: "PATCH", token: promoter.token, body: position });
    expect(finished.status).toBe(200);
    expect(company("SELECT started_latitude,started_longitude,started_accuracy,ended_latitude,ended_longitude,ended_accuracy FROM journeys")).toEqual([
      { started_latitude: null, started_longitude: null, started_accuracy: null, ended_latitude: null, ended_longitude: null, ended_accuracy: null },
    ]);
  });

  it("desligada: o envio de posição é recusado com 409 location_disabled e nada entra em Ao vivo", async () => {
    h.acceptTerm(promoter.id);
    const journeyId = (await openJourney()).json.journey.id as string;
    await setSwitch("location", false);
    const refused = await h.request("/api/journeys/location", { method: "POST", token: promoter.token, body: { journeyId, ...position } });
    expect(refused.status).toBe(409);
    expect(refused.json.code).toBe("location_disabled");
    expect(company("SELECT * FROM live_locations")).toEqual([]);
    expect((await h.request("/api/journeys/current", { token: promoter.token })).json.locationEnabled).toBe(false);
  });

  it("desligada: o Termo de ciência continua sendo exigido para abrir a Jornada", async () => {
    await setSwitch("location", false);
    const unsigned = h.addUser({ role: "promotor", regionId: "r1", username: "Sem Termo", acceptedTerm: false });
    const refused = await openJourney(unsigned);
    expect(refused.status).toBe(403);
    expect(refused.json.code).toBe("consent_term_required");
  });

  it("desligada: Ao vivo e Histórico voltam vazios, sem consultar nem auditar, e o Admin é avisado", async () => {
    h.acceptTerm(promoter.id);
    const journeyId = (await openJourney()).json.journey.id as string;
    await h.request("/api/journeys/location", { method: "POST", token: promoter.token, body: { journeyId, ...position } });
    expect((await h.request("/api/gps/live", { token: admin.token })).json.locations).toHaveLength(1);
    const accessBefore = company("SELECT COUNT(*) AS n FROM location_access_log")[0].n;
    await setSwitch("location", false);
    const live = await h.request("/api/gps/live", { token: admin.token });
    expect(live.status).toBe(200);
    expect(live.json).toMatchObject({ locations: [], truncated: false, disabled: true });
    const history = await h.request("/api/gps/history", { token: admin.token });
    expect(history.json).toMatchObject({ locations: [], disabled: true });
    expect(company("SELECT COUNT(*) AS n FROM location_access_log")[0].n).toBe(accessBefore);
  });

  it("desligada: a lista de Visitas deixa de mostrar coordenadas, mesmo as já guardadas", async () => {
    h.acceptTerm(promoter.id);
    await openJourney();
    h.company.sqlite.exec(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,start_latitude,start_longitude,start_accuracy)
      VALUES ('v1','c1','${promoter.id}','p1','COMPLETED',datetime('now'),-23.5,-46.6,10)`);
    const before = await h.request("/api/visits", { token: promoter.token });
    expect(JSON.stringify(before.json)).toContain("start_latitude");
    await setSwitch("location", false);
    const after = await h.request("/api/visits", { token: promoter.token });
    expect(after.status).toBe(200);
    expect(JSON.stringify(after.json)).not.toContain("start_latitude");
    expect(company("SELECT start_latitude FROM visits")[0].start_latitude).toBe(-23.5);
  });
});

describe("Início e fim da Jornada no painel", () => {
  async function seedDay() {
    h.acceptTerm(promoter.id);
    const journeyId = (await openJourney()).json.journey.id as string;
    await h.request("/api/journeys/location", { method: "POST", token: promoter.token, body: { journeyId, ...position } });
    await h.request(`/api/journeys/${journeyId}/finish`, { method: "PATCH", token: promoter.token, body: position });
    return journeyId;
  }
  const historyTypes = async () => ((await h.request("/api/gps/history", { token: admin.token })).json.locations as Array<{ event_type: string }>).map((row) => row.event_type);

  it("ligada (padrão): o histórico traz início e fim da Jornada", async () => {
    await seedDay();
    expect(await historyTypes()).toEqual(expect.arrayContaining(["journey_start", "journey_end"]));
  });

  it("desligada: o histórico não traz início nem fim da Jornada, e o registro continua no banco", async () => {
    await seedDay();
    await setSwitch("journey_times", false);
    expect(await historyTypes()).not.toEqual(expect.arrayContaining(["journey_start"]));
    expect((await historyTypes()).filter((type) => type.startsWith("journey_"))).toEqual([]);
    expect(company("SELECT started_at,ended_at FROM journeys")[0].started_at).toBeTruthy();
  });

  it("desligada: o Ao vivo não informa a hora em que a Jornada começou", async () => {
    h.acceptTerm(promoter.id);
    const journeyId = (await openJourney()).json.journey.id as string;
    await h.request("/api/journeys/location", { method: "POST", token: promoter.token, body: { journeyId, ...position } });
    expect((await h.request("/api/gps/live", { token: admin.token })).json.locations[0].journey_started_at).toBeTruthy();
    await setSwitch("journey_times", false);
    const live = await h.request("/api/gps/live", { token: admin.token });
    expect(live.json.locations).toHaveLength(1);
    expect(live.json.locations[0].journey_started_at).toBeNull();
  });
});
