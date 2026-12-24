import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany } from "./import-harness";

/**
 * Parâmetros de combustível do Planejador de Rotas (ticket 32; spec agentes-planejador-de-rotas, ficha 01), pelo Worker real.
 * Um preço do litro e um consumo médio por Empresa; só o Admin lê e grava; sem chave do Master; nada de salário nem hora.
 */
let h: AppHarness;
let admin: TestUser;
let otherAdmin: TestUser;
let third: TestUser;
let supervisor: TestUser;
let diretoria: TestUser;
let promoter: TestUser;

const URL = "/api/route-planner/settings";
const read = (user: TestUser | null = admin) => h.request(URL, { token: user?.token });
const save = (body: unknown, user: TestUser | null = admin) => h.request(URL, { method: "PUT", token: user?.token, body });
const stored = () => h.company.sqlite.prepare("SELECT * FROM route_cost_settings WHERE company_id='c1'").all() as Array<Record<string, any>>;
const VALID = { fuelPriceCents: 619, kmPerLiterTenths: 115 };

beforeEach(() => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  admin = h.addUser({ id: "adm", role: "admin", username: "Admin Um" });
  otherAdmin = h.addUser({ id: "adm2", role: "admin", username: "Admin Dois" });
  third = h.addUser({ role: "admin_terceiro", username: "Admin Terceiro" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1" });
  diretoria = h.addUser({ role: "diretoria", username: "Diretoria Um" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Um" });
});

describe("leitura", () => {
  it("sem cadastro, devolve settings nulo e diz que o Admin pode editar", async () => {
    const response = await read();
    expect(response.status).toBe(200);
    expect(response.json).toEqual({ settings: null, canEdit: true, updatedAt: null, updatedBy: null });
  });
  it("depois de gravar, devolve os valores, quando e por quem (nome de quem gravou)", async () => {
    expect((await save(VALID)).status).toBe(200);
    const response = await read();
    expect(response.json.settings).toEqual(VALID);
    expect(response.json.updatedBy).toBe("Admin Um");
    expect(response.json.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}/);
  });
});

describe("gravação", () => {
  it("grava uma linha por Empresa; a segunda gravação atualiza e guarda o novo autor", async () => {
    expect((await save(VALID)).status).toBe(200);
    expect((await save({ fuelPriceCents: 650, kmPerLiterTenths: 120 }, otherAdmin)).status).toBe(200);
    const rows = stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ company_id: "c1", fuel_price_cents: 650, km_per_liter_tenths: 120, updated_by: "adm2" });
    expect((await read()).json.updatedBy).toBe("Admin Dois");
  });
  it("devolve os valores gravados na resposta do PUT", async () => {
    const response = await save(VALID);
    expect(response.json).toMatchObject({ ok: true, settings: VALID });
  });
  it("valores inválidos voltam 400 em português e não gravam nada", async () => {
    for (const body of [{ fuelPriceCents: 0, kmPerLiterTenths: 115 }, { fuelPriceCents: 619, kmPerLiterTenths: 9 }, { fuelPriceCents: 6.19, kmPerLiterTenths: 115 }, { fuelPriceCents: "619", kmPerLiterTenths: 115 }, { fuelPriceCents: 619 }, {}]) {
      const response = await save(body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(typeof response.json.error).toBe("string");
    }
    expect(stored()).toHaveLength(0);
  });
  it("corpo que não é objeto JSON volta 400", async () => {
    const response = await h.request(URL, { method: "PUT", token: admin.token, body: "isso não é objeto" });
    expect(response.status).toBe(400);
    expect(stored()).toHaveLength(0);
  });
  it("não guarda campo de salário nem de hora, mesmo que venha no corpo (ADR 0007)", async () => {
    await save({ ...VALID, salary: 3000, hourlyCost: 20 });
    const columns = Object.keys(stored()[0]);
    expect(columns.sort()).toEqual(["company_id", "fuel_price_cents", "km_per_liter_tenths", "updated_at", "updated_by"]);
  });
});

describe("permissões", () => {
  it("só o perfil admin lê e grava: Admin terceiro, Supervisor, Diretoria e Promotor são recusados", async () => {
    for (const user of [third, supervisor, diretoria, promoter]) {
      expect((await read(user)).status, `GET ${user.username}`).toBe(403);
      expect((await save(VALID, user)).status, `PUT ${user.username}`).toBe(403);
    }
    expect(stored()).toHaveLength(0);
  });
  it("visitante sem sessão recebe 401", async () => {
    expect((await read(null)).status).toBe(401);
    expect((await save(VALID, null)).status).toBe(401);
  });
  it("não depende de chave do Master: Empresa sem nenhuma linha de chave grava normalmente", async () => {
    expect(h.company.sqlite.prepare("SELECT COUNT(*) n FROM company_switches").get()).toEqual({ n: 0 });
    expect((await save(VALID)).status).toBe(200);
  });
});

describe("isolamento entre Empresas", () => {
  it("o Admin de uma Empresa não vê nem altera os parâmetros da outra", async () => {
    const other = addSecondCompany(h, "c2");
    other.db.sqlite.prepare("INSERT INTO route_cost_settings(company_id,fuel_price_cents,km_per_liter_tenths,updated_by) VALUES ('c2',700,80,?)").run(other.userId);
    expect((await read()).json.settings).toBeNull();
    expect((await save(VALID)).status).toBe(200);
    const otherView = await h.request(URL, { token: other.token });
    expect(otherView.json.settings).toEqual({ fuelPriceCents: 700, kmPerLiterTenths: 80 });
    const otherSave = await h.request(URL, { method: "PUT", token: other.token, body: { fuelPriceCents: 710, kmPerLiterTenths: 85 } });
    expect(otherSave.status).toBe(200);
    expect((await read()).json.settings).toEqual(VALID);
    expect(stored()).toHaveLength(1);
  });
});
