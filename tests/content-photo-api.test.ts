import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { PHOTO_PAGE_SIZE, parsePhotoSearchFilters, photoSearchParams } from "../src/content-photo-domain";
import { addMonths, shiftDay } from "../src/content-report-domain";
import { localDateInTimeZone } from "../src/visit-domain";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let n = 0;

type VisitSeed = { promoter: string; pdv: string; status?: string; daysAgo?: number; day?: string; annulled?: boolean; company?: string };
type PhotoSeed = { visit: string; item?: string | null; state?: string; capturedAt?: string; removed?: boolean; rejectedEvent?: boolean; company?: string };

const TODAY = localDateInTimeZone(new Date(), "America/Sao_Paulo") as string;
const wide = { from: shiftDay(TODAY, -60), to: TODAY };

function visit(seed: VisitSeed): string {
  n += 1;
  const id = randomUUID();
  const day = seed.day ?? shiftDay(TODAY, -(seed.daysAgo ?? (n % 55)));
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,local_date,time_zone,annulled_at,start_latitude,start_longitude)
    VALUES (?,?,?,?,?,?,?,?,'America/Sao_Paulo',?,-22.9,-47.06)`)
    .run(id, seed.company ?? "c1", seed.promoter, seed.pdv, seed.status ?? "COMPLETED", `${day} 12:00:00`, `${day} 13:00:00`, day,
      seed.annulled ? "2026-12-11 10:00:00" : null);
  return id;
}

/** Foto do Checklist quando `item` vem preenchido; Foto de fachada quando `item` é null. */
function photo(seed: PhotoSeed): string {
  const id = randomUUID();
  const company = seed.company ?? "c1";
  const item = seed.item === undefined ? "i-gondola" : seed.item;
  const state = seed.state ?? "RECEIVED";
  const day = (h.company.sqlite.prepare("SELECT local_date FROM visits WHERE id=?").get(seed.visit) as { local_date: string }).local_date;
  const capturedAt = seed.capturedAt ?? `${day}T15:00:00.000Z`;
  // O banco só aceita foto de item que pertence à versão do Checklist fixada na Visita.
  if (item) h.company.sqlite.prepare("UPDATE visits SET checklist_version_id=(SELECT checklist_version_id FROM checklist_items WHERE id=?) WHERE id=?").run(item, seed.visit);
  h.company.sqlite.prepare(`INSERT INTO visit_events(id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json,state,rejection_code)
    VALUES (?,?,?,(SELECT COALESCE(MAX(sequence_number),0)+1 FROM visit_events WHERE visit_id=?),'photo_recorded',?,1,'{}',?,?)`)
    .run(`ev-${id}`, company, seed.visit, seed.visit, capturedAt, seed.rejectedEvent ? "REJECTED" : "ACCEPTED", seed.rejectedEvent ? "invalid" : null);
  h.company.sqlite.prepare(`INSERT INTO visit_photos(id,company_id,visit_id,event_id,photo_type,checklist_item_id,object_key,mime_type,byte_size,sha256,upload_state,captured_at,watermark_version,metadata_signature,removed_at)
    VALUES (?,?,?,?,?,?,?,'image/jpeg',?,?,?,?,1,'sig',?)`)
    .run(id, company, seed.visit, `ev-${id}`, item ? "checklist" : "facade", item,
      state === "WAITING" ? null : `d1:visit-photo:${id}`, state === "WAITING" ? null : 4, `sha-${id}`, state, capturedAt, seed.removed ? capturedAt : null);
  return id;
}

function checklist(version: number, items: Array<{ id: string; label: string; type?: "photo" | "yes_no"; photoRequired?: boolean }>, company = "c1", author = "adm") {
  const versionId = `cv-${company}-${version}`;
  h.company.sqlite.prepare("INSERT INTO checklist_versions(id,company_id,version_number,state,is_current,created_by,published_at) VALUES (?,?,?,'DRAFT',0,?,NULL)")
    .run(versionId, company, version, author);
  items.forEach((item, index) => {
    const type = item.type ?? "photo";
    h.company.sqlite.prepare("INSERT INTO checklist_items(id,company_id,checklist_version_id,position,label,answer_type,min_photos,max_photos,photo_required) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(item.id, company, versionId, index + 1, item.label, type, type === "photo" ? 0 : null, type === "photo" ? 3 : null, item.photoRequired ? 1 : 0);
  });
  h.company.sqlite.prepare("UPDATE checklist_versions SET state='PUBLISHED',published_at=datetime('now') WHERE id=?").run(versionId);
}

const get = (token: string, query: Record<string, string> = {}) => h.request("/api/content/photos", { token, query: { ...wide, ...query } });
const idsOf = (result: { json: { photos: Array<{ id: string }> } }) => result.json.photos.map((item) => item.id);
const accessLog = () => h.company.sqlite.prepare("SELECT viewer_id,subject_id,context FROM location_access_log ORDER BY subject_id").all() as Array<Record<string, string>>;

beforeEach(() => {
  n = 0;
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Manaus", "America/Manaus");
  h.addUser({ id: "ana", username: "Ana Promotora", role: "promotor", regionId: "r1" });
  h.addUser({ id: "bia", username: "Bia Promotora", role: "promotor", regionId: "r2" });
  admin = h.addUser({ id: "adm", role: "admin", username: "Admin Um" });
  supervisor = h.addUser({ id: "sup", role: "supervisor", regionId: "r1", username: "Sup Um" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1','c1','Loja Centro','111','r1'),('p2','c1','Loja Norte','222','r2'),('p3','c1','Loja Sul','333','r1');`);
  checklist(1, [{ id: "i-gondola", label: "Gôndola" }, { id: "i-preco", label: "Etiqueta de preço", type: "yes_no", photoRequired: true }]);
  checklist(2, [{ id: "i-gondola-v2", label: "Gôndola" }, { id: "i-geladeira", label: "Geladeira" }]);
});

describe("GET /api/content/photos: galeria", () => {
  it("traz data, PDV, Promotor, pergunta e a Visita, da mais recente para a mais antiga, sem coordenada", async () => {
    const older = visit({ promoter: "ana", pdv: "p1", daysAgo: 5 });
    const newer = visit({ promoter: "bia", pdv: "p2", daysAgo: 1 });
    const first = photo({ visit: older });
    const second = photo({ visit: newer, item: "i-geladeira" });
    const result = await get(admin.token);
    expect(result.status).toBe(200);
    expect(idsOf(result)).toEqual([second, first]);
    expect(result.json.photos[0]).toEqual({
      id: second, visitId: newer, day: shiftDay(TODAY, -1), capturedAt: `${shiftDay(TODAY, -1)}T15:00:00.000Z`, startedAt: `${shiftDay(TODAY, -1)} 12:00:00`,
      pdv: "Loja Norte", clifor: "222", promoter: "Bia Promotora", question: "Geladeira", expired: false,
    });
    expect(result.json).toMatchObject({ kind: "checklist", page: 1, pageSize: PHOTO_PAGE_SIZE, hasMore: false, total: 2 });
    expect(JSON.stringify(result.json)).not.toMatch(/latitude|longitude|-22\.9|-47\.06/i);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
  });

  it("removida, rejeitada, aguardando bytes, de Visita anulada ou em andamento nunca aparece", async () => {
    const good = photo({ visit: visit({ promoter: "ana", pdv: "p1" }) });
    const open = visit({ promoter: "ana", pdv: "p1" });
    photo({ visit: open, state: "REJECTED", removed: true });
    photo({ visit: open, state: "WAITING" });
    photo({ visit: open, rejectedEvent: true });
    photo({ visit: open, removed: true });
    photo({ visit: visit({ promoter: "ana", pdv: "p1", annulled: true }) });
    photo({ visit: visit({ promoter: "ana", pdv: "p1", status: "IN_PROGRESS" }) });
    expect(idsOf(await get(admin.token))).toEqual([good]);
  });

  it("Visita antiga sem data local entra pelo dia do começo", async () => {
    const legacy = visit({ promoter: "ana", pdv: "p1", daysAgo: 3 });
    const id = photo({ visit: legacy });
    h.company.sqlite.prepare("UPDATE visits SET local_date=NULL WHERE id=?").run(legacy);
    const result = await get(admin.token);
    expect(idsOf(result)).toEqual([id]);
    expect(result.json.photos[0].day).toBe(shiftDay(TODAY, -3));
  });

  it("parte das Visitas do período, sem percorrer todas as fotos da Empresa", async () => {
    const prepare = h.company.d1.prepare.bind(h.company.d1);
    const queries: string[] = [];
    h.company.d1.prepare = (sql: string) => {
      if (sql.includes("visit_photos")) queries.push(sql);
      return prepare(sql);
    };
    expect((await get(admin.token)).status).toBe(200);
    expect(queries).toHaveLength(2);
    for (const sql of queries) {
      const plan = (h.company.sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as Array<{ detail: string }>).map((row) => row.detail).join(" | ");
      expect(plan).toContain("visits_company_local_date_status_promoter_idx (company_id=? AND local_date>? AND local_date<?)");
      expect(plan).toContain("SEARCH v USING INTEGER PRIMARY KEY");
      expect(plan).toContain("SEARCH f USING INDEX visit_photos_visit_idx (company_id=? AND visit_id=?");
    }
  });

  it("incompleta entra por padrão e sai em só completas", async () => {
    const complete = photo({ visit: visit({ promoter: "ana", pdv: "p1", daysAgo: 1 }) });
    const incomplete = photo({ visit: visit({ promoter: "ana", pdv: "p1", status: "INCOMPLETE", daysAgo: 2 }) });
    expect(idsOf(await get(admin.token))).toEqual([complete, incomplete]);
    expect(idsOf(await get(admin.token, { situation: "completed" }))).toEqual([complete]);
  });

  it("foto expirada aparece marcada, tanto a já apagada quanto a que passou de 12 meses", async () => {
    const old = shiftDay(addMonths(TODAY, -12), -10);
    const erased = photo({ visit: visit({ promoter: "ana", pdv: "p1", day: old }), state: "EXPIRED" });
    const overdue = photo({ visit: visit({ promoter: "ana", pdv: "p1", day: shiftDay(old, -1) }) });
    const result = await get(admin.token, { from: shiftDay(old, -30), to: shiftDay(old, 1) });
    expect(idsOf(result)).toEqual([erased, overdue]);
    expect(result.json.photos.map((item: { expired: boolean }) => item.expired)).toEqual([true, true]);
  });

  it("pagina de 24 em 24", async () => {
    const at = visit({ promoter: "ana", pdv: "p1", daysAgo: 1 });
    for (let index = 0; index < PHOTO_PAGE_SIZE + 1; index += 1) photo({ visit: at, capturedAt: `${shiftDay(TODAY, -1)}T10:${String(index).padStart(2, "0")}:00.000Z` });
    const first = await get(admin.token);
    expect(first.json.photos).toHaveLength(24);
    expect(first.json).toMatchObject({ hasMore: true, total: 25 });
    const second = await get(admin.token, { page: "2" });
    expect(second.json.photos).toHaveLength(1);
    expect(second.json.hasMore).toBe(false);
  });
});

describe("GET /api/content/photos: filtros", () => {
  let gondolaOld: string;
  let gondolaNew: string;
  let price: string;
  let north: string;

  beforeEach(() => {
    gondolaOld = photo({ visit: visit({ promoter: "ana", pdv: "p1", daysAgo: 4 }) });
    gondolaNew = photo({ visit: visit({ promoter: "ana", pdv: "p3", daysAgo: 3 }), item: "i-gondola-v2" });
    price = photo({ visit: visit({ promoter: "ana", pdv: "p1", daysAgo: 2 }), item: "i-preco" });
    north = photo({ visit: visit({ promoter: "bia", pdv: "p2", daysAgo: 1 }), item: "i-geladeira" });
  });

  it("a pergunta agrupa as versões do Checklist com o mesmo texto", async () => {
    expect(idsOf(await get(admin.token, { question: "Gôndola" }))).toEqual([gondolaNew, gondolaOld]);
    const options = await h.request("/api/content/filters", { token: admin.token });
    expect(options.json.questions).toEqual(["Etiqueta de preço", "Geladeira", "Gôndola"]);
  });

  it("por PDV (nome ou Clifor), Região, Promotor e período", async () => {
    expect(idsOf(await get(admin.token, { q: "333" }))).toEqual([gondolaNew]);
    expect(idsOf(await get(admin.token, { q: "centro" }))).toEqual([price, gondolaOld]);
    expect(idsOf(await get(admin.token, { regionId: "r2" }))).toEqual([north]);
    expect(idsOf(await get(admin.token, { promoterId: "bia" }))).toEqual([north]);
    expect(idsOf(await get(admin.token, { from: shiftDay(TODAY, -3), to: shiftDay(TODAY, -2) }))).toEqual([price, gondolaNew]);
  });

  it("recusa período acima de 12 meses, pergunta longa demais e tipo de foto desconhecido", async () => {
    expect((await get(admin.token, { from: addMonths(TODAY, -13) })).status).toBe(400);
    expect((await get(admin.token, { question: "x".repeat(241) })).status).toBe(400);
    expect((await get(admin.token, { foto: "todas" })).status).toBe(400);
  });

  it("o Supervisor só vê a Região dele; outra Região é não encontrada", async () => {
    expect(idsOf(await get(supervisor.token))).toEqual([price, gondolaNew, gondolaOld]);
    expect((await get(supervisor.token, { regionId: "r2" })).status).toBe(404);
    expect(idsOf(await get(supervisor.token, { promoterId: "bia" }))).toEqual([]);
  });

  it("Diretoria e Promotor recebem 403 e anônimo 401", async () => {
    const board = h.addUser({ id: "dir", role: "diretoria" });
    const promoter = h.addUser({ id: "pro", role: "promotor", regionId: "r1" });
    expect((await get(board.token)).status).toBe(403);
    expect((await get(promoter.token)).status).toBe(403);
    expect((await get("sem-sessao")).status).toBe(401);
  });

  it("o Admin nunca vê foto de outra Empresa", async () => {
    h.company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra');
      INSERT INTO users(id,company_id,username,username_key,role,password_hash) VALUES ('other','c2','Outro','outro','promotor','x');
      INSERT INTO pdvs(id,company_id,name,clifor) VALUES ('p9','c2','Loja Alheia','999');`);
    checklist(1, [{ id: "i-alheio", label: "Pergunta alheia" }], "c2", "other");
    photo({ visit: visit({ promoter: "other", pdv: "p9", company: "c2" }), item: "i-alheio", company: "c2" });
    expect(idsOf(await get(admin.token))).toHaveLength(4);
    expect(idsOf(await get(admin.token, { question: "Pergunta alheia" }))).toEqual([]);
    expect((await h.request("/api/content/filters", { token: admin.token })).json.questions).not.toContain("Pergunta alheia");
  });
});

describe("GET /api/content/photos: Foto de fachada", () => {
  let facade: string;
  let shelf: string;

  beforeEach(() => {
    const ana = visit({ promoter: "ana", pdv: "p1", daysAgo: 1 });
    facade = photo({ visit: ana, item: null });
    shelf = photo({ visit: ana });
    photo({ visit: visit({ promoter: "ana", pdv: "p3", daysAgo: 2 }), item: null });
    photo({ visit: visit({ promoter: "bia", pdv: "p2", daysAgo: 3 }), item: null });
  });

  it("fica fora da busca padrão e a busca padrão não grava acesso", async () => {
    expect(idsOf(await get(admin.token))).toEqual([shelf]);
    expect(accessLog()).toEqual([]);
  });

  it("pedida, grava uma linha por pessoa, Promotor e dia", async () => {
    const result = await get(admin.token, { foto: "fachada" });
    expect(result.json.kind).toBe("facade");
    expect(result.json.photos).toHaveLength(3);
    expect(result.json.photos[0]).toMatchObject({ id: facade, question: null });
    await get(admin.token, { foto: "fachada" });
    expect(accessLog()).toEqual([
      { viewer_id: "adm", subject_id: "ana", context: "gps" },
      { viewer_id: "adm", subject_id: "bia", context: "gps" },
    ]);
  });

  it("o Supervisor só grava acesso dos Promotores que viu", async () => {
    await get(supervisor.token, { foto: "fachada" });
    expect(accessLog()).toEqual([{ viewer_id: "sup", subject_id: "ana", context: "gps" }]);
  });

  it("se o registro de acesso falhar, nenhuma foto é devolvida", async () => {
    h.company.sqlite.exec("CREATE TRIGGER block_access_log BEFORE INSERT ON location_access_log BEGIN SELECT RAISE(ABORT, 'sem registro'); END;");
    const result = await get(admin.token, { foto: "fachada" });
    expect(result.status).toBe(500);
    expect(JSON.stringify(result.json)).not.toContain(facade);
  });
});

describe("filtros da busca de Fotos no endereço", () => {
  it("guarda só o que difere do padrão e volta igual", () => {
    const parsed = parsePhotoSearchFilters({ question: "Gôndola", foto: "fachada", page: "2" }, TODAY);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toMatchObject({ question: null, kind: "facade", page: 2 });
    expect(photoSearchParams(parsed.value, TODAY).toString()).toBe("page=2&foto=fachada");
    const checklistOnly = parsePhotoSearchFilters({ question: "Gôndola" }, TODAY);
    if (!checklistOnly.ok) throw new Error(checklistOnly.error);
    expect(photoSearchParams(checklistOnly.value, TODAY).get("question")).toBe("Gôndola");
  });
});
