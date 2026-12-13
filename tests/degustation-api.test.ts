import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { DEGUSTATION_HOURLY_CAP, DEGUSTATION_MAX_PDF_BYTES, DEGUSTATION_PENDING_CAP, deriveReceiptCode } from "../src/degustation-domain";
import { createTestDatabase } from "./d1-sqlite";

const COMPANY_A = "11111111-1111-4111-8111-111111111111";
const COMPANY_B = "22222222-2222-4222-8222-222222222222";
const binding = (id: string) => `COMPANY_${id.replace(/[^a-zA-Z0-9]/g, "_").toUpperCase()}`;
const tokenHash = async (token: string) => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))).toString("base64");

const form = {
  supervisor: "Maria Souza", eventDate: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10), startsAt: "09:00", endsAt: "13:00", city: "Campinas", address: "Rua das Flores, 100", storeName: "Loja Centro",
  clifor: "12345", productEvent: "Degustação de lançamento", seller: "João Lima", promoter: "Ana Costa",
  justification: "Loja pediu evento de lançamento para aumentar giro do produto neste fim de semana.",
};
function pdfBytes(size = 3000) { const bytes = new Uint8Array(size).map((_, index) => (index * 7 + 5) % 251); bytes.set(new TextEncoder().encode("%PDF-1.7\n")); return bytes; }
/**
 * Monta o envio como o navegador faz: corpo multipart com Content-Length, e o token do Turnstile e o identificador
 * do formulário em cabeçalhos (o servidor confere os dois antes de ler o corpo).
 */
async function submission(overrides: Record<string, string> = {}, file: Blob | null = new File([pdfBytes()], "Pedidos Loja.pdf", { type: "application/pdf" }), token = "token-ok", submissionId: string | null = crypto.randomUUID()) {
  const body = new FormData();
  for (const [key, value] of Object.entries({ ...form, ...overrides })) body.set(key, value);
  if (file) body.set("ordersPdf", file);
  const encoded = new Response(body);
  const bytes = new Uint8Array(await encoded.arrayBuffer());
  const headers: Record<string, string> = { "content-type": encoded.headers.get("content-type") ?? "", "content-length": String(bytes.length) };
  if (token) headers["x-turnstile-token"] = token;
  if (submissionId) headers["x-submission-id"] = submissionId;
  return { method: "POST", body: bytes, headers };
}
const statusCheck = (company: string, receipt: unknown) => call(`/api/public/degustation/${company}/status`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ receipt }) });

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
  const response = await call(`/api/public/degustation/${company}`, await submission());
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
    expect((await call(`/api/public/degustation/${COMPANY_A}`, await submission())).status).toBe(503);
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
    expect((await call(`/api/public/degustation/${COMPANY_A}`, await submission())).status).toBe(403);
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ success: false })));
    expect((await call(`/api/public/degustation/${COMPANY_A}`, await submission())).status).toBe(403);
    fetchMock.mockImplementation(async () => { throw new Error("rede"); });
    expect((await call(`/api/public/degustation/${COMPANY_A}`, await submission())).status).toBe(503);
    expect((await call(`/api/public/degustation/${COMPANY_A}`, await submission({}, undefined, ""))).status).toBe(403);
  });
  it("exige o PDF, de verdade PDF e de até 5 MB", async () => {
    expect((await call(`/api/public/degustation/${COMPANY_A}`, await submission({}, null))).status).toBe(400);
    expect((await call(`/api/public/degustation/${COMPANY_A}`, await submission({}, new File(["<html>não sou pdf</html>"], "pedidos.pdf")))).status).toBe(400);
    expect((await call(`/api/public/degustation/${COMPANY_A}`, await submission({}, new File([pdfBytes()], "pedidos.txt")))).status).toBe(201);
    expect((await call(`/api/public/degustation/${COMPANY_A}`, await submission({}, new File([new TextEncoder().encode("%PDF-1.7\n<< /S /JavaScript >>")], "script.pdf")))).status).toBe(400);
    expect((await call(`/api/public/degustation/${COMPANY_A}`, await submission({}, new File([pdfBytes(DEGUSTATION_MAX_PDF_BYTES + 1)], "grande.pdf")))).status).toBe(413);
    expect((await call(`/api/public/degustation/${COMPANY_A}`, await submission({}, new File([pdfBytes(DEGUSTATION_MAX_PDF_BYTES)], "limite.pdf")))).status).toBe(201);
  });
  it("recusa justificativa curta e campo vazio sem gravar nada", async () => {
    const short = await call(`/api/public/degustation/${COMPANY_A}`, await submission({ justification: "curta" }));
    expect(short.status).toBe(400);
    expect(await short.json()).toEqual({ error: "A justificativa precisa ter pelo menos 50 caracteres." });
    expect((await call(`/api/public/degustation/${COMPANY_A}`, await submission({ seller: "" }))).status).toBe(400);
    expect(tenantA.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_requests").get()).toEqual({ n: 0 });
  });
  it("bloqueia explicitamente quando a Empresa tem pedidos pendentes demais", async () => {
    const insert = tenantA.sqlite.prepare(`INSERT INTO degustation_requests(id,company_id,receipt_hash,supervisor,event_date,starts_at,ends_at,city,address,store_name,clifor,product_event,seller,promoter,justification,pdf_filename,pdf_size,pdf_chunks,pdf_sha256,created_at)
      VALUES (?,?,?,'s','2026-12-20','09:00','10:00','c','a','l','c','p','v','p',?, 'a.pdf',10,1,'h',datetime('now','-3 hours'))`);
    for (let index = 0; index < DEGUSTATION_PENDING_CAP; index += 1) insert.run(`r${index}`, COMPANY_A, `h${index}`, "j".repeat(60));
    const blocked = await call(`/api/public/degustation/${COMPANY_A}`, await submission());
    expect(blocked.status).toBe(429);
    expect((await blocked.json() as { error: string }).error).toMatch(/aguardando análise/);
  });
});

describe("acompanhamento pelo código", () => {
  it("mostra a situação sem expor dados internos nem do vendedor", async () => {
    const receipt = await submitOk();
    const response = await statusCheck(COMPANY_A, receipt.toLowerCase().replaceAll("-", ""));
    expect(response.status).toBe(200);
    const { request } = await response.json() as { request: Record<string, unknown> };
    expect(request).toMatchObject({ status: "PENDING", store_name: "Loja Centro", decision_note: null });
    expect(Object.keys(request)).not.toEqual(expect.arrayContaining(["id", "seller", "justification", "pdf_filename"]));
  });
  it("não revela pedidos de outra Empresa, nem diferencia código errado de inexistente", async () => {
    const receipt = await submitOk();
    expect((await statusCheck(COMPANY_B, receipt)).status).toBe(404);
    expect((await statusCheck(COMPANY_A, "ABCDE-FGHJK-LMNPQ-RSTUV")).status).toBe(404);
    expect((await statusCheck(COMPANY_A, "curto")).status).toBe(400);
    expect((await statusCheck(COMPANY_A, undefined)).status).toBe(400);
    expect((await call(`/api/public/degustation/${COMPANY_A}/status`, { method: "POST", body: "não é json" })).status).toBe(400);
    expect((await call(`/api/public/degustation/${COMPANY_A}/status?receipt=${receipt}`)).status).toBe(404);
  });
  it("mostra a decisão e o motivo depois da análise", async () => {
    const receipt = await submitOk();
    const id = await firstRequestId();
    expect((await call(`/api/degustation/requests/${id}/decision`, { method: "PATCH", body: JSON.stringify({ status: "REJECTED", note: "Fora do calendário" }) }, adminA())).status).toBe(200);
    const { request } = await (await statusCheck(COMPANY_A, receipt)).json() as { request: Record<string, unknown> };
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
    expect(response.status).toBe(404);
    expect(tenantA.sqlite.prepare("SELECT status FROM degustation_requests WHERE id=?").get(id)).toEqual({ status: "PENDING" });
  });
});

describe("proteções do envio público", () => {
  const publicUrl = `/api/public/degustation/${COMPANY_A}`;
  const count = () => (tenantA.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_requests").get() as { n: number }).n;

  it("exige Content-Length (411) e recusa corpo maior que o limite já pelo cabeçalho (413)", async () => {
    const init = await submission();
    const { "content-length": _length, ...withoutLength } = init.headers;
    expect((await call(publicUrl, { ...init, headers: withoutLength })).status).toBe(411);
    expect((await call(publicUrl, { ...init, headers: { ...init.headers, "content-length": String(DEGUSTATION_MAX_PDF_BYTES + 512 * 1024) } })).status).toBe(413);
    expect(count()).toBe(0);
  });
  it("exige o identificador do formulário", async () => {
    expect((await call(publicUrl, await submission({}, undefined, "token-ok", null))).status).toBe(400);
    expect((await call(publicUrl, await submission({}, undefined, "token-ok", "não-é-uuid"))).status).toBe(400);
    expect(count()).toBe(0);
  });
  it("confere o Turnstile antes de ler o corpo: sem token o servidor nem processa o formulário", async () => {
    const fetchMock = vi.mocked(fetch);
    const init = await submission({ justification: "curta" }, undefined, "");
    expect((await call(publicUrl, init)).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
    const invalid = await call(publicUrl, { ...(await submission()), body: new Uint8Array([1, 2, 3]), headers: { ...(await submission()).headers, "content-length": "3" } });
    expect(invalid.status).toBe(400);
  });
  it("recusa token de outra ação do Turnstile", async () => {
    vi.mocked(fetch).mockImplementation(async () => new Response(JSON.stringify({ success: true, action: "outro_formulario", hostname: "localhost" })));
    expect((await call(publicUrl, await submission())).status).toBe(403);
    expect(count()).toBe(0);
  });
  it("reenvio do mesmo formulário devolve o mesmo código e não duplica o pedido", async () => {
    const submissionId = crypto.randomUUID();
    const first = await call(publicUrl, await submission({}, undefined, "token-1", submissionId));
    expect(first.status).toBe(201);
    const { receipt } = await first.json() as { receipt: string };
    expect(receipt).toBe(await deriveReceiptCode("secret", COMPANY_A, submissionId));
    const calls = vi.mocked(fetch).mock.calls.length;
    const again = await call(publicUrl, await submission({}, undefined, "token-2", submissionId));
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ receipt });
    expect(vi.mocked(fetch).mock.calls.length).toBe(calls);
    expect(count()).toBe(1);
    expect((await statusCheck(COMPANY_A, receipt)).status).toBe(200);
  });
  it("o código do mesmo formulário em outra Empresa é outro e não revela pedido alheio", async () => {
    const submissionId = crypto.randomUUID();
    const { receipt } = await (await call(publicUrl, await submission({}, undefined, "t", submissionId))).json() as { receipt: string };
    const other = await call(`/api/public/degustation/${COMPANY_B}`, await submission({}, undefined, "t", submissionId));
    expect(other.status).toBe(201);
    expect((await other.json() as { receipt: string }).receipt).not.toBe(receipt);
  });
  it("limita envios por hora na Empresa com 429", async () => {
    for (let index = 0; index < DEGUSTATION_HOURLY_CAP; index += 1) expect((await call(publicUrl, await submission())).status).toBe(201);
    const blocked = await call(publicUrl, await submission());
    expect(blocked.status).toBe(429);
    expect((await blocked.json() as { error: string }).error).toMatch(/em pouco tempo/);
    expect(count()).toBe(DEGUSTATION_HOURLY_CAP);
  }, 30_000);
  it("normaliza quebras de linha e remove caracteres invisíveis ao gravar", async () => {
    await call(publicUrl, await submission({ storeName: "Loja\u202E Centro\u200B", justification: `${"a".repeat(30)}\r\n${"b".repeat(30)}` }));
    expect(tenantA.sqlite.prepare("SELECT store_name,justification FROM degustation_requests").get()).toEqual({ store_name: "Loja Centro", justification: `${"a".repeat(30)}\n${"b".repeat(30)}` });
  });
  it("recusa data do evento no passado", async () => {
    expect((await call(publicUrl, await submission({ eventDate: "2020-01-01" }))).status).toBe(400);
    expect(count()).toBe(0);
  });
});

describe("descarte do anexo pelo Admin", () => {
  const purgeUrl = (id: string) => `/api/degustation/requests/${id}/pdf`;
  it("só apaga depois da decisão, uma vez, e o download passa a responder 410", async () => {
    await submitOk();
    const id = await firstRequestId();
    expect((await call(purgeUrl(id), { method: "DELETE" }, adminA())).status).toBe(409);
    await call(`/api/degustation/requests/${id}/decision`, { method: "PATCH", body: JSON.stringify({ status: "APPROVED", note: "Dentro da política" }) }, adminA());
    expect((await call(purgeUrl(id), { method: "DELETE" }, adminA())).status).toBe(200);
    expect((await call(purgeUrl(id), { method: "DELETE" }, adminA())).status).toBe(409);
    expect((await call(purgeUrl(id), {}, adminA())).status).toBe(410);
    expect(tenantA.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_pdf_chunks").get()).toEqual({ n: 0 });
    expect(tenantA.sqlite.prepare("SELECT status,decision_note FROM degustation_requests WHERE id=?").get(id)).toEqual({ status: "APPROVED", decision_note: "Dentro da política" });
  });
  it("exige Admin da mesma Empresa", async () => {
    await submitOk();
    const id = await firstRequestId();
    await call(`/api/degustation/requests/${id}/decision`, { method: "PATCH", body: JSON.stringify({ status: "REJECTED", note: "Fora do calendário" }) }, adminA());
    expect((await call(purgeUrl(id), { method: "DELETE" })).status).toBe(401);
    for (const role of ["supervisor", "diretoria", "promotor"]) expect((await call(purgeUrl(id), { method: "DELETE" }, `${COMPANY_A.slice(0, 4)}-${role}`)).status).toBe(403);
    expect((await call(purgeUrl(id), { method: "DELETE" }, `${COMPANY_B.slice(0, 4)}-admin`)).status).toBe(404);
    expect(tenantA.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_pdf_chunks").get()).toEqual({ n: 1 });
    expect((await call(purgeUrl("nao-e-id"), { method: "DELETE" }, adminA())).status).toBe(404);
  });
});
