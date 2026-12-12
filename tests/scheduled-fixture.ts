import type { DatabaseSync } from "node:sqlite";

/** Semeadura dos testes das rotinas agendadas, direto no SQLite (as rotinas escrevem em colunas que a API normal não deixa mexer). */

export const ZONES = { sp: "America/Sao_Paulo", ny: "America/New_York", tokyo: "Asia/Tokyo" } as const;

export function seedCompany(sqlite: DatabaseSync, companyId = "c1"): void {
  const id = (name: string) => `${companyId}-${name}`;
  sqlite.exec(`INSERT OR IGNORE INTO companies(id,name) VALUES ('${companyId}','Empresa ${companyId}');`);
  const regions: Array<[string, string]> = [["sp", ZONES.sp], ["ny", ZONES.ny], ["tokyo", ZONES.tokyo]];
  for (const [name, zone] of regions) {
    sqlite.prepare("INSERT INTO regions(id,company_id,name,time_zone) VALUES (?,?,?,?)").run(id(`r-${name}`), companyId, `Região ${name}`, zone);
    sqlite.prepare("INSERT INTO users(id,company_id,username,username_key,role,region_id) VALUES (?,?,?,?,'promotor',?)")
      .run(id(`p-${name}`), companyId, `Promotor Sigiloso ${name} ${companyId}`, `promotor sigiloso ${name} ${companyId}`, id(`r-${name}`));
    sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES (?,?,?,?,?)").run(id(`pdv-${name}`), companyId, `Loja ${name}`, `100-${name}`, id(`r-${name}`));
  }
  sqlite.prepare("INSERT INTO users(id,company_id,username,username_key,role) VALUES (?,?,?,?,'admin')").run(id("admin"), companyId, `Admin ${companyId}`, `admin ${companyId}`);
}

export type JourneySeed = { id: string; zone?: keyof typeof ZONES; localDate: string; startedAt: string; companyId?: string; endedAt?: string; lat?: number | null };

export function addJourney(sqlite: DatabaseSync, seed: JourneySeed): void {
  const companyId = seed.companyId ?? "c1";
  const zone = seed.zone ?? "sp";
  sqlite.prepare(`INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at,started_latitude,started_longitude,started_accuracy,ended_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(seed.id, companyId, `${companyId}-p-${zone}`, `${companyId}-r-${zone}`, seed.localDate, ZONES[zone], seed.startedAt,
    seed.lat ?? null, seed.lat === null || seed.lat === undefined ? null : -46.6, seed.lat === null || seed.lat === undefined ? null : 12, seed.endedAt ?? null);
}

export type VisitSeed = {
  id: string; journeyId: string | null; zone?: keyof typeof ZONES; startedAt: string; localDate?: string | null; status?: string; completedAt?: string | null; companyId?: string;
};

export function addVisit(sqlite: DatabaseSync, seed: VisitSeed): void {
  const companyId = seed.companyId ?? "c1";
  const zone = seed.zone ?? "sp";
  sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,journey_id,status,started_at,completed_at,local_date,time_zone) VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .run(seed.id, companyId, `${companyId}-p-${zone}`, `${companyId}-pdv-${zone}`, seed.journeyId, seed.status ?? "IN_PROGRESS", seed.startedAt, seed.completedAt ?? null,
      seed.localDate === undefined ? seed.startedAt.slice(0, 10) : seed.localDate, ZONES[zone]);
}

let sequence = 0;
export function addEvent(sqlite: DatabaseSync, visitId: string, happenedAt: string, type = "checklist_answered", companyId = "c1"): string {
  sequence += 1;
  const id = `ev-${sequence}`;
  const next = (sqlite.prepare("SELECT COALESCE(MAX(sequence_number),0)+1 AS n FROM visit_events WHERE visit_id=?").get(visitId) as { n: number }).n;
  sqlite.prepare("INSERT INTO visit_events(id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json) VALUES (?,?,?,?,?,?,1,'{}')")
    .run(id, companyId, visitId, next, type, happenedAt);
  return id;
}

export function addPhoto(sqlite: DatabaseSync, input: { id: string; visitId: string; capturedAt: string; state?: string; companyId?: string; withBlob?: boolean }): void {
  const companyId = input.companyId ?? "c1";
  const eventId = addEvent(sqlite, input.visitId, input.capturedAt, "photo_recorded", companyId);
  const state = input.state ?? "RECEIVED";
  sqlite.prepare(`INSERT INTO visit_photos(id,company_id,visit_id,event_id,photo_type,object_key,mime_type,byte_size,sha256,upload_state,captured_at,watermark_version,metadata_signature)
    VALUES (?,?,?,?,'facade',?,'image/jpeg',?,?,?,?,1,'sig')`).run(input.id, companyId, input.visitId, eventId, `d1:visit-photo:${input.id}`, 1000, `sha-${input.id}`, state, input.capturedAt);
  if (input.withBlob !== false && state === "RECEIVED") {
    sqlite.prepare("INSERT INTO visit_photo_blobs(photo_id,company_id,byte_size,data_base64) VALUES (?,?,1000,'QUJDRA==')").run(input.id, companyId);
  }
}

export function addDegustation(sqlite: DatabaseSync, input: { id: string; eventDate: string; status: "PENDING" | "APPROVED" | "REJECTED"; companyId?: string }): void {
  const companyId = input.companyId ?? "c1";
  const decided = input.status !== "PENDING";
  sqlite.prepare(`INSERT INTO degustation_requests(id,company_id,receipt_hash,supervisor,event_date,starts_at,ends_at,city,address,store_name,clifor,product_event,seller,promoter,justification,
      pdf_filename,pdf_size,pdf_chunks,pdf_sha256,status,decision_note,decided_by,decided_at)
    VALUES (?,?,?,'Sup',?,'09:00','13:00','Cidade','Rua','Loja','1','Produto','Vendedor','Prom',?,'a.pdf',10,1,'x',?,?,?,?)`)
    .run(input.id, companyId, `hash-${input.id}`, input.eventDate, "j".repeat(60), input.status, decided ? "decisão registrada" : null, decided ? `${companyId}-admin` : null, decided ? "2025-01-01 10:00:00" : null);
  sqlite.prepare("INSERT INTO degustation_pdf_chunks(request_id,chunk_index,data_base64) VALUES (?,0,'QUJDRA==')").run(input.id);
}

export const one = <T = Record<string, unknown>>(sqlite: DatabaseSync, sql: string, ...params: Array<string | number | null>): T => sqlite.prepare(sql).get(...params) as T;
export const count = (sqlite: DatabaseSync, sql: string, ...params: Array<string | number | null>): number => Number((sqlite.prepare(sql).get(...params) as { n: number }).n);
