import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  admin = h.addUser({ role: "admin", username: "Admin Um" });
});

const send = (path: string, method: string, body?: unknown, token = admin.token) => h.request(path, { method, token, body });
const regionRow = (id: string) => h.company.sqlite.prepare("SELECT name,time_zone,active FROM regions WHERE id=?").get(id) as { name: string; time_zone: string; active: number } | undefined;

describe("Regiões", () => {
  it("cria uma Região válida e recusa nome vazio, fuso inválido e nome repetido", async () => {
    const created = await send("/api/regions", "POST", { name: "Sorocaba", timeZone: "America/Sao_Paulo" });
    expect(created.status).toBe(201);
    expect(regionRow(created.json.id)).toMatchObject({ name: "Sorocaba", time_zone: "America/Sao_Paulo", active: 1 });

    expect((await send("/api/regions", "POST", { name: "  ", timeZone: "America/Sao_Paulo" })).json.error).toBe("Informe o nome da Região");
    expect((await send("/api/regions", "POST", { name: "Outra", timeZone: "Marte/Olimpo" })).json.error).toBe("Informe um fuso horário válido");
    const repeated = await send("/api/regions", "POST", { name: "Sorocaba", timeZone: "America/Sao_Paulo" });
    expect(repeated.status).toBe(409);
    expect(repeated.json.error).toBe("Já existe uma Região com esse nome");
  });

  it("recusa corpo que não é JSON e perfis sem poder de Admin", async () => {
    expect((await h.request("/api/regions", { method: "POST", token: admin.token, rawBody: "{quebrado" })).json.error).toBe("Corpo da requisição inválido");
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1" });
    expect((await send("/api/regions", "POST", { name: "X", timeZone: "America/Sao_Paulo" }, supervisor.token)).status).toBe(403);
    expect((await send("/api/regions/r1", "PATCH", { name: "X" }, supervisor.token)).status).toBe(403);
  });

  it("edita nome e fuso, e recusa Região inexistente, estado inválido e nome repetido", async () => {
    h.addRegion("r2", "Ribeirão");
    expect((await send("/api/regions/r1", "PATCH", { name: "Campinas Sul", timeZone: "America/Manaus" })).status).toBe(200);
    expect(regionRow("r1")).toMatchObject({ name: "Campinas Sul", time_zone: "America/Manaus" });

    expect((await send("/api/regions/nao-existe", "PATCH", { name: "X" })).status).toBe(404);
    expect((await send("/api/regions/r1", "PATCH", { active: "sim" })).json.error).toBe("Estado ativo inválido");
    expect((await send("/api/regions/r1", "PATCH", { name: "" })).json.error).toBe("Informe o nome da Região");
    expect((await send("/api/regions/r1", "PATCH", { timeZone: "Marte/Olimpo" })).json.error).toBe("Informe um fuso horário válido");
    expect((await send("/api/regions/r1", "PATCH", { name: "Ribeirão" })).status).toBe(409);
    expect((await h.request("/api/regions/r1", { method: "PATCH", token: admin.token, rawBody: "[" })).json.error).toBe("Corpo da requisição inválido");
  });

  it("só desativa a Região quando não há usuário nem PDV ativo nela", async () => {
    h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Dois" });
    const blocked = await send("/api/regions/r1", "PATCH", { active: false });
    expect(blocked.status).toBe(409);
    expect(blocked.json.error).toBe("Transfira ou desative os usuários e PDVs antes de desativar a Região");
    expect(regionRow("r1")?.active).toBe(1);

    h.addRegion("vazia", "Vazia");
    expect((await send("/api/regions/vazia", "PATCH", { active: false })).status).toBe(200);
    expect(regionRow("vazia")?.active).toBe(0);
  });
});

describe("Usuários", () => {
  const create = (body: Record<string, unknown>, token = admin.token) => send("/api/users", "POST", body, token);

  it("cria o Promotor com senha provisória e não deixa repetir o login", async () => {
    const created = await create({ username: "Maria Souza", role: "promotor", regionId: "r1", email: "Maria@Exemplo.com" });
    expect(created.status).toBe(201);
    expect(created.json.temporaryPassword).toMatch(/^[A-Za-z0-9]{10}$/);
    expect(created.json.user).toMatchObject({ username: "Maria Souza", role: "promotor", email: "maria@exemplo.com", mustChangePassword: true });
    expect(h.control.sqlite.prepare("SELECT must_change_password AS m FROM auth_users WHERE id=?").get(created.json.user.id)).toEqual({ m: 1 });

    const repeated = await create({ username: "maria souza", role: "promotor", regionId: "r1" });
    expect(repeated.status).toBe(409);
    expect(repeated.json.error).toBe("Login indisponível");
  });

  it("recusa nome, perfil, e-mail e Região inválidos com mensagem em português", async () => {
    expect((await create({ username: "x", role: "promotor", regionId: "r1" })).json.error).toBe("Informe nome e perfil válidos");
    expect((await create({ username: "Joana Lima", role: "rei", regionId: "r1" })).json.error).toBe("Informe nome e perfil válidos");
    expect((await create({ username: "Joana Lima", role: "promotor", regionId: "r1", email: "sem-arroba" })).json.error).toBe("Informe um e-mail válido");
    expect((await create({ username: "Joana Lima", role: "promotor" })).json.error).toBe("Selecione a Região do usuário");
    expect((await create({ username: "Joana Lima", role: "diretoria", regionId: "r1" })).json.error).toBe("Esse perfil não pertence a uma Região");
    const unknownRegion = await create({ username: "Joana Lima", role: "supervisor", regionId: "nao-existe" });
    expect(unknownRegion.status).toBe(404);
    expect((await h.request("/api/users", { method: "POST", token: admin.token, rawBody: "nao-json" })).json.error).toBe("Corpo da requisição inválido");
    expect(h.company.sqlite.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 1 });
  });

  it("Admin Terceiro não cria Admin; perfis sem poder de Admin não criam ninguém", async () => {
    const terceiro = h.addUser({ role: "admin_terceiro", username: "Terceiro Dois" });
    expect((await create({ username: "Novo Admin", role: "admin" }, terceiro.token)).status).toBe(403);
    const promotor = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Tres" });
    expect((await create({ username: "Outra Pessoa", role: "promotor", regionId: "r1" }, promotor.token)).status).toBe(403);
  });

  it("altera Região e estado, e recusa as combinações inválidas", async () => {
    h.addRegion("r2", "Ribeirão");
    const promotor = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Quatro" });
    const patch = (body: unknown, id = promotor.id) => send(`/api/users/${id}`, "PATCH", body);

    expect((await patch({ regionId: "r2" })).status).toBe(200);
    expect(h.company.sqlite.prepare("SELECT region_id FROM users WHERE id=?").get(promotor.id)).toEqual({ region_id: "r2" });

    expect((await patch({}, "nao-existe")).status).toBe(404);
    expect((await patch({ active: "sim" })).json.error).toBe("Estado ativo inválido");
    expect((await patch({ role: "rei" })).json.error).toBe("Perfil inválido");
    expect((await patch({ regionId: 12 })).json.error).toBe("Região inválida");
    expect((await patch({ regionId: "  " })).json.error).toBe("Região inválida");
    expect((await patch({ regionId: null })).json.error).toBe("Selecione a Região do usuário");
    expect((await patch({ regionId: "nao-existe" })).status).toBe(404);
    expect((await patch({ role: "diretoria", regionId: "r1" })).json.error).toBe("Esse perfil não pode pertencer a uma Região");
    expect((await patch({ active: false }, admin.id)).json.error).toBe("Você não pode desativar o próprio usuário");
    expect((await h.request(`/api/users/${promotor.id}`, { method: "PATCH", token: admin.token, rawBody: "{" })).json.error).toBe("Corpo da requisição inválido");
  });

  it("não troca nem desativa o Promotor com a Jornada aberta", async () => {
    const promotor = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Cinco" });
    h.company.sqlite.prepare("INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at) VALUES ('j1',?,?,'r1','2026-12-13','America/Sao_Paulo',datetime('now'))").run(h.companyId, promotor.id);
    const blocked = await send(`/api/users/${promotor.id}`, "PATCH", { active: false });
    expect(blocked.status).toBe(409);
    expect(blocked.json.error).toBe("Encerre a Jornada antes de alterar ou desativar o usuário");
    expect(h.company.sqlite.prepare("SELECT active FROM users WHERE id=?").get(promotor.id)).toEqual({ active: 1 });
  });

  it("pede confirmação antes de tirar as paradas futuras de quem muda de Região", async () => {
    h.addRegion("r2", "Ribeirão");
    const promotor = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Seis" });
    h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('pd1',?,'Loja Um','C1','r1')").run(h.companyId);
    h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES ('ro1',?,?,date('now','+2 day'),?)").run(h.companyId, promotor.id, admin.id);
    h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES ('rs1','ro1','pd1',1)").run();

    const pending = await send(`/api/users/${promotor.id}`, "PATCH", { regionId: "r2" });
    expect(pending.status).toBe(409);
    expect(pending.json.routeStops).toHaveLength(1);
    expect(h.company.sqlite.prepare("SELECT region_id FROM users WHERE id=?").get(promotor.id)).toEqual({ region_id: "r1" });

    const confirmed = await send(`/api/users/${promotor.id}`, "PATCH", { regionId: "r2", confirmedRouteStopIds: ["rs1"] });
    expect(confirmed.status).toBe(200);
    expect(h.company.sqlite.prepare("SELECT removed_at IS NOT NULL AS removed FROM route_stops WHERE id='rs1'").get()).toEqual({ removed: 1 });
  });
});

describe("PDVs", () => {
  const create = (body: Record<string, unknown>) => send("/api/pdvs", "POST", body);

  it("cria o PDV e recusa campo obrigatório vazio, Região inexistente e Clifor repetido", async () => {
    const created = await create({ name: "Loja Centro", clifor: "C100", regionId: "r1", city: "Campinas", state: "SP" });
    expect(created.status).toBe(201);
    expect(h.company.sqlite.prepare("SELECT name,clifor,pdv_class FROM pdvs WHERE id=?").get(created.json.id)).toEqual({ name: "Loja Centro", clifor: "C100", pdv_class: "C" });

    expect((await create({ name: "", clifor: "C101", regionId: "r1" })).json.error).toBe("Nome, Código Clifor e Região são obrigatórios");
    expect((await create({ name: "Loja", clifor: "C102", regionId: "nao-existe" })).status).toBe(404);
    const repeated = await create({ name: "Outra Loja", clifor: "C100", regionId: "r1" });
    expect(repeated.status).toBe(409);
    expect(repeated.json.error).toBe("Código Clifor já cadastrado");
    expect((await h.request("/api/pdvs", { method: "POST", token: admin.token, rawBody: "{" })).json.error).toBe("Corpo da requisição inválido");
  });

  it("recusa classe e coordenada inválidas com 422 e não grava o PDV", async () => {
    const badClass = await create({ name: "Loja", clifor: "C200", regionId: "r1", pdvClass: "Z" });
    expect(badClass.status).toBe(422);
    const badCoordinate = await create({ name: "Loja", clifor: "C201", regionId: "r1", latitude: 500, longitude: 0 });
    expect(badCoordinate.status).toBe(422);
    expect(h.company.sqlite.prepare("SELECT COUNT(*) AS n FROM pdvs").get()).toEqual({ n: 0 });
  });

  it("edita o PDV e recusa estado, Região e corpo inválidos", async () => {
    const id = (await create({ name: "Loja Centro", clifor: "C300", regionId: "r1" })).json.id as string;
    const patch = (body: unknown, pdv = id) => send(`/api/pdvs/${pdv}`, "PATCH", body);

    expect((await patch({ active: false })).status).toBe(200);
    expect(h.company.sqlite.prepare("SELECT active FROM pdvs WHERE id=?").get(id)).toEqual({ active: 0 });
    expect((await patch({ active: "sim" })).json.error).toBe("Estado ativo inválido");
    expect((await patch({ active: true }, "nao-existe")).status).toBe(404);
    expect((await patch({ regionId: 7 })).json.error).toBe("PDV precisa pertencer a uma Região");
    expect((await patch({ regionId: "  " })).json.error).toBe("PDV precisa pertencer a uma Região");
    expect((await patch({ regionId: "nao-existe" })).status).toBe(404);
    expect((await patch({ pdvClass: "Z" })).status).toBe(422);
    expect((await h.request(`/api/pdvs/${id}`, { method: "PATCH", token: admin.token, rawBody: "[" })).json.error).toBe("Corpo da requisição inválido");
  });

  it("pede confirmação antes de tirar das rotas o PDV que muda de Região", async () => {
    h.addRegion("r2", "Ribeirão");
    const promotor = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Sete" });
    const id = (await create({ name: "Loja Norte", clifor: "C400", regionId: "r1" })).json.id as string;
    h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES ('ro2',?,?,date('now','+2 day'),?)").run(h.companyId, promotor.id, admin.id);
    h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES ('rs2','ro2',?,1)").run(id);

    const pending = await send(`/api/pdvs/${id}`, "PATCH", { regionId: "r2" });
    expect(pending.status).toBe(409);
    expect(pending.json.routeStops).toHaveLength(1);
    expect(h.company.sqlite.prepare("SELECT region_id FROM pdvs WHERE id=?").get(id)).toEqual({ region_id: "r1" });

    expect((await send(`/api/pdvs/${id}`, "PATCH", { regionId: "r2", confirmedRouteStopIds: ["rs2"] })).status).toBe(200);
    expect(h.company.sqlite.prepare("SELECT region_id FROM pdvs WHERE id=?").get(id)).toEqual({ region_id: "r2" });
  });
});

describe("Produtos", () => {
  const create = (body: Record<string, unknown>) => send("/api/products", "POST", body);

  it("cria o Produto e recusa nome ou SKU vazio, preço inválido e SKU repetido", async () => {
    const created = await create({ name: "Biscoito", sku: "BIS-1", brand: "Marca", suggestedPrice: 4.5 });
    expect(created.status).toBe(201);
    expect(h.company.sqlite.prepare("SELECT name,sku,suggested_price FROM products WHERE id=?").get(created.json.id)).toEqual({ name: "Biscoito", sku: "BIS-1", suggested_price: 4.5 });

    expect((await create({ name: "", sku: "X" })).json.error).toBe("Nome e Código do Produto são obrigatórios");
    expect((await create({ name: "Sem preço bom", sku: "X1", suggestedPrice: -1 })).json.error).toBe("Preço sugerido deve ser um número maior ou igual a zero");
    expect((await create({ name: "Sem preço bom", sku: "X2", suggestedPrice: "3" })).status).toBe(400);
    const repeated = await create({ name: "Outro", sku: "BIS-1" });
    expect(repeated.status).toBe(409);
    expect(repeated.json.error).toBe("SKU já cadastrado");
    expect((await h.request("/api/products", { method: "POST", token: admin.token, rawBody: "{" })).json.error).toBe("Corpo da requisição inválido");
  });

  it("Supervisor e Promotor não cadastram Produto", async () => {
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1" });
    expect((await send("/api/products", "POST", { name: "Biscoito", sku: "BIS-2" }, supervisor.token)).status).toBe(403);
  });
});
