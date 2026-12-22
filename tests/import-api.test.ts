import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { IMPORT_LIMITS } from "../src/import-domain";
import { addSecondCompany, count, futureDay, importClient, table } from "./import-harness";

let h: AppHarness;
let admin: TestUser;
let client: ReturnType<typeof importClient>;
beforeEach(() => {
  h = createAppHarness();
  admin = h.addUser({ role: "admin", username: "Admin Teste" });
  client = importClient(h, admin.token);
});

const regionsFile = table(["Nome", "Fuso"], ["Região Norte", "America/Manaus"], ["Região Sul", ""]);

describe("permissões e isolamento", () => {
  it("exige sessão e só deixa o Admin importar", async () => {
    h.addRegion("r1");
    const roles = { supervisor: h.addUser({ role: "supervisor", regionId: "r1" }), promotor: h.addUser({ role: "promotor", regionId: "r1" }), diretoria: h.addUser({ role: "diretoria" }) };
    expect((await importClient(h, undefined).preview("regions", regionsFile)).status).toBe(401);
    for (const user of Object.values(roles)) {
      const other = importClient(h, user.token);
      expect((await other.preview("regions", regionsFile)).status).toBe(403);
      expect((await other.commit("regions", regionsFile)).status).toBe(403);
      expect((await other.list()).status).toBe(403);
    }
    expect(count(h, "SELECT COUNT(*) AS n FROM regions")).toBe(1);
  });

  it("aceita o Admin terceiro, que também cadastra", async () => {
    const third = h.addUser({ role: "admin_terceiro" });
    expect((await importClient(h, third.token).preview("regions", regionsFile)).status).toBe(200);
  });

  it("Master só importa dentro de uma sessão de suporte, e o lote registra o suporte", async () => {
    const master = h.addMasterSession();
    h.addUser({ role: "admin", id: "first-admin", username: "Primeiro Admin" });
    expect((await importClient(h, undefined, { masterToken: master }).commit("regions", regionsFile)).status).toBe(401);
    const support = h.startSupportSession();
    const response = await importClient(h, undefined, { supportToken: support.token }).commit("regions", regionsFile);
    expect(response.status).toBe(200);
    const batch = h.company.sqlite.prepare("SELECT created_by_name,support_master_id FROM import_batches").get() as { created_by_name: string; support_master_id: string };
    expect(batch).toEqual({ created_by_name: "Suporte Primor", support_master_id: "m1" });
  });

  it("grava e lê só na Empresa da sessão", async () => {
    const second = addSecondCompany(h);
    const other = importClient(h, second.token);
    await other.commit("regions", table(["Nome"], ["Região Norte"]));
    await client.commit("regions", regionsFile);
    expect(count(h, "SELECT COUNT(*) AS n FROM regions WHERE company_id='c1'")).toBe(2);
    expect((second.db.sqlite.prepare("SELECT COUNT(*) AS n FROM regions").get() as { n: number }).n).toBe(1);
    expect((await other.list()).json.batches).toHaveLength(1);
    expect((await client.list()).json.batches).toHaveLength(1);
    // Mesmo nome de Região nas duas Empresas não conflita: a chave é por Empresa.
    expect((second.db.sqlite.prepare("SELECT company_id FROM regions").get() as { company_id: string }).company_id).toBe("c2");
  });
});

describe("entrada inválida e limites", () => {
  it("recusa corpo, tipo e forma inválidos", async () => {
    expect((await client.raw("/api/imports/preview", undefined)).status).toBe(400);
    expect((await client.raw("/api/imports/preview", { kind: "x", headers: ["a"], rows: [] })).status).toBe(400);
    expect((await client.raw("/api/imports/preview", { kind: "regions", headers: "Nome", rows: [] })).status).toBe(422);
    expect((await client.raw("/api/imports/preview", { kind: "regions", headers: ["Nome"], rows: [[1]] })).status).toBe(422);
    expect((await client.raw("/api/imports/commit", { kind: "regions", fileName: "a", headers: ["Nome"], rows: [["x"]], batchId: "nao-uuid" })).status).toBe(400);
  });

  it("recusa mais linhas que o limite e células longas", async () => {
    const many = table(["Nome"], ...Array.from({ length: IMPORT_LIMITS.maxRows + 1 }, (_, index) => [`R${index}`]));
    expect((await client.preview("regions", many)).status).toBe(422);
    expect((await client.preview("regions", table(["Nome"], ["x".repeat(IMPORT_LIMITS.maxCellLength + 1)]))).status).toBe(422);
  });

  it("recusa corpo declarado acima do teto", async () => {
    const response = await h.request("/api/imports/preview", { method: "POST", token: admin.token, rawBody: JSON.stringify({ kind: "regions", headers: ["Nome"], rows: [] }) });
    expect(response.status).toBe(200);
    const big = await (await import("../src/index")).default.request("/api/imports/preview", { method: "POST", headers: { cookie: `session=${admin.token}`, "content-type": "application/json", "content-length": String(IMPORT_LIMITS.maxBodyBytes + 1) }, body: "{}" }, h.env);
    expect(big.status).toBe(413);
  });

  it("coluna obrigatória ausente recusa o arquivo inteiro, com a lista do que falta", async () => {
    const response = await client.preview("regions", table(["Fuso"], ["America/Manaus"]));
    expect(response.json).toMatchObject({ canCommit: false, fileErrors: [expect.stringContaining("Nome")] });
    const commit = await client.commit("regions", table(["Fuso"], ["America/Manaus"]));
    expect(commit.status).toBe(422);
    expect(commit.json.code).toBe("file_rejected");
  });

  it("avisa coluna desconhecida e arquivo sem linhas", async () => {
    expect((await client.preview("regions", table(["Nome", "Observação"], ["Sul", "x"]))).json.fileWarnings[0]).toContain("Observação");
    expect((await client.preview("regions", table(["Nome"]))).json.fileErrors).toEqual(["O arquivo não tem linhas de dados"]);
  });

  it("ignora a linha de exemplo do modelo e avisa; sozinha, o modelo não grava nada", async () => {
    const example = ["Região Exemplo Norte", "America/Sao_Paulo"];
    const onlyExample = await client.preview("regions", table(["Nome", "Fuso"], example));
    expect(onlyExample.json.canCommit).toBe(false);
    expect(onlyExample.json.fileErrors).toEqual(["O arquivo não tem linhas de dados"]);
    expect(onlyExample.json.fileWarnings.join(" ")).toContain("A linha 2 é o exemplo do modelo e foi ignorada");

    const mixed = await client.commit("regions", table(["Nome", "Fuso"], example, ["Região Real", ""]));
    expect(mixed.status).toBe(200);
    expect(mixed.json.counts.create).toBe(1);
    expect(count(h, "SELECT COUNT(*) AS n FROM regions")).toBe(1);
    expect(h.company.sqlite.prepare("SELECT name FROM regions").all()).toEqual([{ name: "Região Real" }]);
  });

  it("avisa quando metade ou mais das linhas tem erro", async () => {
    const response = await client.preview("regions", table(["Nome", "Fuso"], ["A", "lixo"], ["B", "lixo"], ["C", ""]));
    expect(response.json.fileWarnings.join(" ")).toContain("Metade ou mais");
  });
});

describe("Regiões", () => {
  it("a prévia não grava nada e conta o que criaria", async () => {
    const response = await client.preview("regions", regionsFile);
    expect(response.json).toMatchObject({ canCommit: true, counts: { rows: 2, create: 2, update: 0, unchanged: 0, errorRows: 0 } });
    expect(count(h, "SELECT COUNT(*) AS n FROM regions")).toBe(0);
    expect(count(h, "SELECT COUNT(*) AS n FROM import_batches")).toBe(0);
  });

  it("grava, usa o fuso padrão e registra o lote só com contagens", async () => {
    const response = await client.commit("regions", regionsFile, { fileName: "C:\\Users\\x\\regioes.xlsx" });
    expect(response.status).toBe(200);
    expect(response.json).toMatchObject({ alreadyApplied: false, counts: { create: 2 } });
    expect(h.company.sqlite.prepare("SELECT name,time_zone FROM regions ORDER BY name").all()).toEqual([{ name: "Região Norte", time_zone: "America/Manaus" }, { name: "Região Sul", time_zone: "America/Sao_Paulo" }]);
    const batch = h.company.sqlite.prepare("SELECT * FROM import_batches").get() as Record<string, unknown>;
    expect(batch).toMatchObject({ company_id: "c1", kind: "regions", file_name: "regioes.xlsx", created_by: admin.id, created_by_name: "Admin Teste", support_master_id: null, row_count: 2, created_count: 2, error_count: 0, status: "completed" });
    expect(JSON.stringify(batch)).not.toContain("Manaus");
    const listed = (await client.list()).json.batches[0];
    expect(listed).toMatchObject({ kindLabel: "Regiões", fileName: "regioes.xlsx", createdByName: "Admin Teste", counts: { create: 2 } });
  });

  it("reenviar a mesma planilha não duplica, não muda nada e não cria lote", async () => {
    await client.commit("regions", regionsFile);
    const again = await client.commit("regions", table(["nome", "FUSO"], ["REGIAO norte", "America/Manaus"], ["  região   sul ", ""]));
    expect(again.json).toMatchObject({ batchId: null, counts: { create: 0, update: 0, unchanged: 2 } });
    expect(count(h, "SELECT COUNT(*) AS n FROM regions")).toBe(2);
    expect(count(h, "SELECT COUNT(*) AS n FROM import_batches")).toBe(1);
  });

  it("atualiza só o preenchido e nunca apaga por célula vazia nem por ausência no arquivo", async () => {
    await client.commit("regions", regionsFile);
    const response = await client.commit("regions", table(["Nome", "Fuso"], ["Região Norte", "America/Sao_Paulo"], ["Região Sul", ""]));
    expect(response.json.counts).toMatchObject({ update: 1, unchanged: 1 });
    expect(count(h, "SELECT COUNT(*) AS n FROM regions WHERE name='Região Norte' AND time_zone='America/Sao_Paulo'")).toBe(1);
    await client.commit("regions", table(["Nome"], ["Região Oeste"]));
    expect(count(h, "SELECT COUNT(*) AS n FROM regions")).toBe(3);
  });

  it("recusa as duas linhas de um nome repetido, fuso inválido e nome vazio, e grava as válidas", async () => {
    const response = await client.commit("regions", table(["Nome", "Fuso"], ["Sul", ""], ["sul ", ""], ["Leste", "Marte/Olimpo"], ["", "America/Manaus"], ["Oeste", ""]));
    expect(response.json.counts).toMatchObject({ rows: 5, create: 1, errorRows: 4 });
    expect(response.json.rowErrors.map((error: { line: number }) => error.line)).toEqual([2, 3, 4, 5]);
    expect(response.json.issues.find((issue: { line: number }) => issue.line === 4)).toMatchObject({ column: "Fuso", severity: "error", value: "Marte/Olimpo" });
    expect(h.company.sqlite.prepare("SELECT name FROM regions").all()).toEqual([{ name: "Oeste" }]);
  });

  it("reenviar o mesmo lote devolve o resultado guardado, sem regravar", async () => {
    const batchId = crypto.randomUUID();
    const first = await client.commit("regions", regionsFile, { batchId });
    const second = await client.commit("regions", regionsFile, { batchId });
    expect(first.json.alreadyApplied).toBe(false);
    expect(second.json).toMatchObject({ alreadyApplied: true, batchId, counts: { create: 2 } });
    expect(count(h, "SELECT COUNT(*) AS n FROM import_batches")).toBe(1);
  });

  it("falha no meio da gravação desfaz tudo: nenhuma Região e nenhum lote", async () => {
    h.company.sqlite.exec("CREATE TRIGGER falha BEFORE INSERT ON regions WHEN NEW.name='Falha' BEGIN SELECT RAISE(ABORT,'falha simulada'); END;");
    const names = [...Array.from({ length: 30 }, (_, index) => [`Região ${index}`]), ["Falha"]];
    const response = await client.commit("regions", table(["Nome"], ...names));
    expect(response.status).toBe(409);
    expect(response.json.code).toBe("commit_failed");
    expect(JSON.stringify(response.json)).not.toContain("falha simulada");
    expect(count(h, "SELECT COUNT(*) AS n FROM regions")).toBe(0);
    expect(count(h, "SELECT COUNT(*) AS n FROM import_batches")).toBe(0);
  });
});

describe("Produtos", () => {
  const head = ["Código", "Nome", "Marca", "Preço sugerido", "Situação"];
  it("cria com preço decimal, atualiza só o preenchido e desativa só com Inativo explícito", async () => {
    await client.commit("products", table(head, ["P-1", "Produto Um", "Marca X", "12,90", ""], ["007", "Produto Zero Sete", "", "", "Ativo"]));
    expect(h.company.sqlite.prepare("SELECT sku,name,brand,suggested_price,active FROM products ORDER BY sku").all()).toEqual([
      { sku: "007", name: "Produto Zero Sete", brand: "", suggested_price: null, active: 1 }, { sku: "P-1", name: "Produto Um", brand: "Marca X", suggested_price: 12.9, active: 1 }]);
    const response = await client.commit("products", table(head, ["p-1", "", "", "13.50", "Inativo"], ["007", "", "", "", ""]));
    expect(response.json.counts).toMatchObject({ update: 1, unchanged: 1, create: 0 });
    expect(h.company.sqlite.prepare("SELECT name,brand,suggested_price,active FROM products WHERE sku='P-1'").get()).toEqual({ name: "Produto Um", brand: "Marca X", suggested_price: 13.5, active: 0 });
    expect(count(h, "SELECT COUNT(*) AS n FROM products")).toBe(2);
  });

  it("recusa preço, situação, código e nome inválidos, e avisa preço com mais de 2 casas", async () => {
    const response = await client.preview("products", table(head, ["A", "N", "", "abc", ""], ["B", "N", "", "", "talvez"], ["", "N", "", "", ""], ["C", "", "", "", ""], ["D", "N", "", "1.234", ""], ["E", "N", "", "-5", ""]));
    expect(response.json.counts).toMatchObject({ create: 1, errorRows: 5 });
    expect(response.json.issues.filter((issue: { severity: string }) => issue.severity === "warning")).toEqual([expect.objectContaining({ line: 6, column: "Preço sugerido", message: expect.stringContaining("1.234") })]);
  });

  it("recusa as linhas de um código repetido (sem diferença de caixa)", async () => {
    const response = await client.preview("products", table(head, ["X-1", "A", "", "", ""], ["x-1", "B", "", "", ""]));
    expect(response.json.counts).toMatchObject({ create: 0, errorRows: 2 });
  });
});

describe("PDVs", () => {
  const head = ["Clifor", "Nome", "Região", "Classe", "Endereço", "Município", "UF", "Latitude", "Longitude", "Situação"];
  beforeEach(async () => { await client.commit("regions", regionsFile); });

  it("cria PDV com Clifor em texto, Região por nome e coordenadas; avisa o que fica faltando", async () => {
    const response = await client.commit("pdvs", table(head, ["000123", "Mercado A", "região norte", "B", "Rua A, 1", "Cidade", "sp", "-23,55052", "-46.63331", ""], ["777", "Mercado B", "", "", "", "", "", "", "", ""]));
    expect(response.json.counts).toMatchObject({ create: 2, errorRows: 0 });
    expect(h.company.sqlite.prepare("SELECT clifor,name,state,latitude,longitude,region_id IS NOT NULL AS has_region,active FROM pdvs ORDER BY clifor").all()).toEqual([
      { clifor: "000123", name: "Mercado A", state: "SP", latitude: -23.55052, longitude: -46.63331, has_region: 1, active: 1 },
      { clifor: "777", name: "Mercado B", state: "", latitude: null, longitude: null, has_region: 0, active: 1 }]);
    expect(response.json.issues).toEqual([expect.objectContaining({ line: 3, column: "Região", severity: "warning" })]);
    expect(response.json.fileWarnings.join(" ")).toMatch(/sem Região.*sem coordenada.*Classe/s);
  });

  it("referência a Região inexistente ou inativa é erro e a importação nunca cria a Região", async () => {
    h.company.sqlite.exec("UPDATE regions SET active=0 WHERE name='Região Sul'");
    const response = await client.commit("pdvs", table(head, ["1", "A", "Região Leste", "", "", "", "", "", "", ""], ["2", "B", "Região Sul", "", "", "", "", "", "", ""]));
    expect(response.json.counts).toMatchObject({ create: 0, errorRows: 2 });
    expect(response.json.issues[0].message).toContain("importe as Regiões antes");
    expect(count(h, "SELECT COUNT(*) AS n FROM regions")).toBe(2);
    expect(count(h, "SELECT COUNT(*) AS n FROM pdvs")).toBe(0);
  });

  it("valida Clifor, UF, Classe, Situação e coordenadas por linha e coluna", async () => {
    const rows = [
      ["", "Sem Clifor", "", "", "", "", "", "", "", ""], ["1", "UF", "", "", "", "", "XX", "", "", ""], ["2", "Classe", "", "Z", "", "", "", "", "", ""], ["3", "Situação", "", "", "", "", "", "", "", "Quem sabe"],
      ["4", "Só latitude", "", "", "", "", "", "-23", "", ""], ["5", "Fora", "", "", "", "", "", "95", "-46", ""], ["6", "Texto", "", "", "", "", "", "abc", "-46", ""], ["7", "Sem nome", "", "", "", "", "", "", "", ""], ["8", "Boa", "", "", "", "", "", "", "", ""],
    ];
    rows[7][1] = "";
    const response = await client.preview("pdvs", table(head, ...rows));
    expect(response.json.counts).toMatchObject({ create: 1, errorRows: 8 });
    const byLine = Object.fromEntries(response.json.issues.filter((issue: { severity: string }) => issue.severity === "error").map((issue: { line: number; column: string }) => [issue.line, issue.column]));
    expect(byLine).toEqual({ 2: "Clifor", 3: "UF", 4: "Classe", 5: "Situação", 6: "Longitude", 7: "Latitude", 8: "Latitude", 9: "Nome" });
  });

  it("avisa coordenada fora do Brasil e recusa Clifor repetido (as duas linhas)", async () => {
    const response = await client.preview("pdvs", table(head, ["1", "A", "", "", "", "", "", "40.7", "-74.0", ""], ["2", "B", "", "", "", "", "", "", "", ""], ["2", "C", "", "", "", "", "", "", "", ""]));
    expect(response.json.counts).toMatchObject({ create: 1, errorRows: 2 });
    expect(response.json.issues.some((issue: { message: string }) => issue.message.includes("fora do Brasil"))).toBe(true);
  });

  it("reimportar atualiza nome e campos preenchidos, mantém o resto e não mexe em quem não veio", async () => {
    await client.commit("pdvs", table(head, ["1", "Antigo", "Região Norte", "", "Rua 1", "Cidade", "SP", "-10", "-50", ""], ["2", "Outro", "", "", "", "", "", "", "", ""]));
    const response = await client.commit("pdvs", table(["Clifor", "Nome", "Situação"], ["1", "Novo nome", "Inativo"]));
    expect(response.json.counts).toMatchObject({ update: 1 });
    expect(h.company.sqlite.prepare("SELECT name,address,city,latitude,active FROM pdvs WHERE clifor='1'").get()).toEqual({ name: "Novo nome", address: "Rua 1", city: "Cidade", latitude: -10, active: 0 });
    expect(h.company.sqlite.prepare("SELECT name,active FROM pdvs WHERE clifor='2'").get()).toEqual({ name: "Outro", active: 1 });
    // Mesma planilha de novo: nada muda.
    expect((await client.commit("pdvs", table(["Clifor", "Nome", "Situação"], ["1", "Novo nome", "Inativo"]))).json.counts).toMatchObject({ update: 0, unchanged: 1 });
  });

  it("mudar a Região de PDV com paradas futuras exige confirmação e então remove as paradas", async () => {
    await client.commit("pdvs", table(["Clifor", "Nome", "Região"], ["1", "Loja", "Região Norte"]));
    const promoter = h.addUser({ role: "promotor", username: "Promotora Norte", regionId: (h.company.sqlite.prepare("SELECT id FROM regions WHERE name='Região Norte'").get() as { id: string }).id });
    const pdvId = (h.company.sqlite.prepare("SELECT id FROM pdvs").get() as { id: string }).id;
    const day = futureDay(5).iso;
    h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES ('rt1','c1',?,?,?)").run(promoter.id, day, admin.id);
    h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES ('st1','rt1',?,1)").run(pdvId);
    const move = table(["Clifor", "Nome", "Região"], ["1", "", "Região Sul"]);
    const preview = await client.preview("pdvs", move);
    expect(preview.json.routeImpact).toEqual([{ line: 2, pdvName: "Loja", routeStopCount: 1 }]);
    const refused = await client.commit("pdvs", move);
    expect(refused.status).toBe(409);
    expect(refused.json.code).toBe("needs_confirmation");
    expect(h.company.sqlite.prepare("SELECT region_id FROM pdvs").get()).toEqual({ region_id: expect.any(String) });
    expect(count(h, "SELECT COUNT(*) AS n FROM route_stops WHERE removed_at IS NULL")).toBe(1);
    const accepted = await client.commit("pdvs", move, { confirmImpact: true });
    expect(accepted.status).toBe(200);
    expect(h.company.sqlite.prepare("SELECT removed_by,removal_reason,removed_order_index,order_index<0 AS negative FROM route_stops").get()).toEqual({ removed_by: admin.id, removal_reason: "region_transfer", removed_order_index: 1, negative: 1 });
    expect(count(h, "SELECT COUNT(*) AS n FROM pdvs p JOIN regions r ON r.id=p.region_id WHERE r.name='Região Sul'")).toBe(1);
  });

  it("falha com clareza quando a gravação precisaria de instruções demais", async () => {
    const insert = h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor) VALUES (?,?,?,?)");
    for (let index = 0; index < IMPORT_LIMITS.maxBatchStatements + 5; index += 1) insert.run(`p${index}`, "c1", `PDV ${index}`, `C${index}`);
    const file = table(["Clifor", "Nome"], ...Array.from({ length: IMPORT_LIMITS.maxBatchStatements + 5 }, (_, index) => [`C${index}`, `Novo ${index}`]));
    const preview = await client.preview("pdvs", file);
    expect(preview.json).toMatchObject({ canCommit: false, fileErrors: [expect.stringContaining("Divida o arquivo")] });
    expect((await client.commit("pdvs", file)).status).toBe(422);
    expect(count(h, "SELECT COUNT(*) AS n FROM pdvs WHERE name LIKE 'Novo%'")).toBe(0);
  });
});

describe("Produtos por PDV", () => {
  const head = ["Clifor", "Código do Produto", "Ação"];
  beforeEach(async () => {
    await client.commit("products", table(["Código", "Nome"], ["P1", "Produto 1"], ["P2", "Produto 2"]));
    await client.commit("pdvs", table(["Clifor", "Nome"], ["1", "Loja 1"], ["2", "Loja 2"]));
  });

  it("vincula, é idempotente e desvincula só quando existe", async () => {
    const response = await client.commit("product_pdvs", table(head, ["1", "P1", ""], ["1", "p2", "Vincular"], ["2", "P1", "vincular"], ["2", "P2", "Desvincular"]));
    expect(response.json.counts).toMatchObject({ create: 3, unchanged: 1 });
    expect(count(h, "SELECT COUNT(*) AS n FROM product_pdvs")).toBe(3);
    const again = await client.commit("product_pdvs", table(head, ["1", "P1", ""], ["1", "P2", ""], ["2", "P1", ""]));
    expect(again.json).toMatchObject({ batchId: null, counts: { unchanged: 3 } });
    const unlink = await client.commit("product_pdvs", table(head, ["1", "P2", "Desvincular"]));
    expect(unlink.json.counts).toMatchObject({ update: 1 });
    expect(count(h, "SELECT COUNT(*) AS n FROM product_pdvs")).toBe(2);
  });

  it("nunca cria PDV nem Produto, recusa par repetido, ação inválida e item inativo", async () => {
    h.company.sqlite.exec("UPDATE products SET active=0 WHERE sku='P2'");
    const response = await client.preview("product_pdvs", table(head, ["99", "P1", ""], ["1", "ZZ", ""], ["1", "P1", "talvez"], ["2", "P1", ""], ["2", "P1", ""], ["1", "P2", ""]));
    expect(response.json.counts).toMatchObject({ create: 0, errorRows: 6 });
    expect(count(h, "SELECT COUNT(*) AS n FROM pdvs")).toBe(2);
  });

  it("não desvincula quem já tem histórico de Visita", async () => {
    await client.commit("product_pdvs", table(head, ["1", "P1", ""]));
    const ids = h.company.sqlite.prepare("SELECT p.id AS pdv,pr.id AS product FROM pdvs p,products pr WHERE p.clifor='1' AND pr.sku='P1'").get() as { pdv: string; product: string };
    // O histórico real exige Visita e evento; aqui só importa que o vínculo é apontado por uma Ruptura.
    h.company.sqlite.exec("PRAGMA foreign_keys=OFF");
    for (const trigger of h.company.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='visit_stockouts'").all() as Array<{ name: string }>) h.company.sqlite.exec(`DROP TRIGGER ${trigger.name}`);
    h.company.sqlite.prepare("INSERT INTO visit_stockouts(id,company_id,visit_id,event_id,product_id,pdv_id) VALUES ('s1','c1','v1','e1',?,?)").run(ids.product, ids.pdv);
    h.company.sqlite.exec("PRAGMA foreign_keys=ON");
    const response = await client.preview("product_pdvs", table(head, ["1", "P1", "Desvincular"]));
    expect(response.json.counts).toMatchObject({ update: 0, errorRows: 1 });
    expect(response.json.issues[0].message).toContain("Desative o Produto");
  });
});
