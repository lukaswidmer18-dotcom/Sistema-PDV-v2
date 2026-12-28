import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { reviewReasonLabel } from "../src/review-reason-label";
import { buildPositionDiagram, type VisitDossier } from "../src/visit-dossier-model";
import { VisitDossierSheet } from "../src/visit-dossier-sheet";
import type { VisitPhotosSnapshot } from "../src/visit-photos-model";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let farSupervisor: TestUser;
let ana: TestUser;
let director: TestUser;

function addVisit(id: string, startedAt = "2026-12-10 12:00:00") {
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,local_date,time_zone,boxes_generated,
      start_latitude,start_longitude,start_accuracy,end_latitude,end_longitude,end_accuracy)
    VALUES (?,?,?,'p1','COMPLETED',?,?,substr(?,1,10),'America/Sao_Paulo',3,-22.901,-47.06,12,-22.902,-47.06,20)`)
    .run(id, h.companyId, ana.id, startedAt, startedAt, startedAt);
}

function addFlag(visitId: string, reason: string, audience: "ADMIN" | "SUPERVISOR" | "BOTH") {
  h.company.sqlite.prepare("INSERT INTO visit_review_flags(id,company_id,visit_id,reason,audience) VALUES (?,?,?,?,?)")
    .run(`f-${visitId}-${reason}`, h.companyId, visitId, reason, audience);
}

const accessLog = () => h.company.sqlite.prepare("SELECT viewer_id,subject_id FROM location_access_log").all() as Array<Record<string, string>>;
const open = (id: string, token = admin.token) => h.request(`/api/visits/${id}/dossier`, { token });

beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Sorocaba");
  admin = h.addUser({ role: "admin", username: "Admin" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Sup" });
  farSupervisor = h.addUser({ role: "supervisor", regionId: "r2", username: "Sup Longe" });
  ana = h.addUser({ role: "promotor", regionId: "r1", username: "Ana" });
  director = h.addUser({ role: "diretoria", username: "Diretora" });
  h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id,latitude,longitude,address,city,state) VALUES ('p1',?,'Mercado Central','CL-1','r1',-22.9,-47.06,'Rua A, 10','Campinas','SP')").run(h.companyId);
  addVisit("v1");
  addFlag("v1", "out_of_order", "BOTH");
  addFlag("v1", "duplicate_visit", "ADMIN");
});

describe("GET /api/visits/:id/dossier", () => {
  it("devolve cabeçalho, posições com a distância até o PDV, trilha e quem gerou, sem cache", async () => {
    const res = await open("v1");
    expect(res.status, res.text).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const dossier = res.json.dossier as VisitDossier;
    expect(dossier).toMatchObject({
      companyName: "Empresa Teste", regionName: "Campinas", generatedBy: "Admin", expired: false, locationNote: null,
      visit: { id: "v1", status: "COMPLETED", promoterName: "Ana", pdvName: "Mercado Central", clifor: "CL-1", city: "Campinas", state: "SP", boxesGenerated: 3 },
    });
    expect(Date.parse(dossier.generatedAt)).not.toBeNaN();
    expect(dossier.location?.pdv).toEqual({ latitude: -22.9, longitude: -47.06 });
    expect(dossier.location?.start).toEqual({ latitude: -22.901, longitude: -47.06, accuracy: 12 });
    expect(Math.round(dossier.location!.startDistanceMeters!)).toBe(111);
    expect(dossier.trail.map((entry) => entry.reason).sort()).toEqual(["duplicate_visit", "out_of_order"]);
  });

  it("grava uma única linha de acesso, mesmo gerando várias vezes no dia", async () => {
    await open("v1");
    await open("v1");
    expect(accessLog()).toEqual([{ viewer_id: admin.id, subject_id: ana.id }]);
  });

  it("o Supervisor gera o da Região dele, com posição, sem os motivos só do Admin", async () => {
    const res = await open("v1", supervisor.token);
    expect(res.status, res.text).toBe(200);
    expect(res.json.dossier.location.start.latitude).toBe(-22.901);
    expect(res.json.dossier.trail.map((entry: { reason: string }) => entry.reason)).toEqual(["out_of_order"]);
    expect(accessLog()).toEqual([{ viewer_id: supervisor.id, subject_id: ana.id }]);
  });

  it("recusa Supervisor de outra Região, Promotor, Diretoria e quem não entrou", async () => {
    expect((await open("v1", farSupervisor.token)).status).toBe(403);
    expect((await open("v1", ana.token)).status).toBe(403);
    expect((await open("v1", director.token)).status).toBe(403);
    expect((await h.request("/api/visits/v1/dossier")).status).toBe(401);
    expect(accessLog()).toEqual([]);
  });

  it("Visita anulada também gera, com quem anulou e o motivo", async () => {
    h.company.sqlite.prepare("UPDATE visits SET annulled_at='2026-12-11 09:00:00',annulled_by=?,annulment_reason='Foto de outra loja' WHERE id='v1'").run(admin.id);
    const { dossier } = (await open("v1")).json;
    expect(dossier.visit).toMatchObject({ annulledAt: "2026-12-11 09:00:00", annulmentReason: "Foto de outra loja" });
  });

  it("Visita com mais de 12 meses sai sem coordenada e sem registro de acesso", async () => {
    addVisit("old", "2025-01-05 12:00:00");
    const { dossier } = (await open("old")).json;
    expect(dossier.expired).toBe(true);
    expect(dossier.location).toBeNull();
    expect(dossier.locationNote).toBe("expired");
    expect(accessLog()).toEqual([]);
  });

  it("com a localização desligada na Empresa não devolve posição nem registra acesso", async () => {
    h.company.sqlite.prepare("INSERT OR REPLACE INTO company_switches(company_id,switch_key,enabled,updated_by) VALUES (?,'location',0,?)").run(h.companyId, admin.id);
    const { dossier } = (await open("v1")).json;
    expect(dossier.location).toBeNull();
    expect(dossier.locationNote).toBe("disabled");
    expect(accessLog()).toEqual([]);
  });

  it("se o registro de acesso falhar, a posição não sai", async () => {
    h.company.sqlite.exec("CREATE TRIGGER block_access_log BEFORE INSERT ON location_access_log BEGIN SELECT RAISE(ABORT, 'sem registro'); END;");
    const res = await open("v1");
    expect(res.status).toBe(500);
    expect(res.text).not.toContain("-22.901");
  });

  it("não entrega Visita de outra Empresa", async () => {
    h.company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra');
      INSERT INTO users(id,company_id,username,username_key,role) VALUES ('x1','c2','Xis','xis','promotor');
      INSERT INTO pdvs(id,company_id,name,clifor) VALUES ('px','c2','Loja Alheia','9');
      INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,local_date,time_zone) VALUES ('vx','c2','x1','px','COMPLETED','2026-12-10 12:00:00','2026-12-10','America/Sao_Paulo');`);
    expect((await open("vx")).status).toBe(404);
  });
});

describe("diagrama da posição", () => {
  const pdv = { latitude: -22.9, longitude: -47.06 };

  it("põe o PDV no centro, o sul para baixo e a escala cabendo no quadro", () => {
    const diagram = buildPositionDiagram(pdv, { latitude: -22.901, longitude: -47.06, accuracy: 12 }, null, 300)!;
    expect(diagram.pdv).toEqual({ x: 150, y: 150 });
    expect(diagram.start!.x).toBeCloseTo(150, 5);
    expect(diagram.start!.y).toBeGreaterThan(150);
    expect(diagram.start!.y).toBeLessThanOrEqual(300);
    expect(diagram.start!.radius).toBeGreaterThan(0);
    expect(diagram.end).toBeNull();
    expect(diagram.scale.meters).toBeGreaterThan(0);
    expect(diagram.scale.pixels).toBeLessThanOrEqual(150);
  });

  it("sem coordenada no cadastro centra na leitura; sem nenhuma leitura não desenha", () => {
    const diagram = buildPositionDiagram(null, { latitude: -22.9, longitude: -47.06, accuracy: null }, null, 300)!;
    expect(diagram.pdv).toBeNull();
    expect(diagram.start).toMatchObject({ x: 150, y: 150 });
    expect(buildPositionDiagram(pdv, null, null, 300)).toBeNull();
  });
});

describe("folha do dossiê", () => {
  const dossier: VisitDossier = {
    companyName: "Empresa Teste", regionName: "Campinas", generatedAt: "2026-12-28T15:00:00.000Z", generatedBy: "Admin", expired: false,
    visit: {
      id: "v1", status: "COMPLETED", promoterName: "Ana", pdvName: "Mercado Central", clifor: "CL-1", address: "Rua A, 10", city: "Campinas", state: "SP",
      startedAt: "2026-12-10 12:00:00", completedAt: "2026-12-10 12:40:00", boxesGenerated: 3, incompleteReason: null, sequenceMark: null,
      sequenceJustification: null, annulledAt: null, annulmentReason: null, annulledByName: null,
    },
    location: null, locationNote: "none",
    trail: [{ reason: "closed_by_admin", createdAt: "2026-12-10 13:00:00", resolvedAt: null, resolvedByName: null, note: null }],
  };
  const photos = { visit: { id: "v1", status: "COMPLETED" }, checklist: null, removedCount: 0, photos: [{ id: "ph1", kind: "facade" as const, checklistItemId: null, byteSize: 1, sha256: "x", capturedAt: "2026-12-10T12:01:00.000Z", createdAt: "2026-12-10T12:01:00.000Z", clientId: null }] };
  const render = (value: VisitDossier) => renderToStaticMarkup(createElement(VisitDossierSheet, { dossier: value, photos, score: null, onPhotoSettled: () => undefined }));

  it("traz cabeçalho, foto, trilha com nome legível e o rodapé de quem gerou", () => {
    const html = render(dossier);
    for (const text of ["Empresa Teste", "Mercado Central", "Ana", "Campinas", "Encerrada pelo Admin", "Gerado por Admin", "não é documento assinado"]) expect(html).toContain(text);
    expect(html).toContain("/api/visits/v1/photos/ph1");
    expect(html).not.toContain("Anulada");
  });

  it("não afirma que falta fachada quando ela só não chegou ou expirou", () => {
    const [facade] = photos.photos;
    const renderPhotos = (snapshot: VisitPhotosSnapshot) => renderToStaticMarkup(createElement(VisitDossierSheet, { dossier, photos: snapshot, score: null, onPhotoSettled: () => undefined }));
    const waiting = renderPhotos({ ...photos, photos: [], waitingPhotos: [facade] });
    expect(waiting).toContain("Foto de fachada ainda não chegou ao servidor.");
    expect(waiting).not.toContain("Sem foto de fachada");
    const expired = renderPhotos({ ...photos, photos: [], expiredPhotos: [{ id: "ph1", kind: "facade", checklistItemId: null, capturedAt: facade.capturedAt }] });
    expect(expired).toContain("Foto de fachada expirada");
    expect(expired).not.toContain("Sem foto de fachada");
    expect(renderPhotos({ ...photos, photos: [] })).toContain("Sem foto de fachada.");
  });

  it("põe a marca d'água oficial só sobre a Foto de fachada", () => {
    const [facade] = photos.photos;
    const snapshot: VisitPhotosSnapshot = { ...photos, photos: [facade, { ...facade, id: "ph2", kind: "checklist", checklistItemId: "c1" }] };
    const html = renderToStaticMarkup(createElement(VisitDossierSheet, { dossier, photos: snapshot, score: null, onPhotoSettled: () => undefined }));
    const items = html.split('<li class="dossier-photo"').slice(1);
    expect(items).toHaveLength(2);
    expect(items.find((item) => item.includes("/photos/ph1"))).toContain('alt="GALNAR"');
    expect(items.find((item) => item.includes("/photos/ph2"))).not.toContain('alt="GALNAR"');
  });

  it("diz por que não há nota", () => {
    const html = renderToStaticMarkup(createElement(VisitDossierSheet, { dossier, photos, score: { state: "pending", score: null, pillars: [] }, onPhotoSettled: () => undefined }));
    expect(html).toContain("Nota ainda não calculada");
  });

  it("marca a Visita anulada e mostra o motivo", () => {
    const html = render({ ...dossier, visit: { ...dossier.visit, annulledAt: "2026-12-11 09:00:00", annulmentReason: "Foto de outra loja", annulledByName: "Admin" } });
    expect(html).toContain("Anulada");
    expect(html).toContain("Foto de outra loja");
  });

  it("depois de 12 meses troca fotos e coordenadas pela nota", () => {
    const html = render({ ...dossier, expired: true, locationNote: "expired" });
    expect(html).toContain("foto e coordenada apagadas aos 12 meses");
    expect(html).not.toContain("/photos/ph1");
  });

  it("dá nome em português aos motivos conhecidos e repete o desconhecido", () => {
    expect(reviewReasonLabel("route_deviation")).toBe("Desvio da Rota");
    expect(reviewReasonLabel("outro_motivo")).toBe("outro_motivo");
  });
});
