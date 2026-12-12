import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { DEGUSTATION_MAX_PDF_BYTES, DEGUSTATION_PENDING_CAP } from "../src/degustation-domain";
import { createTestDatabase } from "./d1-sqlite";

const COMPANY_A = "11111111-1111-4111-8111-111111111111";
const COMPANY_B = "22222222-2222-4222-8222-222222222222";
const binding = (id: string) => `COMPANY_${id.replace(/[^a-zA-Z0-9]/g, "_").toUpperCase()}`;
const tokenHash = async (token: string) => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))).toString("base64");

const form = {
  supervisor: "Maria Souza", eventDate: "2026-12-20", startsAt: "09:00", endsAt: "13:00", city: "Campinas", address: "Rua das Flores, 100", storeName: "Loja Centro",
  clifor: "12345", productEvent: "Degustação de lançamento", seller: "João Lima", promoter: "Ana Costa",
  justification: "Loja pediu evento de lançamento para aumentar giro do produto neste fim de semana.",
};
function pdfBytes(size = 3000) { const bytes = new Uint8Array(size).map((_, index) => (index * 7 + 5) % 251); bytes.set(new TextEncoder().encode("%PDF-1.7\n")); return bytes; }
function submission(overrides: Record<string, string> = {}, file: Blob | null = new File([pdfBytes()], "Pedidos Loja.pdf", { type: "application/pdf" }), token = "token-ok") {
  const body = new FormData();
  for (const [key, value] of Object.entries({ ...form, ...overrides })) body.set(key, value);
  if (file) body.set("ordersPdf", file);
  if (token) body.set("cf-turnstile-response", token);
  return { method: "POST", body };
}

let control: ReturnType<typeof createTestDatabase>;
let tenantA: ReturnType<typeof createTestDatabase>;
let tenantB: ReturnType<typeof createTestDatabase>;
let env: Record<string, unknown>;
const cookies: Record<string, string> = {};

async function seedCompany(id: string, name: string, tenant: ReturnType<typeof createTestDatabase>, users: Array<[string, string]>) {
  control.sqlite.exec(`INSERT INTO customers(id,name) VALUES ('cu-${id}','${name}');
    INSERT INTO companies(id,name,customer_id,d1_binding_name,d1_provisioned) VALUES ('${id}','${name}','cu-${id}','${binding(id)}',1);`);
  tenant.sqlite.exec(`INSERT INTO customers(id,name) VALUES ('cu-${id}','${name}'); INSERT INTO companies(id,name,customer_id) VALUES ('${id}','${name}','cu-${id}');`);
  for (const [username, role] of users) {
    const userId = `${id.slice(0, 4)}-${role}`;
    control.sqlite.exec(`INSERT INTO auth_users(id,company_id,username,username_key,role,active,password_hash) VALUES ('${userId}','${id}','${username}','${username.toLowerCase()}','${role}',1,'x')`);
    tenant.sqlite.exec(`INSERT INTO users(id,company_id,username,username_key,role,active) VALUES ('${userId}','${id}','${username}','${username.toLowerCase()}','${role}',1)`);
    const token = `token-${userId}`;
    control.sqlite.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES (?,?,?,'2099-01-01 00:00:00')").run(`s-${userId}`, userId, await tokenHash(token));
    cookies[userId] = `session=${token}`;
  }
}

const call = (path: string, init: RequestInit = {}, as?: string) =>
  app.request(path, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), ...(as ? { cookie: cookies[as] } : {}) } }, env);

beforeEach(async () => {
  control = createTestDatabase(); tenantA = createTestDatabase(); tenantB = createTestDatabase();
  await seedCompany(COMPANY_A, "Empresa A", tenantA, [["Admin A", "admin"], ["Super A", "supervisor"], ["Dir A", "diretoria"], ["Promo A", "promotor"]]);
  await seedCompany(COMPANY_B, "Empresa B", tenantB, [["Admin B", "admin"]]);
  env = { DB: control.d1, [binding(COMPANY_A)]: tenantA.d1, [binding(COMPANY_B)]: tenantB.d1, TURNSTILE_SITE_KEY: "site-key", TURNSTILE_SECRET: "secret" };
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true, action: "degustation_request", hostname: "localhost" }))));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const adminA = () => `${COMPANY_A.slice(0, 4)}-admin`;
async function submitOk(company = COMPANY_A) {
  const response = await call(`/api/public/degustation/${company}`, submission());
  expect(response.status).toBe(201);
  return (await response.json() as { receipt: string }).receipt;
}
async function firstRequestId(db = tenantA) { return (db.sqlite.prepare("SELECT id FROM degustation_requests ORDER BY created_at LIMIT 1").get() as { id: string }).id; }

describe("link público", () => {
  it("informa a Empresa, a site key e se o envio está disponível", async () => {
    const config = await (await call(`/api/public/degustation/${COMPANY_A}/config`)).json() as Record<string, unknown>;
    expect(config).toMatchObject({ companyName: "Empresa A", siteKey: "site-key", available: true, maxPdfBytes: DEGUSTATION_MAX_PDF_BYTES });
    expect(JSON.stringify(config)).not.toContain("secret");
  });
  it("não oferece envio sem o segredo do Turnstile e nunca expõe a chave", async () => {
    env.TURNSTILE_SECRET = undefined;
    expect(await (await call(`/api/public/degustation/${COMPANY_A}/config`)).json()).toMatchObject({ available: false, siteKey: null });
    expect((await call(`/api/public/degustation/${COMPANY_A}`, submission())).status).toBe(503);
    expect(tenantA.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_requests").get()).toEqual({ n: 0 });
  });
  it("responde 404 para Empresa inexistente, suspensa ou com identificador malformado", async () => {
    expect((await call("/api/public/degustation/nao-e-uuid/config")).status).toBe(404);
    expect((await call("/api/public/degustation/33333333-3333-4333-8333-333333333333/config")).status).toBe(404);
    control.sqlite.exec(`UPDATE companies SET status='suspended' WHERE id='${COMPANY_A}'`);
    expect((await call(`/api/public/degustation/${COMPANY_A}/config`)).status).toBe(404);
  });
});

describe("envio da solicitação", () => {
  it("grava no banco da Empresa do link e devolve o código de acompanhamento", async () => {
    const receipt = await submitOk();
    expect(receipt).toMatch(/^[2-9A-HJ-NP-Z]{5}(-[2-9A-HJ-NP-Z]{5}){3}$/);
    expect(tenantA.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_requests").get()).toEqual({ n: 1 });
    expect(tenantB.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_requests").get()).toEqual({ n: 0 });
    const row = tenantA.sqlite.prepare("SELECT receipt_hash,pdf_filename,status FROM degustation_requests").get() as { receipt_hash: string; pdf_filename: string; status: string };
    expect(row.receipt_hash).not.toContain(receipt);
    expect(row).toMatchObject({ pdf_filename: "Pedidos-Loja.pdf", status: "PENDING" });
  });
  it("valida o Turnstile no servidor com ação e host", async () => {
    const fetchMock = vi.mocked(fetch);
    await submitOk();
    const sent = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
    expect(sent).toMatchObject({ secret: "secret", response: "token-ok" });
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ success: true, action: "degustation_request", hostname: "outro.dev" })));
    expect((await call(`/api/public/degustation/${COMPANY_A}`, submission())).status).toBe(403);
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ success: false })));
    expect((await call(`/api/public/degustation/${COMPANY_A}`, submission())).status).toBe(403);
    fetchMock.mockImplementation(async () => { throw new Error("rede"); });
    expect((await call(`/api/public/degustation/${COMPANY_A}`, submission())).status).toBe(503);
    expect((await call(`/api/public/degustation/${COMPANY_A}`, submission({}, undefined, ""))).status).toBe(403);
  });
  it("exige o PDF, de verdade PDF e de até 5 MB", async () => {
    expect((await call(`/api/public/degustation/${COMPANY_A}`, submission({}, null))).status).toBe(400);
    expect((await call(`/api/public/degustation/${COMPANY_A}`, submission({}, new File(["<html>não sou pdf</html>"], "pedidos.pdf")))).status).toBe(400);
    expect((await call(`/api/public/degustation/${COMPANY_A}`, submission({}, new File([pdfBytes()], "pedidos.txt")))).status).toBe(400);
    expect((await call(`/api/public/degustation/${COMPANY_A}`, submission({}, new File([pdfBytes(DEGUSTATION_MAX_PDF_BYTES + 1)], "grande.pdf")))).status).toBe(413);
    expect((await call(`/api/public/degustation/${COMPANY_A}`, submission({}, new File([pdfBytes(DEGUSTATION_MAX_PDF_BYTES)], "limite.pdf")))).status).toBe(201);
  });
  it("recusa justificativa curta e campo vazio sem gravar nada", async () => {
    const short = await call(`/api/public/degustation/${COMPANY_A}`, submission({ justification: "curta" }));
    expect(short.status).toBe(400);
    expect(await short.json()).toEqual({ error: "A justificativa precisa ter pelo menos 50 caracteres." });
    expect((await call(`/api/public/degustation/${COMPANY_A}`, submission({ seller: "" }))).status).toBe(400);
    expect(tenantA.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_requests").get()).toEqual({ n: 0 });
  });
  it("bloqueia explicitamente quando a Empresa tem pedidos pendentes demais", async () => {
    const insert = tenantA.sqlite.prepare(`INSERT INTO degustation_requests(id,company_id,receipt_hash,supervisor,event_date,starts_at,ends_at,city,address,store_name,clifor,product_event,seller,promoter,justification,pdf_filename,pdf_size,pdf_chunks,pdf_sha256)
      VALUES (?,?,?,'s','2026-12-20','09:00','10:00','c','a','l','c','p','v','p',?, 'a.pdf',10,1,'h')`);
    for (let index = 0; index < DEGUSTATION_PENDING_CAP; index += 1) insert.run(`r${index}`, COMPANY_A, `h${index}`, "j".repeat(60));
    const blocked = await call(`/api/public/degustation/${COMPANY_A}`, submission());
    expect(blocked.status).toBe(503);
    expect((await blocked.json() as { error: string }).error).toMatch(/aguardando análise/);
  });
});

describe("acompanhamento pelo código", () => {
  it("mostra a situação sem expor dados internos nem do vendedor", async () => {
    const receipt = await submitOk();
    const response = await call(`/api/public/degustation/${COMPANY_A}/status?receipt=${receipt.toLowerCase().replaceAll("-", "")}`);
    expect(response.status).toBe(200);
    const { request } = await response.json() as { request: Record<string, unknown> };
    expect(request).toMatchObject({ status: "PENDING", store_name: "Loja Centro", decision_note: null });
    expect(Object.keys(request)).not.toEqual(expect.arrayContaining(["id", "seller", "justification", "pdf_filename"]));
  });
  it("não revela pedidos de outra Empresa, nem diferencia código errado de inexistente", async () => {
    const receipt = await submitOk();
    expect((await call(`/api/public/degustation/${COMPANY_B}/status?receipt=${receipt}`)).status).toBe(404);
    expect((await call(`/api/public/degustation/${COMPANY_A}/status?receipt=ABCDE-FGHJK-LMNPQ-RSTUV`)).status).toBe(404);
    expect((await call(`/api/public/degustation/${COMPANY_A}/status?receipt=curto`)).status).toBe(400);
    expect((await call(`/api/public/degustation/${COMPANY_A}/status`)).status).toBe(400);
  });
  it("mostra a decisão e o motivo depois da análise", async () => {
    const receipt = await submitOk();
    const id = await firstRequestId();
    expect((await call(`/api/degustation/requests/${id}/decision`, { method: "PATCH", body: JSON.stringify({ status: "REJECTED", note: "Fora do calendário" }) }, adminA())).status).toBe(200);
    const { request } = await (await call(`/api/public/degustation/${COMPANY_A}/status?receipt=${receipt}`)).json() as { request: Record<string, unknown> };
    expect(request).toMatchObject({ status: "REJECTED", decision_note: "Fora do calendário" });
  });
});

describe("análise pelo Admin", () => {
  it("exige login", async () => {
    await submitOk();
    expect((await call("/api/degustation/requests")).status).toBe(401);
    expect((await call("/api/degustation/requests/x/pdf")).status).toBe(401);
    expect((await call("/api/degustation/requests/x/decision", { method: "PATCH", body: "{}" })).status).toBe(401);
  });
  it("nega lista, PDF e decisão a Supervisor, Diretoria e Promotor", async () => {
    await submitOk();
    const id = await firstRequestId();
    for (const role of ["supervisor", "diretoria", "promotor"]) {
      const user = `${COMPANY_A.slice(0, 4)}-${role}`;
      expect((await call("/api/degustation/requests", {}, user)).status).toBe(403);
      expect((await call(`/api/degustation/requests/${id}/pdf`, {}, user)).status).toBe(403);
      expect((await call(`/api/degustation/requests/${id}/decision`, { method: "PATCH", body: JSON.stringify({ status: "APPROVED", note: "tentativa" }) }, user)).status).toBe(403);
    }
    expect(tenantA.sqlite.prepare("SELECT status FROM degustation_requests WHERE id=?").get(id)).toEqual({ status: "PENDING" });
  });
  it("lista só pedidos da própria Empresa, filtra por situação e busca", async () => {
    await submitOk(); await submitOk(COMPANY_B);
    const list = await (await call("/api/degustation/requests", {}, adminA())).json() as { items: Array<{ store_name: string }>; hasMore: boolean };
    expect(list.items).toHaveLength(1);
    expect((await (await call("/api/degustation/requests?status=APPROVED", {}, adminA())).json() as { items: unknown[] }).items).toHaveLength(0);
    expect((await (await call("/api/degustation/requests?q=centro", {}, adminA())).json() as { items: unknown[] }).items).toHaveLength(1);
    expect((await (await call("/api/degustation/requests?q=padaria", {}, adminA())).json() as { items: unknown[] }).items).toHaveLength(0);
    expect((await (await call("/api/degustation/requests?page=abc&status=lixo", {}, adminA())).json() as { items: unknown[] }).items).toHaveLength(1);
  });
  it("entrega o PDF idêntico, como anexo privado, e só para a Empresa dona", async () => {
    await submitOk();
    const id = await firstRequestId();
    const response = await call(`/api/degustation/requests/${id}/pdf`, {}, adminA());
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="Pedidos-Loja.pdf"');
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await response.arrayBuffer()).equals(Buffer.from(pdfBytes()))).toBe(true);
    expect((await call(`/api/degustation/requests/${id}/pdf`, {}, `${COMPANY_B.slice(0, 4)}-admin`)).status).toBe(404);
    expect((await call("/api/degustation/requests/nao-e-id/pdf", {}, adminA())).status).toBe(404);
  });
  it("avisa quando o anexo está incompleto em vez de entregar arquivo quebrado", async () => {
    await submitOk();
    const id = await firstRequestId();
    tenantA.sqlite.exec("DELETE FROM degustation_pdf_chunks");
    expect((await call(`/api/degustation/requests/${id}/pdf`, {}, adminA())).status).toBe(500);
  });
  it("registra a decisão com autor e motivo, e só decide uma vez", async () => {
    await submitOk();
    const id = await firstRequestId();
    expect((await call(`/api/degustation/requests/${id}/decision`, { method: "PATCH", body: JSON.stringify({ status: "APPROVED", note: "ok" }) }, adminA())).status).toBe(400);
    expect((await call(`/api/degustation/requests/${id}/decision`, { method: "PATCH", body: JSON.stringify({ status: "PENDING", note: "motivo ok" }) }, adminA())).status).toBe(400);
    expect((await call(`/api/degustation/requests/${id}/decision`, { method: "PATCH", body: "isso não é json" }, adminA())).status).toBe(400);
    expect((await call(`/api/degustation/requests/${id}/decision`, { method: "PATCH", body: JSON.stringify({ status: "APPROVED", note: "Dentro da política" }) }, adminA())).status).toBe(200);
    expect(tenantA.sqlite.prepare("SELECT status,decision_note,decided_by FROM degustation_requests WHERE id=?").get(id)).toEqual({ status: "APPROVED", decision_note: "Dentro da política", decided_by: adminA() });
    expect((await call(`/api/degustation/requests/${id}/decision`, { method: "PATCH", body: JSON.stringify({ status: "REJECTED", note: "Mudei de ideia" }) }, adminA())).status).toBe(409);
    const approved = await (await call("/api/degustation/requests?status=APPROVED", {}, adminA())).json() as { items: Array<{ reviewer_name: string }> };
    expect(approved.items[0].reviewer_name).toBe("Admin A");
  });
  it("Admin de outra Empresa não decide o pedido", async () => {
    await submitOk();
    const id = await firstRequestId();
    const response = await call(`/api/degustation/requests/${id}/decision`, { method: "PATCH", body: JSON.stringify({ status: "APPROVED", note: "indevido" }) }, `${COMPANY_B.slice(0, 4)}-admin`);
    expect(response.status).toBe(409);
    expect(tenantA.sqlite.prepare("SELECT status FROM degustation_requests WHERE id=?").get(id)).toEqual({ status: "PENDING" });
  });
});
