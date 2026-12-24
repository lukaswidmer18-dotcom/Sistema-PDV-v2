import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany } from "./import-harness";

/**
 * Transporte do Promotor (ticket 32, decisão 15; spec agentes-planejador-de-rotas, ficha 08), pelo Worker real.
 * Só o Admin lê e grava; um meio de transporte por Promotor; só da própria Empresa; nada de salário nem hora; sem comparação entre Promotores.
 */
let h: AppHarness;
let admin: TestUser;
let third: TestUser;
let supervisor: TestUser;
let diretoria: TestUser;
let promoter: TestUser;
let other: TestUser;

const LIST = "/api/route-planner/promoters/transport";
const one = (id: string) => `/api/route-planner/promoters/${id}/transport`;
const list = (user: TestUser | null = admin) => h.request(LIST, { token: user?.token });
const read = (id: string, user: TestUser | null = admin) => h.request(one(id), { token: user?.token });
const save = (id: string, body: unknown, user: TestUser | null = admin) => h.request(one(id), { method: "PUT", token: user?.token, body });
const stored = () => h.company.sqlite.prepare("SELECT * FROM promoter_transport WHERE company_id='c1' ORDER BY user_id").all() as Array<Record<string, any>>;

const CAR = { mode: "carro", fuelType: "gasolina", kmPerLiterTenths: 115, fuelPriceCents: 619 };
const MOTO = { mode: "moto", fuelType: "etanol", kmPerLiterTenths: 300, fuelPriceCents: 449 };
const BUS = { mode: "transporte_publico", fareCents: 550 };

beforeEach(() => {
  h = createAppHarness("c1");
  h.addRegion("r1", "Sul");
  h.addRegion("r2", "Norte");
  admin = h.addUser({ id: "adm", role: "admin", username: "Admin Um" });
  third = h.addUser({ role: "admin_terceiro", username: "Admin Terceiro" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1" });
  diretoria = h.addUser({ role: "diretoria", username: "Diretoria Um" });
  promoter = h.addUser({ id: "p1", role: "promotor", regionId: "r1", username: "Bruno Promotor" });
  other = h.addUser({ id: "p2", role: "promotor_terceiro", regionId: "r2", username: "Ana Promotora" });
});

describe("gravação", () => {
  it("carro: guarda combustível, consumo e preço do litro do Promotor", async () => {
    const response = await save("p1", CAR);
    expect(response.status).toBe(200);
    expect(response.json).toMatchObject({ ok: true, transport: CAR });
    expect(stored()).toEqual([expect.objectContaining({
      company_id: "c1", user_id: "p1", mode: "carro", fuel_type: "gasolina", km_per_liter_tenths: 115, fuel_price_cents: 619, fare_cents: null, updated_by: "adm",
    })]);
  });
  it("moto guarda combustível também, com o consumo da moto", async () => {
    expect((await save("p2", MOTO)).status).toBe(200);
    expect(stored()[0]).toMatchObject({ user_id: "p2", mode: "moto", fuel_type: "etanol", km_per_liter_tenths: 300, fuel_price_cents: 449, fare_cents: null });
  });
  it("a pé: só o modo; nenhum custo guardado", async () => {
    expect((await save("p1", { mode: "a_pe" })).status).toBe(200);
    expect(stored()[0]).toMatchObject({ mode: "a_pe", fuel_type: null, km_per_liter_tenths: null, fuel_price_cents: null, fare_cents: null });
  });
  it("não se aplica: só o modo; nenhum custo guardado, e volta na leitura", async () => {
    expect((await save("p1", { mode: "nao_se_aplica" })).status).toBe(200);
    expect(stored()[0]).toMatchObject({ mode: "nao_se_aplica", fuel_type: null, km_per_liter_tenths: null, fuel_price_cents: null, fare_cents: null, updated_by: "adm" });
    expect((await read("p1")).json).toMatchObject({ transport: { mode: "nao_se_aplica" } });
  });
  it("não se aplica conta como cadastrado na lista e nos totais", async () => {
    await save("p1", { mode: "nao_se_aplica" });
    const body = (await list()).json;
    expect(body.totals.registered).toBe(1);
    expect(body.promoters.find((item: { id: string }) => item.id === "p1").transport).toEqual({ mode: "nao_se_aplica" });
  });
  it("não se aplica recusa campos de combustível e de passagem", async () => {
    for (const extra of [{ fuelType: "gasolina" }, { kmPerLiterTenths: 115 }, { fuelPriceCents: 619 }, { fareCents: 550 }]) {
      expect((await save("p1", { mode: "nao_se_aplica", ...extra })).status, JSON.stringify(extra)).toBe(400);
    }
    expect(stored()).toEqual([]);
  });
  it("trocar de carro para não se aplica apaga os valores de combustível", async () => {
    await save("p1", CAR);
    await save("p1", { mode: "nao_se_aplica" });
    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toMatchObject({ mode: "nao_se_aplica", fuel_type: null, km_per_liter_tenths: null, fuel_price_cents: null });
  });
  it("transporte público: guarda a passagem e nada de combustível", async () => {
    expect((await save("p1", BUS)).status).toBe(200);
    expect(stored()[0]).toMatchObject({ mode: "transporte_publico", fuel_type: null, km_per_liter_tenths: null, fuel_price_cents: null, fare_cents: 550 });
  });
  it("trocar o meio de transporte substitui a linha e limpa os campos do meio anterior", async () => {
    await save("p1", CAR);
    await save("p1", BUS);
    const rows = stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ mode: "transporte_publico", fuel_type: null, km_per_liter_tenths: null, fuel_price_cents: null, fare_cents: 550 });
  });
  it("a trilha guarda o último autor e o GET devolve o nome dele", async () => {
    await save("p1", CAR);
    await h.request(one("p1"), { method: "PUT", token: h.addUser({ id: "adm2", role: "admin", username: "Admin Dois" }).token, body: BUS });
    expect((await read("p1")).json.updatedBy).toBe("Admin Dois");
    expect(stored()[0].updated_by).toBe("adm2");
  });
  it("valores inválidos voltam 400 em português e não gravam nada", async () => {
    const bodies = [
      {}, { mode: "bicicleta" }, { ...CAR, kmPerLiterTenths: 9 }, { ...CAR, fuelPriceCents: 6.19 }, { ...CAR, fuelType: "querosene" },
      { ...CAR, fareCents: 550 }, { mode: "a_pe", fareCents: 550 }, { mode: "transporte_publico" }, { ...BUS, fuelType: "gasolina" }, { mode: "transporte_publico", fareCents: 10001 },
    ];
    for (const body of bodies) {
      const response = await save("p1", body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(typeof response.json.error).toBe("string");
    }
    expect(stored()).toHaveLength(0);
  });
  it("corpo que não é objeto JSON volta 400", async () => {
    const response = await h.request(one("p1"), { method: "PUT", token: admin.token, body: "isso não é objeto" });
    expect(response.status).toBe(400);
    expect(stored()).toHaveLength(0);
  });
  it("não guarda campo de salário, hora nem outra Empresa, mesmo que venham no corpo (ADR 0007)", async () => {
    await save("p1", { ...CAR, salary: 3000, hourlyCost: 20, companyId: "c2", userId: "adm" });
    expect(Object.keys(stored()[0]).sort()).toEqual(["company_id", "fare_cents", "fuel_price_cents", "fuel_type", "km_per_liter_tenths", "mode", "updated_at", "updated_by", "user_id"]);
    expect(stored()[0]).toMatchObject({ company_id: "c1", user_id: "p1" });
  });
  it("o banco recusa linha incoerente com o meio (a pé com passagem, carro sem consumo)", () => {
    const insert = (mode: string, fuel: string | null, km: number | null, price: number | null, fare: number | null) =>
      h.company.sqlite.prepare("INSERT INTO promoter_transport(company_id,user_id,mode,fuel_type,km_per_liter_tenths,fuel_price_cents,fare_cents) VALUES ('c1','p1',?,?,?,?,?)").run(mode, fuel, km, price, fare);
    expect(() => insert("a_pe", null, null, null, 550)).toThrow();
    expect(() => insert("nao_se_aplica", null, null, null, 550)).toThrow();
    expect(() => insert("nao_se_aplica", "gasolina", null, null, null)).toThrow();
    expect(() => insert("carro", "gasolina", null, 619, null)).toThrow();
    expect(() => insert("transporte_publico", null, null, null, null)).toThrow();
    expect(() => insert("bicicleta", null, null, null, null)).toThrow();
  });
});

describe("quem pode ser cadastrado", () => {
  it("só Promotor da própria Empresa: Admin, Supervisor e id inexistente respondem 404", async () => {
    for (const id of [admin.id, supervisor.id, diretoria.id, "nao-existe"]) {
      expect((await save(id, CAR)).status, id).toBe(404);
      expect((await read(id)).status, id).toBe(404);
    }
    expect(stored()).toHaveLength(0);
  });
  it("Promotor desativado ainda pode ter o transporte ajustado (volta a trabalhar depois)", async () => {
    h.company.sqlite.prepare("UPDATE users SET active=0 WHERE id='p1'").run();
    expect((await save("p1", CAR)).status).toBe(200);
  });
});

describe("exclusão do Promotor", () => {
  // Direto no banco: o DELETE /users/:id passa por outras tabelas (aceite de termo, sessões) que não são desta ficha.
  // O que importa aqui é a chave estrangeira não travar a exclusão de quem tem transporte cadastrado.
  const removable = () => h.addUser({ id: "p9", role: "promotor", regionId: "r1", username: "Excluível Promotor", acceptedTerm: false });
  const deleteUser = (id: string) => {
    h.company.sqlite.exec("PRAGMA foreign_keys=ON");
    return h.company.sqlite.prepare("DELETE FROM users WHERE id=? AND company_id='c1'").run(id);
  };

  it("excluir um Promotor com transporte cadastrado leva o transporte junto, sem travar", async () => {
    removable();
    await save("p9", MOTO);
    expect(stored()).toHaveLength(1);
    expect(deleteUser("p9").changes).toBe(1);
    expect(stored()).toEqual([]);
  });
  it("o transporte dos outros Promotores fica", async () => {
    removable();
    await save("p1", CAR);
    await save("p9", MOTO);
    deleteUser("p9");
    expect(stored().map((row) => row.user_id)).toEqual(["p1"]);
  });
});

describe("leitura", () => {
  it("de um Promotor sem cadastro devolve transport nulo", async () => {
    const response = await read("p1");
    expect(response.status).toBe(200);
    expect(response.json).toEqual({ promoter: { id: "p1", name: "Bruno Promotor" }, transport: null, updatedAt: null, updatedBy: null });
  });
  it("depois de gravar, devolve o transporte, quando e por quem", async () => {
    await save("p1", CAR);
    const response = await read("p1");
    expect(response.json.transport).toEqual(CAR);
    expect(response.json.updatedBy).toBe("Admin Um");
    expect(response.json.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}/);
  });
  it("a lista traz os Promotores ativos da Empresa com ou sem transporte, em ordem de nome, e o total cadastrado", async () => {
    h.addUser({ id: "p3", role: "promotor", regionId: "r1", username: "Inativo Promotor", active: false });
    await save("p1", CAR);
    const response = await list();
    expect(response.status).toBe(200);
    expect(response.json.promoters.map((item: any) => item.name)).toEqual(["Ana Promotora", "Bruno Promotor"]);
    expect(response.json.promoters[0]).toMatchObject({ id: "p2", regionName: "Norte", transport: null });
    expect(response.json.promoters[1]).toMatchObject({ id: "p1", regionName: "Sul", transport: CAR });
    expect(response.json.totals).toEqual({ promoters: 2, registered: 1 });
  });
  it("a lista não devolve km, custo nem nada que permita ordenar Promotores por deslocamento (ADR 0007)", async () => {
    await save("p1", CAR);
    const text = JSON.stringify((await list()).json);
    expect(text).not.toMatch(/"(km|meters|costCents|cost|ranking|position)"/i);
  });
});

describe("permissões", () => {
  it("só o perfil admin lê e grava: Admin terceiro, Supervisor, Diretoria e Promotor são recusados", async () => {
    for (const user of [third, supervisor, diretoria, promoter]) {
      expect((await list(user)).status, `GET lista ${user.username}`).toBe(403);
      expect((await read("p1", user)).status, `GET ${user.username}`).toBe(403);
      expect((await save("p1", CAR, user)).status, `PUT ${user.username}`).toBe(403);
    }
    expect(stored()).toHaveLength(0);
  });
  it("o Promotor não lê o próprio transporte pela API do Planejador", async () => {
    await save("p1", CAR);
    expect((await read("p1", promoter)).status).toBe(403);
  });
  it("visitante sem sessão recebe 401", async () => {
    expect((await list(null)).status).toBe(401);
    expect((await read("p1", null)).status).toBe(401);
    expect((await save("p1", CAR, null)).status).toBe(401);
  });
});

describe("isolamento entre Empresas", () => {
  it("o Admin de outra Empresa não vê nem altera o transporte do Promotor desta", async () => {
    const second = addSecondCompany(h, "c2");
    await save("p1", CAR);
    const asOther = (path: string, init: { method?: string; body?: unknown } = {}) => h.request(path, { token: second.token, ...init });
    expect((await asOther(one("p1"))).status).toBe(404);
    expect((await asOther(one("p1"), { method: "PUT", body: BUS })).status).toBe(404);
    const otherList = await asOther(LIST);
    expect(otherList.json.promoters).toEqual([]);
    expect(stored()[0]).toMatchObject({ mode: "carro", fare_cents: null });
  });
  it("o banco recusa transporte de um usuário que é de outra Empresa", () => {
    h.company.sqlite.exec("PRAGMA foreign_keys=ON");
    h.company.sqlite.exec("INSERT INTO companies(id,name) VALUES ('c2','Empresa c2')");
    h.company.sqlite.prepare("INSERT INTO users(id,company_id,username,username_key,role,password_hash) VALUES ('x2','c2','Promotor Dois','promotor dois','promotor','x')").run();
    expect(() => h.company.sqlite.prepare("INSERT INTO promoter_transport(company_id,user_id,mode) VALUES ('c1','x2','a_pe')").run()).toThrow(/FOREIGN KEY/i);
  });
});
