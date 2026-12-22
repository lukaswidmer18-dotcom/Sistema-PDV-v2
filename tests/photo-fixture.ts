import { createHash } from "node:crypto";
import app from "../src/index";
import { localDateInTimeZone } from "../src/visit-domain";
import { createTestDatabase } from "./d1-sqlite";

/** JPEG sintético válido para os testes: assinatura FF D8 FF, preenchimento determinístico e marcador de fim FF D9. */
let photoSeed = 0;
/**
 * Semente única por foto de teste. O conteúdo depende da semente módulo 251, então sorteá-la repetia o conteúdo de vez em quando
 * e o servidor recusava a segunda foto como "duplicate_photo" (falha intermitente no CI). Contador não repete dentro de 251 fotos.
 */
export function nextPhotoSeed(): number { photoSeed = (photoSeed % 250) + 1; return photoSeed; }

export function makeJpeg(size = 4096, seed = 1): Uint8Array {
  const bytes = new Uint8Array(size);
  for (let index = 0; index < size; index += 1) bytes[index] = (index * 31 + seed * 17) % 251;
  bytes.set([0xff, 0xd8, 0xff, 0xe0], 0);
  bytes.set([0xff, 0xd9], size - 2);
  return bytes;
}

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("base64");
}

export const TIME_ZONE = "America/Sao_Paulo";

export type TestWorld = Awaited<ReturnType<typeof createWorld>>;

/**
 * Monta um "Worker" completo em memória: o banco de controle e o banco da Empresa são o mesmo SQLite (com todas as migrations),
 * e o app Hono real de src/index.ts roda sobre ele com `app.request`.
 */
export async function createWorld() {
  const { sqlite, d1 } = createTestDatabase();
  sqlite.exec(`
    INSERT INTO customers(id,name) VALUES ('cu1','Cliente Um'),('cu2','Cliente Dois');
    INSERT INTO companies(id,name,customer_id,d1_binding_name,d1_provisioned) VALUES ('c1','Empresa Um','cu1','COMPANY_C1',1),('c2','Empresa Dois','cu2','COMPANY_C2',1);
    INSERT INTO regions(id,company_id,name,time_zone) VALUES ('r1','c1','Campinas','${TIME_ZONE}'),('r2','c1','Santos','${TIME_ZONE}'),('r3','c2','Recife','${TIME_ZONE}');
    INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('11111111-0000-4000-8000-000000000001','c1','Loja Centro','100','r1'),('22222222-0000-4000-8000-000000000002','c2','Loja Outra Empresa','200','r3');
  `);
  const people: Array<[string, string, string, string, string | null]> = [
    ["a1", "c1", "Admin Um", "admin", null], ["s1", "c1", "Supervisor Campinas", "supervisor", "r1"], ["s2", "c1", "Supervisor Santos", "supervisor", "r2"],
    ["p1", "c1", "Promotor Um", "promotor", "r1"], ["p2", "c1", "Promotor Dois", "promotor", "r1"], ["d1", "c1", "Diretoria Um", "diretoria", null],
    ["a2", "c2", "Admin Dois", "admin", null], ["p3", "c2", "Promotor Tres", "promotor", "r3"],
  ];
  for (const [id, companyId, name, role, regionId] of people) {
    const key = name.toLowerCase();
    sqlite.prepare("INSERT INTO users(id,company_id,username,username_key,role,region_id) VALUES (?,?,?,?,?,?)").run(id, companyId, name, key, role, regionId);
    sqlite.prepare("INSERT INTO auth_users(id,company_id,username,username_key,role) VALUES (?,?,?,?,?)").run(id, companyId, name, key, role);
    sqlite.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES (?,?,?,datetime('now','+1 day'))").run(`s-${id}`, id, tokenHash(`token-${id}`));
  }
  const today = localDateInTimeZone(new Date(), TIME_ZONE)!;
  for (const promoter of ["p1", "p2"]) {
    sqlite.prepare("INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at) VALUES (?,?,?,?,?,?,datetime('now'))").run(`j-${promoter}`, "c1", promoter, "r1", today, TIME_ZONE);
  }
  sqlite.prepare("INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at) VALUES (?,?,?,?,?,?,datetime('now'))").run("j-p3", "c2", "p3", "r3", today, TIME_ZONE);

  const env = { DB: d1, COMPANY_C1: d1, COMPANY_C2: d1 };
  async function request(userId: string | null, method: string, path: string, body?: BodyInit | Record<string, unknown>, extraHeaders: Record<string, string> = {}): Promise<Response> {
    const headers: Record<string, string> = { ...extraHeaders };
    if (userId) headers.cookie = `session=token-${userId}`;
    let payload: BodyInit | undefined;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
    return app.request(`http://localhost/api${path}`, { method, headers, body: payload }, env);
  }
  /** Corpo cru (por exemplo JSON inválido), sem serialização. */
  async function app_(userId: string, method: string, path: string, rawBody: string): Promise<Response> {
    return app.request(`http://localhost/api${path}`, { method, headers: { cookie: `session=token-${userId}`, "content-type": "application/json" }, body: rawBody }, env);
  }
  async function json<T = Record<string, unknown>>(response: Response): Promise<T> { return await response.json() as T; }

  const pdvId = "11111111-0000-4000-8000-000000000001";
  /** Publica um checklist de fotos pela API (rascunho + publicação), como o Admin faz. */
  async function publishChecklist(items: Array<{ label: string; required: boolean; active?: boolean; minPhotos?: number; maxPhotos: number }>) {
    const saved = await request("a1", "PUT", "/checklist/draft", { items: items.map((item) => ({ active: true, ...item })) });
    if (saved.status !== 200) throw new Error(`draft failed: ${saved.status} ${await saved.text()}`);
    const published = await request("a1", "PATCH", "/checklist/draft/publish", {});
    if (published.status !== 200) throw new Error(`publish failed: ${published.status} ${await published.text()}`);
    return json<{ versionId: string; version: number }>(published);
  }
  async function startVisit(promoterId = "p1", pdv = pdvId) {
    const response = await request(promoterId, "POST", "/visits", { pdvId: pdv, justification: "Visita fora da sequência para teste" });
    if (response.status !== 201) throw new Error(`visit failed: ${response.status} ${await response.text()}`);
    return json<{ id: string; checklistVersionId: string | null }>(response);
  }
  async function itemIds(visitId: string): Promise<string[]> {
    const rows = sqlite.prepare("SELECT i.id FROM checklist_items i JOIN visits v ON v.checklist_version_id=i.checklist_version_id WHERE v.id=? ORDER BY i.position").all(visitId) as Array<{ id: string }>;
    return rows.map((row) => row.id);
  }
  function photoForm(fields: { kind: string; clientId?: string; checklistItemId?: string; bytes?: Uint8Array; sha256?: string | null; filename?: string }) {
    const bytes = fields.bytes ?? makeJpeg(4096, nextPhotoSeed());
    const form = new FormData();
    form.set("kind", fields.kind);
    form.set("clientId", fields.clientId ?? crypto.randomUUID());
    if (fields.checklistItemId) form.set("checklistItemId", fields.checklistItemId);
    if (fields.sha256 !== null) form.set("sha256", fields.sha256 ?? sha256(bytes));
    form.set("photo", new File([bytes as BlobPart], fields.filename ?? "foto.jpg", { type: "image/jpeg" }));
    return form;
  }
  async function upload(userId: string, visitId: string, fields: Parameters<typeof photoForm>[0]) {
    return request(userId, "POST", `/visits/${visitId}/photos`, photoForm(fields));
  }
  /** Registro da foto sem os bytes (`POST /visits/:id/photo-records`): o que o lote manda antes de os bytes subirem. */
  function photoRecordBody(fields: { kind: string; clientId?: string; checklistItemId?: string; bytes?: Uint8Array }) {
    const bytes = fields.bytes ?? makeJpeg(4096, nextPhotoSeed());
    const clientId = fields.clientId ?? crypto.randomUUID();
    const body = { kind: fields.kind, clientId, ...(fields.checklistItemId ? { checklistItemId: fields.checklistItemId } : {}), sha256: sha256(bytes), byteSize: bytes.length, capturedAt: new Date().toISOString() };
    return { bytes, clientId, body };
  }
  async function registerPhoto(userId: string, visitId: string, fields: Parameters<typeof photoRecordBody>[0]) {
    const { bytes, clientId, body } = photoRecordBody(fields);
    return { response: await request(userId, "POST", `/visits/${visitId}/photo-records`, body), bytes, clientId, body };
  }
  /** Os bytes de uma foto já registrada (`PUT /visits/:id/photos/:clientId/bytes`), cru, sem JSON nem multipart. Em stream, o corpo vai sem `content-length`. */
  async function putBytes(userId: string | null, visitId: string, clientId: string, bytes: Uint8Array | ReadableStream<Uint8Array>, headers: Record<string, string> = {}): Promise<Response> {
    const sent: Record<string, string> = { "content-type": "image/jpeg", ...headers };
    if (userId) sent.cookie = `session=token-${userId}`;
    const init = { method: "PUT", headers: sent, body: bytes as BodyInit, ...(bytes instanceof ReadableStream ? { duplex: "half" } : {}) } as RequestInit;
    return app.request(`http://localhost/api/visits/${visitId}/photos/${clientId}/bytes`, init, env);
  }
  return { sqlite, d1, env, request, app: app_, json, pdvId, publishChecklist, startVisit, itemIds, photoForm, upload, registerPhoto, putBytes, photoRecordBody, today };
}
