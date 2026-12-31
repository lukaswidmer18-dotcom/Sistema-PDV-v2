import { describe, expect, it } from "vitest";
import {
  dbInstant, formatName, reportName, roleName,
  EXPORT_LOG_COLUMNS, GPS_ACCESS_COLUMNS, LOCATION_ACCESS_COLUMNS, SECURITY_EVENT_COLUMNS, USER_ACCESS_COLUMNS,
} from "../src/audit-columns";
import { PDV_COLUMNS, PRODUCT_COLUMNS, USER_COLUMNS } from "../src/cadastro-columns";
import type { Column } from "../src/column-view";
import { JUSTIFICATION_COLUMNS } from "../src/justification-columns";
import { OVERDUE_COLUMNS } from "../src/overdue-columns";
import { PROMOTER_PERFORMANCE_COLUMNS, REGION_PERFORMANCE_COLUMNS, SCORE_PDV_COLUMNS, SCORE_REGION_COLUMNS } from "../src/performance-columns";
import { REGION_COLUMNS } from "../src/region-columns";
import { VISIT_COLUMNS } from "../src/visit-columns";

/** O que cada coluna lê de uma linha, para pegar campo com nome errado. */
const read = <Row>(columns: readonly Column<Row>[], row: Row) =>
  Object.fromEntries(columns.filter((column) => column.value).map((column) => [column.key, column.value!(row)]));
const sortRead = <Row>(columns: readonly Column<Row>[], key: string, row: Row) => columns.find((column) => column.key === key)!.sortValue!(row);

describe("colunas dos cadastros", () => {
  it("Usuários: a Região filtra pelo identificador e ordena pelo nome", () => {
    const user = { username: "Ana", email: null, role: "promotor" as const, region_id: "r1", region_name: "Campinas", active: 1 };
    expect(read(USER_COLUMNS, user)).toEqual({ name: "Ana", email: null, role: "promotor", region: "r1", status: 1 });
    expect(sortRead(USER_COLUMNS, "region", user)).toBe("Campinas");
  });

  it("PDVs: endereço cai para cidade e UF, Classe vazia é C e a coordenada vira tem ou não tem", () => {
    const pdv = { name: "Mercado", clifor: "C1", address: null, city: "Campinas", state: "SP", latitude: null, region_id: "r1", region_name: "Campinas", pdv_class: null, active: 0 };
    expect(read(PDV_COLUMNS, pdv)).toEqual({ name: "Mercado", clifor: "C1", address: "Campinas / SP", coordinates: "none", region: "r1", class: "C", status: 0 });
    expect(read(PDV_COLUMNS, { ...pdv, address: "Rua 1", latitude: -22.9, pdv_class: "A" })).toMatchObject({ address: "Rua 1", coordinates: "set", class: "A" });
    expect(sortRead(PDV_COLUMNS, "region", pdv)).toBe("Campinas");
  });

  it("Produtos e Regiões", () => {
    expect(read(PRODUCT_COLUMNS, { name: "Suco", brand: "Alfa", sku: "S1", suggested_price: 9.5, active: 1 })).toEqual({ name: "Suco", brand: "Alfa", sku: "S1", price: 9.5, status: 1 });
    expect(read(REGION_COLUMNS, { name: "Campinas", time_zone: "America/Sao_Paulo", active: 1 })).toEqual({ region: "Campinas", timeZone: "America/Sao_Paulo", status: "1" });
    expect(read(REGION_COLUMNS, { name: "Antiga", time_zone: "America/Manaus", active: 0 })).toMatchObject({ status: "0" });
  });
});

describe("colunas do campo", () => {
  it("Visita: dia pela data local, fotos completas ou faltando", () => {
    const visit = {
      promoter_name: "Ana", pdv_name: "Mercado", clifor: "C1", local_date: null, started_at: "2026-12-30 12:00:00", completed_at: "2026-12-30 13:00:00",
      status: "COMPLETED", boxes_generated: 3, annulment_reason: null, incomplete_reason: "Sem estoque", photos: { required: 2, met: 2, extra: 0, waiting: 0 },
    };
    expect(read(VISIT_COLUMNS, visit)).toEqual({
      promoter: "Ana", pdv: "Mercado C1", start: "2026-12-30", end: "2026-12-30 13:00:00", status: "COMPLETED", boxes: 3, photos: "complete", reason: "Sem estoque",
    });
    expect(read(VISIT_COLUMNS, { ...visit, annulment_reason: "Duplicada", photos: { required: 2, met: 1, extra: 0, waiting: 0 } })).toMatchObject({ photos: "missing", reason: "Duplicada" });
    expect(sortRead(VISIT_COLUMNS, "start", visit)).toBe("2026-12-30 12:00:00");
  });

  it("parada sem Visita: sem foto, sem caixa e com o motivo da Justificativa", () => {
    const stop = { missed_stop: true, promoter_name: "Bia", pdv_name: "Loja", clifor: "C2", local_date: "2026-12-22", started_at: null, completed_at: null, status: "NOT_ATTENDED", justification_state: null, justification_text: null };
    expect(read(VISIT_COLUMNS, stop)).toMatchObject({ start: "2026-12-22", end: null, boxes: null, photos: null, reason: "Sem justificativa" });
    expect(sortRead(VISIT_COLUMNS, "start", stop)).toBe("2026-12-22");
  });

  it("Justificativas", () => {
    const item = { promoterName: "Ana", pdvName: "Mercado", clifor: "C1", routeDate: "2026-12-10", text: "Fechada", decidedByName: "Sup", decisionNote: "Ok" };
    expect(read(JUSTIFICATION_COLUMNS, item as never)).toEqual({ promoter: "Ana", pdv: "Mercado C1", route: "2026-12-10", note: "Fechada", decision: "Sup Ok" });
  });

  it("PDVs em atraso: nunca visitado não tem data", () => {
    const item = { name: "Mercado", clifor: "C1", regionName: "Campinas", pdvClass: "A", lastCompletedDate: "2026-12-01", neverVisited: false, daysSince: 30, limit: 7, overdueDays: 23 };
    expect(read(OVERDUE_COLUMNS, item)).toEqual({ pdv: "Mercado C1", region: "Campinas", pdvClass: "A", lastVisit: "2026-12-01", daysSince: 30, limit: 7, overdueDays: 23 });
    expect(read(OVERDUE_COLUMNS, { ...item, neverVisited: true })).toMatchObject({ lastVisit: null });
  });
});

describe("colunas do Desempenho", () => {
  const totals = { coverage: 80, completed: 10, boxes: 5, incomplete: 1 };

  it("compara com a casa decimal que a tela mostra, e sem posição o motivo é procurável", () => {
    const ranked = { name: "Ana", position: 1, rankScore: 72.46, noPositionReason: null, score: 88.04, ...totals };
    expect(read(PROMOTER_PERFORMANCE_COLUMNS, ranked)).toEqual({ position: 1, name: "Ana", rankScore: 72.5, score: 88, ...totals });
    const unranked = { name: "Bia", position: null, rankScore: null, noPositionReason: "Poucas Visitas", score: null, ...totals };
    expect(read(PROMOTER_PERFORMANCE_COLUMNS, unranked)).toMatchObject({ position: null, name: "Bia Poucas Visitas", rankScore: null, score: null });
  });

  it("Região, nota por PDV e nota por Região", () => {
    expect(read(REGION_PERFORMANCE_COLUMNS, { name: "Campinas", score: 70, ...totals })).toEqual({ region: "Campinas", score: 70, ...totals });
    const score = { name: "Mercado", clifor: "C1", score: 90, scoredVisits: 4 };
    expect(read(SCORE_PDV_COLUMNS, score)).toEqual({ pdv: "Mercado C1", score: 90, scoredVisits: 4 });
    expect(read(SCORE_REGION_COLUMNS, { name: "Campinas", score: null, scoredVisits: 0 })).toEqual({ region: "Campinas", score: null, scoredVisits: 0 });
  });
});

describe("colunas da Auditoria", () => {
  const plain = { via_support: false, support_master_name: null };
  const support = { via_support: true, support_master_name: null };

  it("horário do banco vira instante em UTC", () => {
    expect(dbInstant("2026-12-30 12:00:00")).toBe("2026-12-30T12:00:00Z");
    expect(dbInstant("2026-12-30T12:00:00.000Z")).toBe("2026-12-30T12:00:00.000Z");
    expect(dbInstant(null)).toBeNull();
  });

  it("eventos e acessos", () => {
    const event = { occurredAt: "2026-12-30 12:00:00", type: "password_reset", userName: "Ana", actorName: null };
    expect(read(SECURITY_EVENT_COLUMNS, event as never)).toEqual({ when: "2026-12-30T12:00:00Z", type: "password_reset", user: "Ana", actor: "Sistema" });
    const access = { userName: "Ana", role: "admin", firstAccessAt: "2026-12-01 10:00:00", lastAccessAt: null };
    expect(read(USER_ACCESS_COLUMNS, access as never)).toEqual({ user: "Ana", role: "admin", first: "2026-12-01T10:00:00Z", last: null });
  });

  it("acesso à posição e exportações mostram o Suporte como a tela", () => {
    const opened = { accessed_at: "2026-12-30 12:00:00", viewer_name: null, subject_name: "Bia", ...support };
    expect(read(LOCATION_ACCESS_COLUMNS, opened)).toEqual({ when: "2026-12-30T12:00:00Z", viewer: "Suporte Primor (Master não identificado)", subject: "Bia" });
    const exported = { created_at: "2026-12-30 12:00:00", user_name: null, role: "admin", report: "pdvs", format: "xlsx", row_count: 3, filters: [["Busca", "x"]] as Array<[string, string]>, ...plain };
    expect(read(EXPORT_LOG_COLUMNS, exported)).toEqual({ when: "2026-12-30T12:00:00Z", user: `— ${roleName("admin")}`, report: `${reportName("pdvs")} Excel`, filters: "Busca: x", rows: 3 });
    expect([formatName("csv"), roleName("outro"), reportName("outro")]).toEqual(["CSV", "outro", "outro"]);
  });

  it("GPS: a origem diz se foi o Suporte, o painel ou um registro antigo", () => {
    const access = { accessed_at: "2026-12-30 12:00:00", viewer_name: "Sup", subject_name: "Ana", context: "detalhe", support_master_id: null, ...plain };
    expect(read(GPS_ACCESS_COLUMNS, access)).toMatchObject({ viewer: "Sup", subject: "Ana", origin: "Painel do Admin" });
    expect(read(GPS_ACCESS_COLUMNS, { ...access, context: null })).toMatchObject({ origin: "Registro anterior ao contexto" });
    expect(read(GPS_ACCESS_COLUMNS, { ...access, ...support, support_master_id: "m1" })).toMatchObject({ origin: "Suporte Primor (Master m1)" });
  });
});
