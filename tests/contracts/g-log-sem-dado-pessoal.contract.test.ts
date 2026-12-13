import { afterEach, beforeEach, expect, it, vi } from "vitest";
import app from "../../src/index";
import { createAppHarness, type AppHarness, type TestUser } from "../app-harness";
import { importClient, table } from "../import-harness";
import { makeJpeg, sha256 } from "../photo-fixture";
import { contract } from "./contract";

/** Valores reconhecíveis. Se qualquer um aparecer numa linha de log, o contrato falha. */
const SEEDED = {
  latitude: -23.481234,
  longitude: -46.734567,
  cpf: "123.456.789-09",
  cpfDigits: "12345678909",
  personName: "Maria Aparecida Teixeira",
  promoterName: "Joana Pires Albuquerque",
  photoName: "FACHADA-MARIA-TEIXEIRA.jpg",
  free: "Falei com o gerente Roberto Nogueira Campos",
};
const COMPANY = "11111111-1111-4111-8111-111111111111";
const DEVICE = "33333333-3333-4333-8333-333333333333";

type Captured = { channel: string; line: string };
let h: AppHarness;
let admin: TestUser;
let promoter: TestUser;
let captured: Captured[];

beforeEach(() => {
  captured = [];
  for (const channel of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, channel).mockImplementation((...args: unknown[]) => {
      captured.push({ channel, line: args.map((arg) => (typeof arg === "string" ? arg : safeJson(arg))).join(" ") });
    });
  }
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true, action: "degustation_request", hostname: "localhost" }))));
  h = createAppHarness(COMPANY);
  h.env.TURNSTILE_SITE_KEY = "site-key";
  h.env.TURNSTILE_SECRET = "secret";
  h.addRegion("r1", "Campinas");
  h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id,latitude,longitude) VALUES ('pdv-1',?,?,'clifor-1','r1',?,?)").run(COMPANY, "Loja Centro", SEEDED.latitude, SEEDED.longitude);
  admin = h.addUser({ role: "admin", username: "Admin Contrato" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: SEEDED.promoterName });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function safeJson(value: unknown) {
  if (value instanceof Error) return `${value.name}: ${value.message}\n${value.stack ?? ""}`;
  try { return JSON.stringify(value); } catch { return String(value); }
}

/** Formas em que cada valor pessoal poderia aparecer num log: texto, número arredondado e codificações comuns. */
function personalForms() {
  const photo = makeJpeg(4096, 7);
  return [
    String(SEEDED.latitude), String(SEEDED.longitude), SEEDED.latitude.toFixed(4), SEEDED.longitude.toFixed(4),
    SEEDED.cpf, SEEDED.cpfDigits, SEEDED.personName, SEEDED.promoterName, SEEDED.promoterName.toLocaleLowerCase("pt-BR"), SEEDED.photoName, "Roberto Nogueira",
    sha256(photo), Buffer.from(photo.slice(0, 48)).toString("base64"), Buffer.from(photo.slice(0, 24)).toString("hex"),
  ];
}
const leaks = () => {
  const forms = personalForms();
  return captured.filter((entry) => forms.some((form) => entry.line.includes(form))).map((entry) => `${entry.channel}: ${entry.line.slice(0, 160)}`);
};

async function multipart(path: string, form: FormData, token: string) {
  return app.request(path, { method: "POST", headers: { cookie: `session=${token}` }, body: form }, h.env);
}

async function runOperations() {
  // login (Admin com senha certa, senha errada e usuário que não existe)
  await h.request("/api/login", { method: "POST", body: { username: "Admin Contrato", password: "Senha-Forte-123" } });
  await h.request("/api/login", { method: "POST", body: { username: SEEDED.personName, password: "senha-errada-1" } });
  await h.request("/api/login", { method: "POST", body: { username: SEEDED.promoterName, password: "Senha-Forte-123", deviceId: DEVICE } });

  // checklist publicado, Jornada e posições com coordenadas reconhecíveis
  await h.request("/api/checklist/draft", { method: "PUT", token: admin.token, body: { items: [{ label: "Exposição", required: true, active: true, minPhotos: 1, maxPhotos: 2 }] } });
  await h.request("/api/checklist/draft/publish", { method: "PATCH", token: admin.token, body: {} });
  const journey = await h.request("/api/journeys", { method: "POST", token: promoter.token, body: { locationNoticeAccepted: true, latitude: SEEDED.latitude, longitude: SEEDED.longitude, accuracy: 12 } });
  expect(journey.status, journey.text).toBe(201);
  const location = await h.request("/api/journeys/location", { method: "POST", token: promoter.token, body: { journeyId: journey.json.journey.id, latitude: SEEDED.latitude, longitude: SEEDED.longitude, accuracy: 9 } });
  expect(location.status, location.text).toBeLessThan(300);

  // Visita com justificativa livre, foto de fachada e encerramento incompleto com texto livre
  const visit = await h.request("/api/visits", { method: "POST", token: promoter.token, body: { pdvId: "pdv-1", justification: `Visita fora da sequência. ${SEEDED.free}, CPF ${SEEDED.cpf}` } });
  expect(visit.status, visit.text).toBe(201);
  const bytes = makeJpeg(4096, 7);
  const form = new FormData();
  form.set("kind", "facade");
  form.set("clientId", crypto.randomUUID());
  form.set("sha256", sha256(bytes));
  form.set("photo", new File([bytes as BlobPart], SEEDED.photoName, { type: "image/jpeg" }));
  const photo = await multipart(`/api/visits/${visit.json.id}/photos`, form, promoter.token);
  expect(photo.status).toBe(201);
  await h.request(`/api/visits/${visit.json.id}/incomplete`, { method: "PATCH", token: promoter.token, body: { reason: `Loja fechada. ${SEEDED.free} (${SEEDED.cpf})`, latitude: SEEDED.latitude, longitude: SEEDED.longitude } });

  // GPS lido pelo Admin (auditoria do acesso às posições)
  await h.request("/api/gps/live", { token: admin.token });
  await h.request("/api/gps/history", { token: admin.token });

  // importação por planilha com nomes de pessoas
  const client = importClient(h, admin.token);
  await client.commit("regions", table(["Nome"], ["Região Sul"]));
  await client.preview("promoters", table(["Nome", "Região", "Usuário"], [SEEDED.personName, "Região Sul", SEEDED.cpfDigits]));
  await client.commit("promoters", table(["Nome", "Região", "Usuário"], [SEEDED.personName, "Região Sul", ""]));

  // Degustação pública com nomes e texto livre, e decisão do Admin
  const degustation = new FormData();
  for (const [key, value] of Object.entries({
    supervisor: SEEDED.personName, eventDate: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10), startsAt: "09:00", endsAt: "13:00", city: "Campinas", address: "Rua das Flores, 100",
    storeName: "Loja Centro", clifor: "12345", productEvent: "Degustação de lançamento", seller: SEEDED.free, promoter: SEEDED.promoterName,
    justification: `Loja pediu evento para aumentar o giro. Contato ${SEEDED.personName}, CPF ${SEEDED.cpf}.`,
  })) degustation.set(key, value);
  const pdf = new Uint8Array(3000).map((_, index) => (index * 7 + 5) % 251);
  pdf.set(new TextEncoder().encode("%PDF-1.7\n"));
  degustation.set("ordersPdf", new File([pdf], "Pedidos Loja.pdf", { type: "application/pdf" }));
  const encoded = new Response(degustation);
  const payload = new Uint8Array(await encoded.arrayBuffer());
  const sent = await app.request(`/api/public/degustation/${COMPANY}`, {
    method: "POST", body: payload,
    headers: { "content-type": encoded.headers.get("content-type") ?? "", "content-length": String(payload.length), "x-turnstile-token": "token-ok", "x-submission-id": crypto.randomUUID() },
  }, h.env);
  expect(sent.status, await sent.clone().text()).toBe(201);
  await h.request("/api/degustation/requests", { token: admin.token });

  // falha controlada no meio da sequência (vai para o log do servidor)
  const real = h.env[h.binding] as D1Database;
  h.env[h.binding] = new Proxy(real, { get: (target, property, receiver) => (property === "prepare" ? (sql: string) => { if (sql.includes("FROM regions")) throw new Error("falha simulada do banco"); return target.prepare(sql); } : Reflect.get(target, property, receiver)) });
  expect((await h.request("/api/regions", { token: admin.token })).status).toBe(500);
  h.env[h.binding] = real;
}

contract("g", "o log nunca leva dado pessoal", () => {
  it("o detector de vazamento enxerga cada valor semeado (controle negativo)", () => {
    for (const form of personalForms()) {
      captured.push({ channel: "error", line: `registro de teste com ${form} no meio` });
      expect(leaks().length, form).toBeGreaterThan(0);
      captured.length = 0;
    }
    expect(leaks()).toEqual([]);
  });

  it("login, Jornada, GPS, Visita, foto, importação e Degustação não escrevem coordenada, nome, CPF nem foto no log", async () => {
    await runOperations();
    expect(leaks()).toEqual([]);
  });

  it("a sequência de fato passou por dados reconhecíveis gravados no banco (a prova não é vazia)", async () => {
    await runOperations();
    const stored = JSON.stringify([
      h.company.sqlite.prepare("SELECT started_latitude, started_longitude FROM journeys").all(), h.company.sqlite.prepare("SELECT username FROM users").all(),
      h.company.sqlite.prepare("SELECT sequence_justification, incomplete_reason FROM visits").all(), h.company.sqlite.prepare("SELECT supervisor, promoter FROM degustation_requests").all(),
    ]);
    for (const seeded of [String(SEEDED.latitude), SEEDED.personName, SEEDED.promoterName, SEEDED.cpf]) expect(stored, seeded).toContain(seeded);
  });

  it("o log só tem o necessário para investigar: nunca a senha nem o token de sessão", async () => {
    await runOperations();
    const everything = captured.map((entry) => entry.line).join("\n");
    for (const secret of ["Senha-Forte-123", "senha-errada-1", admin.token, promoter.token, "segredo-de-teste-123", "secret"]) expect(everything, secret).not.toContain(secret);
  });
});
