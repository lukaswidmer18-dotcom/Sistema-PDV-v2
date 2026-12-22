import { beforeEach, describe, expect, it } from "vitest";
import { OTHER_COMPANY_MARK, OUT_OF_SCOPE_MARK, OWN_MARK, POISON_MARK, buildIsolationWorld, today, type IsolationWorld } from "./isolation-seed";

/**
 * Prova de isolamento (ADR 0004): com a sessão da Empresa A, nenhum endpoint operacional devolve dado da
 * Empresa B nem dado operacional do banco de controle, e nenhum id da B alcança a B.
 */
let w: IsolationWorld;
beforeEach(() => { w = buildIsolationWorld(); });

const day = today();
type Read = { path: string; own?: string };

/** Leituras do Admin. `own` é uma marca que prova que a resposta não está vazia por acaso. */
const ADMIN_READS: Read[] = [
  { path: "/api/regions", own: OWN_MARK },
  { path: "/api/pdvs", own: OWN_MARK },
  { path: "/api/pdvs?page=1&pageSize=100", own: OWN_MARK },
  { path: `/api/pdvs?q=${OWN_MARK}`, own: OWN_MARK },
  { path: `/api/products?q=${OWN_MARK}`, own: OWN_MARK },
  { path: `/api/users?q=${OWN_MARK}`, own: OWN_MARK },
  { path: "/api/products", own: OWN_MARK },
  { path: "/api/users", own: OWN_MARK },
  { path: "/api/promoters", own: OWN_MARK },
  { path: "/api/routes", own: OWN_MARK },
  { path: `/api/visits?from=${day}&to=${day}`, own: OWN_MARK },
  { path: "/api/review", own: OWN_MARK },
  { path: "/api/summary" },
  { path: `/api/performance?from=${day}&to=${day}` },
  { path: "/api/gps/live", own: OWN_MARK },
  { path: `/api/gps/history?date=${day}`, own: OWN_MARK },
  { path: "/api/gps/access-log", own: OWN_MARK },
  { path: "/api/degustation/requests", own: OWN_MARK },
  { path: "/api/checklist/config", own: OWN_MARK },
  { path: "/api/form-fields/config", own: OWN_MARK },
  { path: "/api/frequency/overdue" },
  { path: "/api/frequency/settings" },
  { path: "/api/frequency/summary" },
  { path: "/api/imports" },
  { path: "/api/devices", own: OWN_MARK },
  { path: "/api/queue/refusals" },
  { path: "/api/score/config" },
  { path: "/api/setup-status" },
];

/** Leituras que só o Promotor faz. */
const PROMOTER_READS: Read[] = [
  { path: "/api/me" },
  { path: "/api/journeys/current" },
  { path: "/api/field/package", own: OWN_MARK },
  { path: "/api/me/month" },
];

function expectNoForeignData(text: string) {
  expect(text).not.toContain(OTHER_COMPANY_MARK);
  expect(text).not.toContain(POISON_MARK);
}

describe("a Empresa A só lê dado da Empresa A", () => {
  it("semeia marcas distintas nas três bases, para o teste não passar por vazio", () => {
    const count = (db: { prepare: (sql: string) => { get: (...p: string[]) => unknown } }, mark: string) =>
      (db.prepare("SELECT COUNT(*) AS n FROM pdvs WHERE name LIKE ?").get(`${mark}%`) as { n: number }).n;
    expect(count(w.h.company.sqlite, OWN_MARK)).toBeGreaterThan(0);
    expect(count(w.h.control.sqlite, POISON_MARK)).toBeGreaterThan(0);
    expect(count(w.b.db, OTHER_COMPANY_MARK)).toBeGreaterThan(0);
  });

  for (const read of ADMIN_READS) {
    it(`Admin: GET ${read.path.split("?")[0]} não devolve dado da B nem do banco de controle`, async () => {
      const result = await w.h.request(read.path, { token: w.a.admin.token });
      expect(result.status, result.text.slice(0, 200)).toBe(200);
      expectNoForeignData(result.text);
      if (read.own) expect(result.text).toContain(read.own);
    });
  }

  for (const read of PROMOTER_READS) {
    it(`Promotor: GET ${read.path} não devolve dado da B nem do banco de controle`, async () => {
      const result = await w.h.request(read.path, { token: w.a.promotor.token });
      expect(result.status, result.text.slice(0, 200)).toBe(200);
      expectNoForeignData(result.text);
    });
  }

  it("Admin: buscar pela marca da B ou do banco de controle nas listas paginadas não acha nada", async () => {
    for (const path of ["/api/pdvs", "/api/products", "/api/users"]) {
      for (const mark of [OTHER_COMPANY_MARK, POISON_MARK]) {
        const result = await w.h.request(`${path}?q=${mark}&page=1&pageSize=100`, { token: w.a.admin.token });
        expect(result.status, result.text.slice(0, 200)).toBe(200);
        const rows = Object.values(result.json).find(Array.isArray) as unknown[];
        expect(rows, `${path} ?q=${mark}`).toEqual([]);
      }
    }
  });

  it("Admin: sugestões de PDV para a Rota vêm só da Empresa A", async () => {
    const result = await w.h.request(`/api/frequency/suggestions?promoterId=${w.a.ids.promoter}&date=${day}`, { token: w.a.admin.token });
    expect(result.status, result.text.slice(0, 200)).toBe(200);
    expectNoForeignData(result.text);
  });
});

/** O que a B tem, para provar que nenhuma escrita da A mexeu nela. */
const B_TABLES = ["regions", "users", "pdvs", "products", "product_pdvs", "routes", "route_stops", "journeys", "visits", "visit_review_flags", "degustation_requests", "degustation_pdf_chunks", "user_devices", "device_release_requests", "device_events", "live_locations", "checklist_items", "form_field_configs", "import_batches", "visit_scores", "visit_events", "visit_photos"] as const;
function fingerprint(db: { prepare: (sql: string) => { all: () => unknown[] } }) {
  return JSON.stringify(B_TABLES.map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()));
}

describe("id da Empresa B com a sessão da A devolve 404 e não altera a B", () => {
  type Attack = { name: string; method: string; path: (b: IsolationWorld["b"]["ids"]) => string; body?: unknown; as?: "admin" | "promotor" };
  const attacks: Attack[] = [
    { name: "editar Região", method: "PATCH", path: (b) => `/api/regions/${b.region}`, body: { name: `${OTHER_COMPANY_MARK} invadida` } },
    { name: "impacto de mover Região do usuário", method: "GET", path: (b) => `/api/users/${b.promoter}/region-impact?regionId=rg-home` },
    { name: "editar usuário", method: "PATCH", path: (b) => `/api/users/${b.promoter}`, body: { active: false } },
    { name: "apagar usuário", method: "DELETE", path: (b) => `/api/users/${b.promoter}` },
    { name: "redefinir senha de usuário", method: "POST", path: (b) => `/api/users/${b.promoter}/reset-password` },
    { name: "editar PDV", method: "PATCH", path: (b) => `/api/pdvs/${b.pdv}`, body: { name: `${OTHER_COMPANY_MARK} invadido` } },
    { name: "apagar PDV", method: "DELETE", path: (b) => `/api/pdvs/${b.pdv}` },
    { name: "impacto de mover PDV", method: "GET", path: (b) => `/api/pdvs/${b.pdv}/region-impact?regionId=rg-home` },
    { name: "ler Produtos do PDV", method: "GET", path: (b) => `/api/pdvs/${b.pdv}/products` },
    { name: "trocar Produtos do PDV", method: "PUT", path: (b) => `/api/pdvs/${b.pdv}/products`, body: { productIds: [] } },
    { name: "editar Produto", method: "PATCH", path: (b) => `/api/products/${b.product}`, body: { name: `${OTHER_COMPANY_MARK} invadido` } },
    { name: "resolver Revisão", method: "PATCH", path: (b) => `/api/review/${b.flag}/resolve`, body: { note: "Resolvido pela Empresa errada" } },
    { name: "ler fotos da Visita", method: "GET", path: (b) => `/api/visits/${b.visit}/photos` },
    { name: "ler nota da Visita", method: "GET", path: (b) => `/api/visits/${b.visit}/score` },
    { name: "recalcular nota da Visita", method: "POST", path: (b) => `/api/visits/${b.visit}/score/recalculate` },
    { name: "ler registros de formulário da Visita", method: "GET", path: (b) => `/api/visits/${b.visit}/form-records` },
    { name: "baixar PDF da Degustação", method: "GET", path: (b) => `/api/degustation/requests/${b.degustation}/pdf` },
    { name: "decidir Degustação", method: "PATCH", path: (b) => `/api/degustation/requests/${b.degustation}/decision`, body: { status: "APPROVED", note: "Aprovada pela Empresa errada" } },
    { name: "excluir PDF da Degustação", method: "DELETE", path: (b) => `/api/degustation/requests/${b.degustation}/pdf` },
    { name: "liberar pedido de Aparelho", method: "POST", path: (b) => `/api/devices/requests/${b.deviceRequest}/grant` },
    { name: "recusar pedido de Aparelho", method: "POST", path: (b) => `/api/devices/requests/${b.deviceRequest}/dismiss` },
    { name: "desvincular Aparelho de usuário", method: "POST", path: (b) => `/api/devices/users/${b.promoter}/unbind` },
    { name: "histórico de Aparelhos de usuário", method: "GET", path: (b) => `/api/devices/users/${b.promoter}/history` },
    { name: "Promotor encerra Jornada", method: "PATCH", path: (b) => `/api/journeys/${b.journey}/finish`, body: { latitude: -23.5, longitude: -46.6 }, as: "promotor" },
    { name: "Promotor conclui Visita", method: "PATCH", path: (b) => `/api/visits/${b.visit}/finish`, body: { boxesGenerated: 1 }, as: "promotor" },
    { name: "Promotor marca Visita incompleta", method: "PATCH", path: (b) => `/api/visits/${b.visit}/incomplete`, body: { reason: "Loja fechada na hora da Visita" }, as: "promotor" },
    { name: "Promotor envia registro de formulário", method: "POST", path: (b) => `/api/visits/${b.visit}/form-records`, body: { kind: "validity", productId: "qualquer", clientId: crypto.randomUUID() }, as: "promotor" },
    { name: "Promotor apaga registro de formulário", method: "DELETE", path: (b) => `/api/visits/${b.visit}/form-records/qualquer`, as: "promotor" },
    { name: "Promotor apaga foto", method: "DELETE", path: (b) => `/api/visits/${b.visit}/photos/qualquer`, as: "promotor" },
  ];

  for (const attack of attacks) {
    it(`${attack.name}: 404 e a B não muda`, async () => {
      const before = fingerprint(w.b.db);
      const token = attack.as === "promotor" ? w.a.promotor.token : w.a.admin.token;
      const result = await w.h.request(attack.path(w.b.ids), { method: attack.method, body: attack.body, token });
      expect(result.status, result.text.slice(0, 200)).toBe(404);
      expect(fingerprint(w.b.db)).toBe(before);
    });
  }
});

describe("id da Empresa B dentro do corpo da requisição da A é recusado e nada é gravado", () => {
  const future = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  type Body = { name: string; method: string; path: (a: IsolationWorld["a"]["ids"]) => string; body: (b: IsolationWorld["b"]["ids"], a: IsolationWorld["a"]) => unknown; as?: "admin" | "promotor" };
  const attempts: Body[] = [
    { name: "Rota com Promotor e PDV da B", method: "POST", path: () => "/api/routes", body: (b) => ({ promoterId: b.promoter, routeDate: future, pdvIds: [b.pdv] }) },
    { name: "Rota com Promotor da A e PDV da B", method: "POST", path: () => "/api/routes", body: (b, a) => ({ promoterId: a.promotor.id, routeDate: future, pdvIds: [b.pdv] }) },
    { name: "Visita num PDV da B", method: "POST", path: () => "/api/visits", body: (b) => ({ pdvId: b.pdv }), as: "promotor" },
    { name: "PDV novo numa Região da B", method: "POST", path: () => "/api/pdvs", body: (b) => ({ name: "PDV invasor", clifor: "invasor-1", regionId: b.region }) },
    { name: "usuário novo numa Região da B", method: "POST", path: () => "/api/users", body: (b) => ({ username: "Invasor Teste", role: "promotor", regionId: b.region }) },
    { name: "mover usuário da A para Região da B", method: "PATCH", path: (a) => `/api/users/${a.promoter}`, body: (b) => ({ regionId: b.region }) },
    { name: "mover PDV da A para Região da B", method: "PATCH", path: (a) => `/api/pdvs/${a.pdv}`, body: (b) => ({ regionId: b.region }) },
    { name: "ligar Produto da B a PDV da A", method: "PUT", path: (a) => `/api/pdvs/${a.pdv}/products`, body: (b) => ({ productIds: [b.product] }) },
  ];

  for (const attempt of attempts) {
    it(`${attempt.name}: 4xx e nem a A nem a B mudam`, async () => {
      const beforeA = fingerprint(w.h.company.sqlite);
      const beforeB = fingerprint(w.b.db);
      const token = attempt.as === "promotor" ? w.a.promotor.token : w.a.admin.token;
      const result = await w.h.request(attempt.path(w.a.ids), { method: attempt.method, body: attempt.body(w.b.ids, w.a), token });
      expect(result.status, result.text.slice(0, 200)).toBeGreaterThanOrEqual(400);
      expect(result.status, result.text.slice(0, 200)).toBeLessThan(500);
      expect(fingerprint(w.h.company.sqlite)).toBe(beforeA);
      expect(fingerprint(w.b.db)).toBe(beforeB);
    });
  }
});

describe("Supervisor só alcança a Região dele", () => {
  it("vê a Visita da Região dele, e nada da outra Região da própria Empresa", async () => {
    const visits = await w.h.request(`/api/visits?from=${day}&to=${day}`, { token: w.a.supervisor.token });
    expect(visits.status, visits.text.slice(0, 200)).toBe(200);
    expect(visits.text).toContain("Loja Casa");
    expect(visits.text).not.toContain(OUT_OF_SCOPE_MARK);
    expectNoForeignData(visits.text);
  });

  for (const read of ADMIN_READS) {
    it(`GET ${read.path.split("?")[0]} não vaza a Região fora do alcance, a B nem o banco de controle`, async () => {
      const result = await w.h.request(read.path, { token: w.a.supervisor.token });
      expect([200, 403], result.text.slice(0, 200)).toContain(result.status);
      expect(result.text).not.toContain(OUT_OF_SCOPE_MARK);
      expectNoForeignData(result.text);
    });
  }

  it("não alcança por id a Visita, a Revisão nem o Aparelho da Região fora do alcance", async () => {
    const ids = w.a.ids;
    const before = fingerprint(w.h.company.sqlite);
    const attempts = [
      w.h.request(`/api/review/${ids.flag}/resolve`, { method: "PATCH", body: { note: "Tentativa do Supervisor de outra Região" }, token: w.a.supervisor.token }),
      w.h.request(`/api/visits/${ids.visit}/photos`, { token: w.a.supervisor.token }),
      w.h.request(`/api/visits/${ids.visit}/score`, { token: w.a.supervisor.token }),
    ];
    for (const result of await Promise.all(attempts)) expect([403, 404], result.text.slice(0, 200)).toContain(result.status);
    expect(fingerprint(w.h.company.sqlite)).toBe(before);
  });
});

describe("Diretoria só recebe agregado", () => {
  const individual = ["Promotor", "Loja", "clifor-", "Supervisor", "Android"];

  for (const read of ADMIN_READS) {
    it(`GET ${read.path.split("?")[0]} não devolve linha individual, dado da B nem do banco de controle`, async () => {
      const result = await w.h.request(read.path, { token: w.a.diretoria.token });
      expect([200, 403], result.text.slice(0, 200)).toContain(result.status);
      expectNoForeignData(result.text);
      if (result.status === 200) for (const word of individual) expect(result.text, `palavra individual: ${word}`).not.toContain(word);
    });
  }

  it("Diretoria não alcança lista nem detalhe individual", async () => {
    for (const path of ["/api/pdvs", "/api/users", "/api/promoters", `/api/visits?from=${day}&to=${day}`, "/api/gps/live", "/api/review", "/api/degustation/requests", "/api/devices"]) {
      const result = await w.h.request(path, { token: w.a.diretoria.token });
      expect(result.status, `${path}: ${result.text.slice(0, 120)}`).toBe(403);
    }
  });
});
