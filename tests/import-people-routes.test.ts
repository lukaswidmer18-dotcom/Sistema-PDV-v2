import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { IMPORT_LIMITS } from "../src/import-domain";
import { addSecondCompany, count, futureDay, importClient, table } from "./import-harness";

let h: AppHarness;
let admin: TestUser;
let client: ReturnType<typeof importClient>;
beforeEach(async () => {
  h = createAppHarness();
  admin = h.addUser({ role: "admin", username: "Admin Teste" });
  client = importClient(h, admin.token);
  await client.commit("regions", table(["Nome"], ["Região Norte"], ["Região Sul"]));
});
afterEach(() => vi.restoreAllMocks());

const head = ["Nome", "Região", "Usuário"];

describe("Promotores em lote", () => {
  it("a prévia não grava usuário nem gera senha", async () => {
    const response = await client.preview("promoters", table(head, ["Maria Exemplo", "Região Norte", ""]));
    expect(response.json).toMatchObject({ canCommit: true, counts: { create: 1 } });
    expect(JSON.stringify(response.json)).not.toMatch(/temporaryPassword|credentials/);
    expect(count(h, "SELECT COUNT(*) AS n FROM users WHERE role='promotor'")).toBe(0);
  });

  it("cria com senha provisória mostrada uma vez, só o hash no banco, e o Promotor consegue entrar", async () => {
    const response = await client.commit("promoters", table(head, ["Maria Exemplo", "Região Norte", ""], ["João Exemplo", "região sul", "joao.exemplo"]));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const { credentials } = response.json as { credentials: Array<{ name: string; username: string; temporaryPassword: string }> };
    expect(credentials.map((item) => item.username)).toEqual(["Maria Exemplo", "joao.exemplo"]);
    for (const item of credentials) expect(item.temporaryPassword).toMatch(/^[A-Za-z2-9]{10}$/);
    expect(new Set(credentials.map((item) => item.temporaryPassword)).size).toBe(2);

    const stored = h.company.sqlite.prepare("SELECT username,role,region_id IS NOT NULL AS has_region,password_hash,must_change_password,temporary_password_expires_at FROM users WHERE role='promotor' ORDER BY username").all() as Array<Record<string, unknown>>;
    expect(stored).toHaveLength(2);
    for (const row of stored) {
      expect(row).toMatchObject({ role: "promotor", has_region: 1, must_change_password: 1 });
      expect(String(row.password_hash)).toMatch(/^pbkdf2\$/);
      const days = (Date.parse(`${String(row.temporary_password_expires_at).replace(" ", "T")}Z`) - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(6.9);
      expect(days).toBeLessThan(7.1);
    }
    const everywhere = JSON.stringify([h.company.sqlite.prepare("SELECT * FROM import_batches").all(), (await client.list()).json, h.control.sqlite.prepare("SELECT * FROM auth_users").all(), stored]);
    for (const item of credentials) expect(everywhere).not.toContain(item.temporaryPassword);
    expect(h.control.sqlite.prepare("SELECT username,role,must_change_password FROM auth_users WHERE username_key='maria exemplo'").get()).toEqual({ username: "Maria Exemplo", role: "promotor", must_change_password: 1 });

    const login = await h.request("/api/login", { method: "POST", body: { username: "Maria Exemplo", password: credentials[0].temporaryPassword, deviceId: "11111111-1111-4111-8111-111111111111" } });
    expect(login.status).toBe(200);
    expect(login.json.user).toMatchObject({ role: "promotor", mustChangePassword: true });
  });

  it("não guarda a senha em log", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const logged = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const response = await client.commit("promoters", table(head, ["Maria Exemplo", "Região Norte", ""]));
    const password = response.json.credentials[0].temporaryPassword as string;
    expect(JSON.stringify([...spy.mock.calls, ...logged.mock.calls])).not.toContain(password);
  });

  it("a planilha só cria: reenviar acusa 'já existe' e não duplica nem gera outra senha", async () => {
    await client.commit("promoters", table(head, ["Maria Exemplo", "Região Norte", ""]));
    const again = await client.commit("promoters", table(head, ["MARIA exemplo", "Região Norte", ""]));
    expect(again.json).toMatchObject({ batchId: null, credentials: [], counts: { create: 0, errorRows: 1 } });
    expect(again.json.rowErrors[0].message).toContain("Já existe um Promotor");
    expect(count(h, "SELECT COUNT(*) AS n FROM users WHERE role='promotor'")).toBe(1);
  });

  it("login ocupado em qualquer Empresa é 'indisponível', sem dizer onde", async () => {
    const second = addSecondCompany(h);
    await importClient(h, second.token).commit("regions", table(["Nome"], ["Região X"]));
    await importClient(h, second.token).commit("promoters", table(head, ["Maria Exemplo", "Região X", ""]));
    const response = await client.preview("promoters", table(head, ["Maria Exemplo", "Região Norte", ""], ["Admin Teste", "Região Norte", ""], ["Nova Pessoa", "Região Norte", "admin c2"]));
    expect(response.json.counts).toMatchObject({ create: 0, errorRows: 3 });
    for (const error of response.json.rowErrors) expect(error.message).toContain("Login indisponível");
    expect(JSON.stringify(response.json)).not.toContain("Empresa c2");
  });

  it("valida nome, Região, usuário e login repetido no arquivo", async () => {
    const response = await client.preview("promoters", table(head, ["A", "Região Norte", ""], ["Pessoa Dois", "", ""], ["Pessoa Três", "Região Leste", ""], ["Pessoa Quatro", "Região Norte", "x$"], ["Igual", "Região Norte", ""], ["igual", "Região Sul", ""], ["Boa Pessoa", "Região Sul", ""]));
    expect(response.json.counts).toMatchObject({ create: 1, errorRows: 6 });
  });

  it("limita a quantidade por arquivo", async () => {
    const rows = Array.from({ length: IMPORT_LIMITS.maxPromoters + 1 }, (_, index) => [`Pessoa Numero ${index}`, "Região Norte", ""]);
    const response = await client.preview("promoters", table(head, ...rows));
    expect(response.json).toMatchObject({ canCommit: false, fileErrors: [expect.stringContaining(`no máximo ${IMPORT_LIMITS.maxPromoters}`)] });
    expect((await client.commit("promoters", table(head, ...rows))).status).toBe(422);
    expect(count(h, "SELECT COUNT(*) AS n FROM users WHERE role='promotor'")).toBe(0);
  });

  it("se o acesso no banco de controle falha, a gravação é desfeita e o login não fica preso", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.control.sqlite.exec("CREATE TRIGGER falha BEFORE INSERT ON auth_users WHEN NEW.username='Falha Simulada' BEGIN SELECT RAISE(ABORT,'falha simulada'); END;");
    const file = table(head, ["Maria Exemplo", "Região Norte", ""], ["Falha Simulada", "Região Norte", ""]);
    const batchId = crypto.randomUUID();
    const response = await client.commit("promoters", file, { batchId });
    expect(response.status).toBe(500);
    expect(response.json.code).toBe("access_sync_failed");
    expect(count(h, "SELECT COUNT(*) AS n FROM users WHERE role='promotor'")).toBe(0);
    expect(h.company.sqlite.prepare("SELECT status FROM import_batches WHERE kind='promoters'").get()).toEqual({ status: "failed" });
    expect((await client.commit("promoters", file, { batchId })).json.code).toBe("batch_failed");
    h.control.sqlite.exec("DROP TRIGGER falha");
    expect((await client.commit("promoters", file)).status).toBe(200);
    expect(count(h, "SELECT COUNT(*) AS n FROM users WHERE role='promotor'")).toBe(2);
  });
});

describe("Rotas", () => {
  const routeHead = ["Promotor", "Data", "Clifor", "Ordem"];
  const day = futureDay(6);
  const day2 = futureDay(7);
  const stops = (date: string) => h.company.sqlite.prepare(`SELECT p.clifor,rs.order_index FROM route_stops rs JOIN routes r ON r.id=rs.route_id JOIN pdvs p ON p.id=rs.pdv_id
    WHERE r.route_date=? AND rs.removed_at IS NULL ORDER BY rs.order_index`).all(date);
  beforeEach(async () => {
    await client.commit("pdvs", table(["Clifor", "Nome", "Região"], ["1", "Loja 1", "Região Norte"], ["2", "Loja 2", "Região Norte"], ["3", "Loja 3", "Região Norte"], ["9", "Loja Sul", "Região Sul"]));
    await client.commit("promoters", table(head, ["Maria Exemplo", "Região Norte", ""], ["Ana Sul", "Região Sul", ""]));
  });

  it("cria a Rota na ordem das linhas e na ordem informada", async () => {
    const response = await client.commit("routes", table(routeHead, ["Maria Exemplo", day.br, "2", ""], ["Maria Exemplo", day.br, "1", ""], ["maria exemplo", day2.iso, "3", "2"], ["Maria Exemplo", day2.iso, "1", "1"]));
    expect(response.json).toMatchObject({ counts: { create: 4, errorRows: 0 }, extra: { routesCreated: 2, routesReplaced: 0 } });
    expect(stops(day.iso)).toEqual([{ clifor: "2", order_index: 1 }, { clifor: "1", order_index: 2 }]);
    expect(stops(day2.iso)).toEqual([{ clifor: "1", order_index: 1 }, { clifor: "3", order_index: 2 }]);
    expect(h.company.sqlite.prepare("SELECT created_by FROM routes LIMIT 1").get()).toEqual({ created_by: admin.id });
  });

  it("reenviar a mesma planilha não muda nada", async () => {
    const file = table(routeHead, ["Maria Exemplo", day.br, "1", ""], ["Maria Exemplo", day.br, "2", ""]);
    await client.commit("routes", file);
    const again = await client.commit("routes", file);
    expect(again.json).toMatchObject({ batchId: null, counts: { unchanged: 2 }, extra: { routesUnchanged: 1 } });
    expect(count(h, "SELECT COUNT(*) AS n FROM routes")).toBe(1);
  });

  it("o par Promotor + data substitui a lista inteira: mantém, reordena, inclui e remove sem apagar, e não mexe em outras datas", async () => {
    await client.commit("routes", table(routeHead, ["Maria Exemplo", day.br, "1", ""], ["Maria Exemplo", day.br, "2", ""], ["Maria Exemplo", day2.br, "1", ""]));
    const response = await client.commit("routes", table(routeHead, ["Maria Exemplo", day.br, "3", ""], ["Maria Exemplo", day.br, "2", ""]));
    expect(response.json).toMatchObject({ counts: { update: 2 }, extra: { routesReplaced: 1 } });
    expect(stops(day.iso)).toEqual([{ clifor: "3", order_index: 1 }, { clifor: "2", order_index: 2 }]);
    expect(stops(day2.iso)).toEqual([{ clifor: "1", order_index: 1 }]);
    const removed = h.company.sqlite.prepare("SELECT p.clifor,rs.removal_reason,rs.removed_by,rs.removed_order_index,rs.order_index<0 AS negative FROM route_stops rs JOIN pdvs p ON p.id=rs.pdv_id WHERE rs.removed_at IS NOT NULL").all();
    expect(removed).toEqual([{ clifor: "1", removal_reason: "import_replace", removed_by: admin.id, removed_order_index: 1, negative: 1 }]);
    // Outra substituição que também remove: as ordens negativas não colidem.
    const third = await client.commit("routes", table(routeHead, ["Maria Exemplo", day.br, "3", ""]));
    expect(third.status).toBe(200);
    expect(stops(day.iso)).toEqual([{ clifor: "3", order_index: 1 }]);
  });

  it("PDV que saiu da Rota volta pela planilha na mesma linha, e cada importação gera uma revisão", async () => {
    await client.commit("routes", table(routeHead, ["Maria Exemplo", day.br, "1", ""], ["Maria Exemplo", day.br, "2", ""]));
    const first = h.company.sqlite.prepare("SELECT rs.id FROM route_stops rs JOIN pdvs p ON p.id=rs.pdv_id WHERE p.clifor='1'").get() as { id: string };
    await client.commit("routes", table(routeHead, ["Maria Exemplo", day.br, "2", ""]));
    const response = await client.commit("routes", table(routeHead, ["Maria Exemplo", day.br, "1", ""], ["Maria Exemplo", day.br, "2", ""]));
    expect(response.json.counts).toMatchObject({ update: 2, errorRows: 0 });
    expect(stops(day.iso)).toEqual([{ clifor: "1", order_index: 1 }, { clifor: "2", order_index: 2 }]);
    expect(h.company.sqlite.prepare("SELECT removed_at,removal_reason FROM route_stops WHERE id=?").get(first.id)).toEqual({ removed_at: null, removal_reason: null });
    const revisions = h.company.sqlite.prepare("SELECT revision_number,source FROM route_revisions rv JOIN routes r ON r.id=rv.route_id WHERE r.route_date=? ORDER BY revision_number").all(day.iso);
    expect(revisions).toEqual([{ revision_number: 1, source: "import" }, { revision_number: 2, source: "import" }, { revision_number: 3, source: "import" }]);
  });

  it("não tira da Rota um PDV que já tem Visita", async () => {
    await client.commit("routes", table(routeHead, ["Maria Exemplo", day.br, "1", ""], ["Maria Exemplo", day.br, "2", ""]));
    const stop = h.company.sqlite.prepare("SELECT rs.id,rs.pdv_id,r.promoter_id FROM route_stops rs JOIN routes r ON r.id=rs.route_id JOIN pdvs p ON p.id=rs.pdv_id WHERE p.clifor='1'").get() as { id: string; pdv_id: string; promoter_id: string };
    h.company.sqlite.prepare("INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,status) VALUES ('v1','c1',?,?,?,'IN_PROGRESS')").run(stop.promoter_id, stop.pdv_id, stop.id);
    const response = await client.commit("routes", table(routeHead, ["Maria Exemplo", day.br, "2", ""]));
    expect(response.json.counts).toMatchObject({ update: 0, errorRows: 1 });
    expect(response.json.rowErrors[0].message).toContain("já tem Visita");
    expect(stops(day.iso)).toHaveLength(2);
  });

  it("erros de linha: Promotor, dia fechado, PDV inexistente, inativo, fora da Região, repetido, ordem", async () => {
    h.company.sqlite.exec("UPDATE pdvs SET active=0 WHERE clifor='3'");
    const past = futureDay(-3);
    const response = await client.preview("routes", table(routeHead,
      ["Ninguém", day.br, "1", ""], ["Maria Exemplo", "31/02/2027", "1", ""], ["Maria Exemplo", past.br, "1", ""], ["Maria Exemplo", day.br, "404", ""],
      ["Maria Exemplo", day.br, "3", ""], ["Maria Exemplo", day.br, "9", ""], ["Maria Exemplo", day.br, "", ""], ["Maria Exemplo", day.br, "1", "0"]));
    expect(response.json.counts).toMatchObject({ create: 0, errorRows: 8 });
    const columns = response.json.issues.filter((issue: { severity: string }) => issue.severity === "error").map((issue: { column: string }) => issue.column);
    expect(columns).toEqual(["Promotor", "Data", "Data", "Clifor", "Clifor", "Clifor", "Clifor", "Ordem"]);
    expect(response.json.issues.find((issue: { column: string; message: string }) => issue.column === "Data" && issue.message.includes("fechado"))).toBeTruthy();
  });

  it("uma linha com erro derruba a Rota inteira; as outras Rotas do arquivo gravam", async () => {
    const response = await client.commit("routes", table(routeHead, ["Maria Exemplo", day.br, "1", ""], ["Maria Exemplo", day.br, "404", ""], ["Maria Exemplo", day2.br, "2", ""]));
    expect(response.json.counts).toMatchObject({ create: 1, errorRows: 2 });
    expect(stops(day.iso)).toEqual([]);
    expect(stops(day2.iso)).toEqual([{ clifor: "2", order_index: 1 }]);
    expect(response.json.rowErrors.map((error: { line: number }) => error.line)).toEqual([2, 3]);
    expect(response.json.rowErrors[0].message).toContain("outra linha da mesma Rota");
  });

  it("recusa PDV repetido na Rota, ordem parcial e ordem repetida", async () => {
    const response = await client.preview("routes", table(routeHead,
      ["Maria Exemplo", day.br, "1", ""], ["Maria Exemplo", day.br, "1", ""],
      ["Maria Exemplo", day2.br, "1", "1"], ["Maria Exemplo", day2.br, "2", ""],
      ["Ana Sul", day.br, "9", "1"], ["Ana Sul", day.br, "9", "1"]));
    expect(response.json.counts).toMatchObject({ create: 0, errorRows: 6 });
  });

  it("avisa, e grava, PDV que já está na Rota de outro Promotor no mesmo dia", async () => {
    h.addUser({ role: "promotor", username: "Outro Promotor", regionId: (h.company.sqlite.prepare("SELECT id FROM regions WHERE name='Região Norte'").get() as { id: string }).id });
    await client.commit("promoters", table(head, ["Carlos Norte", "Região Norte", ""]));
    await client.commit("routes", table(routeHead, ["Maria Exemplo", day.br, "1", ""]));
    const response = await client.commit("routes", table(routeHead, ["Carlos Norte", day.br, "1", ""]));
    expect(response.json.counts).toMatchObject({ create: 1, warnings: 1 });
    expect(response.json.issues[0]).toMatchObject({ severity: "warning", column: "Clifor" });
    expect(count(h, "SELECT COUNT(*) AS n FROM routes")).toBe(2);
  });

  it("a gravação respeita os gatilhos de integridade (Promotor e PDV na mesma Região) e fica atômica", async () => {
    await client.commit("routes", table(routeHead, ["Maria Exemplo", day.br, "1", ""]));
    h.company.sqlite.exec("CREATE TRIGGER falha BEFORE INSERT ON route_stops WHEN NEW.order_index=2 BEGIN SELECT RAISE(ABORT,'falha simulada'); END;");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await client.commit("routes", table(routeHead, ["Maria Exemplo", day.br, "3", ""], ["Maria Exemplo", day.br, "2", ""]));
    expect(response.status).toBe(409);
    expect(stops(day.iso)).toEqual([{ clifor: "1", order_index: 1 }]);
    expect(count(h, "SELECT COUNT(*) AS n FROM route_stops WHERE removed_at IS NOT NULL")).toBe(0);
  });
});
