import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, hashPasswordForTest, hashTokenForTest, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany, importClient, table } from "./import-harness";

/**
 * Quem monta Rotas (ticket 05, decisão de 22/12/2026), pelo Worker real: o Admin da casa decide se o Admin terceiro monta, edita e apaga Rotas.
 * Padrão bloqueado; só o Admin da casa muda; o bloqueio vale em todas as portas que alteram Rota; ver Rotas continua aberto.
 */
let h: AppHarness;
let admin: TestUser;
let third: TestUser;
let supervisor: TestUser;
let promoter: TestUser;

const BLOCKED_CODE = "route_building_blocked";
const day = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + offset * 86_400_000));
const rows = (sql: string, ...params: Array<string | number>) => h.company.sqlite.prepare(sql).all(...params) as Array<Record<string, any>>;
const readPolicy = (user: TestUser | null = admin) => h.request("/api/company/route-builder-policy", { token: user?.token });
const setPolicy = (enabled: unknown, user: TestUser | null = admin) => h.request("/api/company/route-builder-policy", { method: "PUT", token: user?.token, body: { enabled } });
const createRoute = (user: TestUser, date = day(2)) => h.request("/api/routes", { method: "POST", token: user.token, body: { promoterId: promoter.id, routeDate: date, pdvIds: ["p1"] } });

beforeEach(() => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  admin = h.addUser({ role: "admin" });
  third = h.addUser({ role: "admin_terceiro", username: "Admin Terceiro" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Política" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1','c1','Loja Um','1','r1'),('p2','c1','Loja Dois','2','r1')`);
});

describe("a política", () => {
  it("nasce bloqueada e o Admin e o Admin terceiro a leem, cada um com o que pode fazer", async () => {
    const asAdmin = await readPolicy(admin);
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.json).toEqual({ thirdPartyAdminCanBuild: false, canEdit: true, canBuild: true });
    const asThird = await readPolicy(third);
    expect(asThird.json).toEqual({ thirdPartyAdminCanBuild: false, canEdit: false, canBuild: false });
  });

  it("Supervisor, Promotor e visitante não leem nem mudam", async () => {
    for (const user of [supervisor, promoter]) {
      expect((await readPolicy(user)).status).toBe(403);
      expect((await setPolicy(true, user)).status).toBe(403);
    }
    expect((await readPolicy(null)).status).toBe(401);
    expect((await setPolicy(true, null)).status).toBe(401);
  });

  it("só o Admin da casa muda; o Admin terceiro não se libera sozinho", async () => {
    const refused = await setPolicy(true, third);
    expect(refused.status).toBe(403);
    expect(refused.json.error).toContain("Admin da Empresa");
    expect(rows("SELECT * FROM company_policies")).toEqual([]);

    const changed = await setPolicy(true, admin);
    expect(changed.status).toBe(200);
    expect(changed.json).toEqual({ thirdPartyAdminCanBuild: true, changed: true });
    expect(rows("SELECT policy_key,enabled,updated_by FROM company_policies")).toEqual([{ policy_key: "third_party_admin_routes", enabled: 1, updated_by: admin.id }]);
    expect((await readPolicy(third)).json).toEqual({ thirdPartyAdminCanBuild: true, canEdit: false, canBuild: true });
    expect((await setPolicy(true, admin)).json.changed).toBe(false);
    expect((await setPolicy(false, admin)).json).toEqual({ thirdPartyAdminCanBuild: false, changed: true });
  });

  it("recusa valor que não é verdadeiro ou falso", async () => {
    for (const bad of ["sim", 1, null, undefined]) expect((await setPolicy(bad)).status).toBe(400);
    expect(rows("SELECT * FROM company_policies")).toEqual([]);
  });

  it("vale só para a própria Empresa", async () => {
    const other = addSecondCompany(h);
    expect((await setPolicy(true, admin)).status).toBe(200);
    const read = await h.request("/api/company/route-builder-policy", { token: other.token });
    expect(read.json.thirdPartyAdminCanBuild).toBe(false);
  });

  it("liberar na Empresa A não libera o Admin terceiro da Empresa B", async () => {
    const other = addSecondCompany(h);
    const hash = hashPasswordForTest("Senha-Forte-123");
    other.db.sqlite.prepare("INSERT INTO regions(id,company_id,name,time_zone) VALUES ('r-c2','c2','Região C2','America/Sao_Paulo')").run();
    other.db.sqlite.prepare("INSERT INTO users(id,company_id,username,username_key,role,password_hash) VALUES ('third-c2','c2','Terceiro C2','terceiro c2','admin_terceiro',?)").run(hash);
    other.db.sqlite.prepare("INSERT INTO users(id,company_id,username,username_key,role,region_id,password_hash) VALUES ('promo-c2','c2','Promotor C2','promotor c2','promotor','r-c2',?)").run(hash);
    other.db.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p-c2','c2','Loja C2','9','r-c2')").run();
    h.control.sqlite.prepare("INSERT INTO auth_users(id,company_id,username,username_key,role,password_hash) VALUES ('third-c2','c2','Terceiro C2','terceiro c2','admin_terceiro',?)").run(hash);
    h.control.sqlite.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES ('s-third-c2','third-c2',?,datetime('now','+8 hours'))").run(hashTokenForTest("token-third-c2"));

    expect((await setPolicy(true, admin)).status).toBe(200);
    expect((await createRoute(third)).status).toBe(201);

    const refused = await h.request("/api/routes", { method: "POST", token: "token-third-c2", body: { promoterId: "promo-c2", routeDate: day(2), pdvIds: ["p-c2"] } });
    expect(refused.status).toBe(403);
    expect(refused.json.code).toBe(BLOCKED_CODE);
    expect(other.db.sqlite.prepare("SELECT COUNT(*) AS n FROM routes").get()).toEqual({ n: 0 });
  });
});

describe("com a política bloqueada", () => {
  it("o Admin da casa monta Rota como sempre", async () => {
    expect((await createRoute(admin)).status).toBe(201);
  });

  it("o Admin terceiro não cria Rota e nada é gravado", async () => {
    const refused = await createRoute(third);
    expect(refused.status).toBe(403);
    expect(refused.json.code).toBe(BLOCKED_CODE);
    expect(refused.json.error).toContain("Admin terceiro");
    expect(rows("SELECT id FROM routes")).toEqual([]);
  });

  it("o Admin terceiro não edita, apaga, copia, repete, marca folga nem pede sugestão", async () => {
    const created = await createRoute(admin, day(2));
    const routeId = created.json.id as string;
    const attempts = [
      h.request(`/api/routes/${routeId}/stops`, { method: "PUT", token: third.token, body: { pdvIds: ["p2"] } }),
      h.request(`/api/routes/${routeId}`, { method: "DELETE", token: third.token, body: { confirm: true, reason: "Promotor de atestado, Rota refeita" } }),
      h.request(`/api/routes/${routeId}/deletion-impact`, { token: third.token }),
      h.request("/api/routes/copy", { method: "POST", token: third.token, body: { promoterId: promoter.id, startDate: day(2), targetStartDates: [day(3)] } }),
      h.request(`/api/repetitions/${promoter.id}`, { method: "PUT", token: third.token, body: { cycleWeeks: 1, startDate: day(1), grid: [[["p1"], [], [], [], [], [], []]] } }),
      h.request(`/api/repetitions/${promoter.id}/copy`, { method: "POST", token: third.token, body: { toPromoterId: promoter.id } }),
      h.request(`/api/routes/${routeId}/back-to-repetition`, { method: "POST", token: third.token, body: {} }),
      h.request("/api/day-offs/preview", { method: "POST", token: third.token, body: { scope: "promoter", promoterId: promoter.id, startDate: day(5) } }),
      h.request("/api/day-offs", { method: "POST", token: third.token, body: { confirm: true, scope: "promoter", promoterId: promoter.id, startDate: day(5) } }),
      h.request("/api/day-offs/00000000-0000-4000-8000-000000000000", { method: "DELETE", token: third.token }),
      h.request("/api/frequency/suggestions", { token: third.token, query: { promoterId: promoter.id, date: day(2) } }),
    ];
    for (const response of await Promise.all(attempts)) {
      expect(response.status).toBe(403);
      expect(response.json.code).toBe(BLOCKED_CODE);
    }
    expect(rows("SELECT route_id,pdv_id FROM route_stops WHERE removed_at IS NULL")).toEqual([{ route_id: routeId, pdv_id: "p1" }]);
    expect(rows("SELECT deleted_at FROM routes WHERE id=?", routeId)[0].deleted_at).toBeNull();
    expect(rows("SELECT id FROM route_day_offs")).toEqual([]);
  });

  it("a planilha de Rotas segue a mesma regra; as outras planilhas do Admin terceiro não mudam", async () => {
    const routesFile = table(["Promotor", "Data", "Clifor"], ["Promotor Política", day(3), "1"]);
    const regionsFile = table(["Nome"], ["Região Nova"]);
    const refused = await importClient(h, third.token).preview("routes", routesFile);
    expect(refused.status).toBe(403);
    expect(refused.json.code).toBe(BLOCKED_CODE);
    expect((await importClient(h, third.token).commit("routes", routesFile)).status).toBe(403);
    expect((await importClient(h, third.token).preview("regions", regionsFile)).status).toBe(200);
    expect((await importClient(h, admin.token).preview("routes", routesFile)).status).toBe(200);
  });

  it("o Admin terceiro continua vendo as Rotas e o histórico", async () => {
    const routeId = (await createRoute(admin)).json.id as string;
    expect((await h.request("/api/routes", { token: third.token, query: { date: day(2) } })).status).toBe(200);
    expect((await h.request(`/api/routes/${routeId}/revisions`, { token: third.token })).status).toBe(200);
  });

  it("Supervisor e Promotor seguem com 403 de sempre, sem o código do bloqueio", async () => {
    for (const user of [supervisor, promoter]) {
      const refused = await createRoute(user);
      expect(refused.status).toBe(403);
      expect(refused.json.code).toBeUndefined();
    }
  });
});

describe("com a política liberada", () => {
  beforeEach(async () => {
    expect((await setPolicy(true)).status).toBe(200);
  });

  it("o Admin terceiro cria, edita, copia e apaga Rota", async () => {
    const created = await createRoute(third, day(2));
    expect(created.status).toBe(201);
    const routeId = created.json.id as string;
    expect(rows("SELECT created_by FROM routes WHERE id=?", routeId)[0].created_by).toBe(third.id);
    expect((await h.request(`/api/routes/${routeId}/stops`, { method: "PUT", token: third.token, body: { pdvIds: ["p2"] } })).status).toBe(200);
    expect((await h.request(`/api/routes/${routeId}/deletion-impact`, { token: third.token })).status).toBe(200);
    expect((await h.request(`/api/routes/${routeId}`, { method: "DELETE", token: third.token, body: { confirm: true, reason: "Promotor de atestado, Rota refeita" } })).status).toBe(200);
  });

  it("a planilha de Rotas abre para o Admin terceiro", async () => {
    const routesFile = table(["Promotor", "Data", "Clifor"], ["Promotor Política", day(3), "1"]);
    expect((await importClient(h, third.token).preview("routes", routesFile)).status).toBe(200);
  });

  it("bloquear de novo vale na hora, e não apaga o que o terceiro já montou", async () => {
    const routeId = (await createRoute(third, day(2))).json.id as string;
    expect((await setPolicy(false)).status).toBe(200);
    const refused = await h.request(`/api/routes/${routeId}/stops`, { method: "PUT", token: third.token, body: { pdvIds: ["p2"] } });
    expect(refused.status).toBe(403);
    expect(refused.json.code).toBe(BLOCKED_CODE);
    expect(rows("SELECT id FROM routes WHERE id=?", routeId)).toHaveLength(1);
  });
});
