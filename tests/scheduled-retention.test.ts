import { beforeEach, describe, expect, it } from "vitest";
import { D1PhotoStorage } from "../src/photo-storage";
import { REFUSAL_RETENTION_DAYS, SCHEDULED_LIMITS, expireVisitPhotos, purgeDegustationPdfs, purgeLocations, purgeQueueRefusals } from "../src/scheduled-jobs";
import { createTestDatabase } from "./d1-sqlite";
import { addDegustation, addJourney, addPhoto, addVisit, count, one, seedCompany } from "./scheduled-fixture";

const NOW = new Date("2026-12-12T09:00:00Z");

let ctx: ReturnType<typeof createTestDatabase>;
beforeEach(() => {
  ctx = createTestDatabase();
  seedCompany(ctx.sqlite);
});

describe("retenção de 12 meses das coordenadas", () => {
  it("zera as coordenadas vencidas, mantém a Jornada e as recentes, e é idempotente", async () => {
    addJourney(ctx.sqlite, { id: "old", localDate: "2024-01-10", startedAt: "2024-01-10 12:00:00", endedAt: "2024-01-10 20:00:00", lat: -23.5 });
    addJourney(ctx.sqlite, { id: "new", zone: "ny", localDate: new Date().toISOString().slice(0, 10), startedAt: "2026-12-12 12:00:00", lat: -23.5 });
    expect(await purgeLocations(ctx.d1, "c1")).toMatchObject({ journeys: 1, visits: 0 });
    expect(one(ctx.sqlite, "SELECT started_latitude AS lat,started_accuracy AS acc,started_at FROM journeys WHERE id='old'")).toEqual({ lat: null, acc: null, started_at: "2024-01-10 12:00:00" });
    expect(one(ctx.sqlite, "SELECT started_latitude AS lat FROM journeys WHERE id='new'")).toEqual({ lat: -23.5 });
    expect(await purgeLocations(ctx.d1, "c1")).toMatchObject({ journeys: 0, visits: 0, accessLog: 0 });
  });

  it("respeita o lote: o que passa do limite fica para a execução seguinte", async () => {
    for (let index = 0; index < 3; index += 1) {
      ctx.sqlite.exec(`INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at,started_latitude,started_longitude,ended_at)
        VALUES ('o${index}','c1','c1-p-sp','c1-r-sp','2024-01-0${index + 1}','America/Sao_Paulo','2024-01-0${index + 1} 12:00:00',-23,-46,'2024-01-0${index + 1} 13:00:00')`);
    }
    expect((await purgeLocations(ctx.d1, "c1", 2)).journeys).toBe(2);
    expect((await purgeLocations(ctx.d1, "c1", 2)).journeys).toBe(1);
    expect((await purgeLocations(ctx.d1, "c1", 2)).journeys).toBe(0);
  });
});

describe("retenção do anexo PDF da Degustação", () => {
  it("descarta só o anexo das decididas com evento há mais de 12 meses; pedido e decisão ficam", async () => {
    addDegustation(ctx.sqlite, { id: "old-ok", eventDate: "2025-12-11", status: "APPROVED" });
    addDegustation(ctx.sqlite, { id: "old-no", eventDate: "2025-06-01", status: "REJECTED" });
    addDegustation(ctx.sqlite, { id: "recent", eventDate: "2026-06-01", status: "APPROVED" });
    addDegustation(ctx.sqlite, { id: "edge", eventDate: "2025-12-12", status: "APPROVED" });
    expect(await purgeDegustationPdfs(ctx.d1, "c1", NOW)).toEqual({ purged: 2, failed: 0, more: false });
    for (const id of ["old-ok", "old-no"]) {
      expect(one(ctx.sqlite, "SELECT status,pdf_purged_at IS NOT NULL AS purged,decision_note FROM degustation_requests WHERE id=?", id)).toEqual({ status: id === "old-ok" ? "APPROVED" : "REJECTED", purged: 1, decision_note: "decisão registrada" });
      expect(count(ctx.sqlite, "SELECT COUNT(*) AS n FROM degustation_pdf_chunks WHERE request_id=?", id)).toBe(0);
    }
    for (const id of ["recent", "edge"]) expect(count(ctx.sqlite, "SELECT COUNT(*) AS n FROM degustation_pdf_chunks WHERE request_id=?", id)).toBe(1);
  });

  it("nunca apaga o anexo de pedido pendente, por mais antigo que seja", async () => {
    addDegustation(ctx.sqlite, { id: "pending", eventDate: "2020-01-01", status: "PENDING" });
    expect(await purgeDegustationPdfs(ctx.d1, "c1", NOW)).toEqual({ purged: 0, failed: 0, more: false });
    expect(count(ctx.sqlite, "SELECT COUNT(*) AS n FROM degustation_pdf_chunks WHERE request_id='pending'")).toBe(1);
    expect(one(ctx.sqlite, "SELECT pdf_purged_at FROM degustation_requests WHERE id='pending'")).toEqual({ pdf_purged_at: null });
  });

  it("é idempotente e respeita o lote", async () => {
    for (const id of ["a", "b", "c"]) addDegustation(ctx.sqlite, { id, eventDate: "2024-05-01", status: "APPROVED" });
    const limits = { ...SCHEDULED_LIMITS, pdfBatch: 2 };
    expect(await purgeDegustationPdfs(ctx.d1, "c1", NOW, limits)).toEqual({ purged: 2, failed: 0, more: true });
    expect(await purgeDegustationPdfs(ctx.d1, "c1", NOW, limits)).toEqual({ purged: 1, failed: 0, more: false });
    expect(await purgeDegustationPdfs(ctx.d1, "c1", NOW, limits)).toEqual({ purged: 0, failed: 0, more: false });
  });

  it("não mexe em pedido de outra Empresa", async () => {
    seedCompany(ctx.sqlite, "c2");
    addDegustation(ctx.sqlite, { id: "other", eventDate: "2024-05-01", status: "APPROVED", companyId: "c2" });
    expect((await purgeDegustationPdfs(ctx.d1, "c1", NOW)).purged).toBe(0);
    expect(count(ctx.sqlite, "SELECT COUNT(*) AS n FROM degustation_pdf_chunks WHERE request_id='other'")).toBe(1);
  });
});

describe("retenção das fotos da Visita", () => {
  beforeEach(() => {
    addJourney(ctx.sqlite, { id: "j1", localDate: "2026-12-11", startedAt: "2026-12-11 11:00:00" });
    addVisit(ctx.sqlite, { id: "v1", journeyId: "j1", startedAt: "2025-01-10 12:00:00", status: "COMPLETED", completedAt: "2025-01-10 12:30:00" });
  });

  it("expira só as com mais de 12 meses: o registro fica EXPIRED com os metadados e os bytes saem", async () => {
    addPhoto(ctx.sqlite, { id: "old", visitId: "v1", capturedAt: "2025-01-10T12:05:00.000Z" });
    addPhoto(ctx.sqlite, { id: "recent", visitId: "v1", capturedAt: "2026-11-01T12:05:00.000Z" });
    expect(await expireVisitPhotos(ctx.d1, "c1", NOW)).toEqual({ purged: 1, failed: 0, more: false });
    expect(one(ctx.sqlite, "SELECT upload_state,sha256,byte_size,captured_at,photo_type FROM visit_photos WHERE id='old'")).toEqual({
      upload_state: "EXPIRED", sha256: "sha-old", byte_size: 1000, captured_at: "2025-01-10T12:05:00.000Z", photo_type: "facade",
    });
    expect(count(ctx.sqlite, "SELECT COUNT(*) AS n FROM visit_photo_blobs WHERE photo_id='old'")).toBe(0);
    expect(one(ctx.sqlite, "SELECT upload_state FROM visit_photos WHERE id='recent'")).toEqual({ upload_state: "RECEIVED" });
    expect(count(ctx.sqlite, "SELECT COUNT(*) AS n FROM visit_photo_blobs WHERE photo_id='recent'")).toBe(1);
  });

  it("a foto expirada deixa de ser lida (vira expirada) e libera o espaço da Empresa; as removidas e rejeitadas não são tocadas", async () => {
    addPhoto(ctx.sqlite, { id: "old", visitId: "v1", capturedAt: "2025-01-10T12:05:00.000Z" });
    addPhoto(ctx.sqlite, { id: "rej", visitId: "v1", capturedAt: "2025-01-10T12:06:00.000Z", state: "REJECTED" });
    const storage = new D1PhotoStorage(ctx.d1);
    expect((await storage.usage("c1")).photoCount).toBe(1);
    await expireVisitPhotos(ctx.d1, "c1", NOW);
    expect(await storage.read("c1", "v1", "old")).toEqual({ status: "expired" });
    expect((await storage.usage("c1")).photoCount).toBe(0);
    expect(one(ctx.sqlite, "SELECT upload_state FROM visit_photos WHERE id='rej'")).toEqual({ upload_state: "REJECTED" });
  });

  it("é idempotente e respeita o lote", async () => {
    for (const id of ["a", "b", "c"]) addPhoto(ctx.sqlite, { id, visitId: "v1", capturedAt: `2025-01-10T12:0${id === "a" ? 1 : id === "b" ? 2 : 3}:00.000Z` });
    const limits = { ...SCHEDULED_LIMITS, photoBatch: 2 };
    expect(await expireVisitPhotos(ctx.d1, "c1", NOW, limits)).toEqual({ purged: 2, failed: 0, more: true });
    expect(await expireVisitPhotos(ctx.d1, "c1", NOW, limits)).toEqual({ purged: 1, failed: 0, more: false });
    expect(await expireVisitPhotos(ctx.d1, "c1", NOW, limits)).toEqual({ purged: 0, failed: 0, more: false });
    expect(count(ctx.sqlite, "SELECT COUNT(*) AS n FROM visit_photo_blobs")).toBe(0);
  });

  it("não expira foto de outra Empresa que esteja no mesmo banco", async () => {
    seedCompany(ctx.sqlite, "c2");
    addVisit(ctx.sqlite, { id: "v2", journeyId: null, companyId: "c2", startedAt: "2025-01-10 12:00:00", status: "COMPLETED", completedAt: "2025-01-10 12:30:00" });
    addPhoto(ctx.sqlite, { id: "other", visitId: "v2", capturedAt: "2025-01-10T12:05:00.000Z", companyId: "c2" });
    expect((await expireVisitPhotos(ctx.d1, "c1", NOW)).purged).toBe(0);
    expect(one(ctx.sqlite, "SELECT upload_state FROM visit_photos WHERE id='other'")).toEqual({ upload_state: "RECEIVED" });
  });
});

describe("retenção das recusas da fila", () => {
  const addRefusal = (id: string, receivedAt: string, companyId = "c1") => ctx.sqlite.prepare(`INSERT INTO queue_refusals(id,company_id,promoter_id,visit_id,kind,code,reason,record_json,format_version,raw_at,received_at)
    VALUES (?,?,?,'v','finish','invalid_record','x','{}',1,'2026-01-01T00:00:00.000Z',?)`).run(id, companyId, `${companyId}-p-sp`, receivedAt);

  it("a cópia de uma recusa é investigação de curto prazo: some depois de 90 dias, e a retenção não passa dos 12 meses das coordenadas", async () => {
    expect(REFUSAL_RETENTION_DAYS).toBe(90);
    addRefusal("old", "2026-09-01 12:00:00");
    addRefusal("edge", "2026-09-13 09:00:01");
    addRefusal("recent", "2026-12-01 12:00:00");
    expect(await purgeQueueRefusals(ctx.d1, "c1", NOW)).toEqual({ purged: 1, failed: 0, more: false });
    expect(ctx.sqlite.prepare("SELECT id FROM queue_refusals ORDER BY id").all()).toEqual([{ id: "edge" }, { id: "recent" }]);
    expect(await purgeQueueRefusals(ctx.d1, "c1", NOW)).toEqual({ purged: 0, failed: 0, more: false });
  });

  it("respeita o lote e não mexe nas recusas de outra Empresa", async () => {
    seedCompany(ctx.sqlite, "c2");
    for (const id of ["a", "b", "c"]) addRefusal(id, "2026-01-01 00:00:00");
    addRefusal("other", "2026-01-01 00:00:00", "c2");
    const limits = { ...SCHEDULED_LIMITS, refusalBatch: 2 };
    expect(await purgeQueueRefusals(ctx.d1, "c1", NOW, limits)).toEqual({ purged: 2, failed: 0, more: true });
    expect(await purgeQueueRefusals(ctx.d1, "c1", NOW, limits)).toEqual({ purged: 1, failed: 0, more: false });
    expect(ctx.sqlite.prepare("SELECT id FROM queue_refusals").all()).toEqual([{ id: "other" }]);
  });
});
