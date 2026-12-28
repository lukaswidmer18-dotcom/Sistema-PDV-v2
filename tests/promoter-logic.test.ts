import { describe, expect, it } from "vitest";
import type { FieldRoute, FieldVisit } from "../src/field-package";
import {
  completedPdvIds, deletedRouteNotice, formatDayMonth, lateRouteStops, pdvIdsWithStatusToday, pendingChipLabel, promoterToday, routeLoadState, routesForDay, stalePackageNotice, startBlockReason, visitLocalDate,
} from "../src/promoter-logic";

const TZ = "America/Sao_Paulo";
const visit = (overrides: Partial<FieldVisit>): FieldVisit => ({
  id: "v", pdv_id: "p1", status: "COMPLETED", started_at: "2026-12-12 14:00:00", completed_at: "2026-12-12 15:00:00",
  promoter_name: "Ana", pdv_name: "Loja", clifor: "1", boxes_generated: 0, sequence_justification: null, ...overrides,
});

describe("completedPdvIds", () => {
  it("não conta como concluída hoje a Visita concluída ontem (o pacote traz 7 dias)", () => {
    const done = completedPdvIds([visit({ pdv_id: "ontem", local_date: "2026-12-11" }), visit({ pdv_id: "hoje", local_date: "2026-12-12" })], "2026-12-12", TZ);
    expect([...done]).toEqual(["hoje"]);
  });

  it("ignora Visitas incompletas, em andamento e anuladas", () => {
    const done = completedPdvIds([
      visit({ pdv_id: "a", status: "INCOMPLETE", local_date: "2026-12-12" }),
      visit({ pdv_id: "b", status: "IN_PROGRESS", local_date: "2026-12-12" }),
      visit({ pdv_id: "c", local_date: "2026-12-12", annulled_at: "2026-12-12 16:00:00" }),
      visit({ pdv_id: "d", local_date: "2026-12-12" }),
    ], "2026-12-12", TZ);
    expect([...done]).toEqual(["d"]);
  });

  it("calcula o dia pelo fuso da Região quando a Visita antiga não tem local_date", () => {
    // 02:30 UTC de 12/12 ainda é 11/12 às 23:30 em São Paulo.
    const done = completedPdvIds([
      visit({ pdv_id: "madrugada", started_at: "2026-12-12 02:30:00", local_date: null }),
      visit({ pdv_id: "tarde", started_at: "2026-12-12 17:00:00" }),
    ], "2026-12-12", TZ);
    expect([...done]).toEqual(["tarde"]);
  });

  it("não marca nada como concluído quando não dá para saber o dia", () => {
    expect(completedPdvIds([visit({ local_date: null })], "2026-12-12", undefined).size).toBe(0);
  });
});

describe("visitLocalDate e promoterToday", () => {
  it("prefere o local_date do servidor", () => {
    expect(visitLocalDate(visit({ local_date: "2026-12-10", started_at: "2026-12-12 17:00:00" }), TZ)).toBe("2026-12-10");
  });

  it("usa o relógio do aparelho no fuso da Região, não a data de download do pacote", () => {
    const now = new Date("2026-12-12T15:00:00Z");
    expect(promoterToday(TZ, "2026-12-11", now)).toBe("2026-12-12");
    expect(promoterToday("Fuso/Invalido", "2026-12-11", now)).toBe("2026-12-11");
    expect(promoterToday(undefined, "2026-12-11", now)).toBe("2026-12-11");
  });
});

describe("routesForDay e aviso de pacote antigo", () => {
  it("filtra a Rota do dia", () => {
    const route = (date: string): FieldRoute => ({ id: date, route_date: date, promoter_id: "u", promoter_name: "Ana", pdv_id: "p", pdv_name: "L", clifor: "1", order_index: 1 });
    expect(routesForDay([route("2026-12-11"), route("2026-12-12")], "2026-12-12").map((item) => item.route_date)).toEqual(["2026-12-12"]);
  });

  it("avisa só quando o pacote é de outro dia", () => {
    expect(stalePackageNotice("2026-12-11", "2026-12-12")).toBe("Rota de 11/12, desatualizada: conecte para atualizar.");
    expect(stalePackageNotice("2026-12-12", "2026-12-12")).toBe("");
    expect(stalePackageNotice(null, "2026-12-12")).toBe("");
    expect(formatDayMonth("2026-12-12")).toBe("12/12");
  });
});

describe("startBlockReason", () => {
  const base = { online: true, activeVisitPdvName: null, journeyKnown: true, hasJourney: true };
  it("explica por que Iniciar Visita está desabilitado, na ordem de gravidade", () => {
    expect(startBlockReason(base)).toBe("");
    expect(startBlockReason({ ...base, activeVisitPdvName: "Mercado Sol", online: false })).toMatch(/Mercado Sol/);
    expect(startBlockReason({ ...base, online: false })).toMatch(/Sem conexão/);
    expect(startBlockReason({ ...base, hasJourney: false })).toMatch(/Inicie a Jornada/);
  });

  it("não bloqueia quando ainda não se sabe se a Jornada está aberta (a consulta falhou)", () => {
    expect(startBlockReason({ ...base, journeyKnown: false, hasJourney: false })).toBe("");
  });
});

describe("routeLoadState", () => {
  it("não confunde carregando nem erro com 'Sem Rota hoje'", () => {
    expect(routeLoadState({ loading: true, loadError: "", routeCount: 0 })).toBe("loading");
    expect(routeLoadState({ loading: false, loadError: "Sem conexão", routeCount: 0 })).toBe("error");
    expect(routeLoadState({ loading: false, loadError: "", routeCount: 0 })).toBe("empty");
    expect(routeLoadState({ loading: true, loadError: "", routeCount: 2 })).toBe("ready");
  });
  it("formata a pastilha de pendências", () => expect(pendingChipLabel(3)).toBe("3 a enviar"));
});

describe("pdvIdsWithStatusToday", () => {
  it("filtra pelo estado pedido, só do dia de hoje, e ignora anuladas", () => {
    const visits = [
      visit({ pdv_id: "inc-hoje", status: "INCOMPLETE", local_date: "2026-12-12" }),
      visit({ pdv_id: "inc-ontem", status: "INCOMPLETE", local_date: "2026-12-11" }),
      visit({ pdv_id: "inc-anulada", status: "INCOMPLETE", local_date: "2026-12-12", annulled_at: "2026-12-12 18:00:00" }),
      visit({ pdv_id: "concluida", local_date: "2026-12-12" }),
    ];
    expect([...pdvIdsWithStatusToday(visits, "INCOMPLETE", "2026-12-12", TZ)]).toEqual(["inc-hoje"]);
  });

  it("calcula o dia pelo início quando a Visita antiga não traz local_date", () => {
    const old = visit({ pdv_id: "antiga", status: "INCOMPLETE", started_at: "2026-12-12 02:00:00" });
    expect([...pdvIdsWithStatusToday([old], "INCOMPLETE", "2026-12-11", TZ)]).toEqual(["antiga"]);
  });
});

describe("aviso de Rota apagada", () => {
  it("sem Rota apagada não avisa nada", () => {
    expect(deletedRouteNotice(undefined, "2026-12-16")).toBe("");
    expect(deletedRouteNotice([], "2026-12-16")).toBe("");
  });

  it("a Rota de hoje, em texto neutro e sem motivo", () => {
    const text = deletedRouteNotice([{ routeDate: "2026-12-16" }], "2026-12-16");
    expect(text).toBe("A Rota de hoje foi retirada pela coordenação e não tem mais paradas. Para uma nova Rota, fale com a sua coordenação.");
    expect(text).not.toMatch(/suspeit|fraude|erro|culpa/i);
  });

  it("uma Rota futura e mais de uma, sem repetir a data", () => {
    expect(deletedRouteNotice([{ routeDate: "2026-12-17" }], "2026-12-16")).toContain("A Rota de 17/12 foi retirada");
    const both = deletedRouteNotice([{ routeDate: "2026-12-17" }, { routeDate: "2026-12-16" }, { routeDate: "2026-12-17" }], "2026-12-16");
    expect(both).toContain("As Rotas de hoje e de 17/12 foram retiradas");
    expect(both).toContain("não têm mais paradas");
  });
});

describe("lateRouteStops (paradas de dias passados ainda sem Visita completa)", () => {
  const route = (overrides: Partial<FieldRoute>): FieldRoute => ({
    id: "r", route_date: "2026-12-21", promoter_id: "u1", promoter_name: "Ana", pdv_id: "p1", pdv_name: "Loja", clifor: "1", order_index: 1, ...overrides,
  });
  const TODAY = "2026-12-23";

  it("antes de o pacote chegar (sem a data de hoje) não lista nada e não quebra a tela", () => {
    expect(lateRouteStops([], [], "", undefined)).toEqual([]);
    expect(lateRouteStops([route({})], [], "", undefined)).toEqual([]);
  });

  it("lista a parada de ontem e de anteontem sem Visita completa, a mais antiga primeiro", () => {
    const late = lateRouteStops([route({ id: "b", route_date: "2026-12-22", pdv_id: "p2" }), route({ id: "a", route_date: "2026-12-21", pdv_id: "p1" })], [], TODAY, TZ);
    expect(late.map((row) => row.pdv_id)).toEqual(["p1", "p2"]);
  });

  it("não lista hoje nem dias futuros", () => {
    const late = lateRouteStops([route({ route_date: "2026-12-23" }), route({ route_date: "2026-12-24", pdv_id: "p2" })], [], TODAY, TZ);
    expect(late).toEqual([]);
  });

  it("não lista parada com Visita completa no dia da Rota", () => {
    const late = lateRouteStops([route({})], [visit({ pdv_id: "p1", local_date: "2026-12-21" })], TODAY, TZ);
    expect(late).toEqual([]);
  });

  it("Visita completa depois do dia da Rota também cobre a parada", () => {
    const late = lateRouteStops([route({})], [visit({ pdv_id: "p1", local_date: "2026-12-22" })], TODAY, TZ);
    expect(late).toEqual([]);
  });

  it("Visita incompleta, em andamento ou anulada não cobre a parada", () => {
    const visits = [
      visit({ pdv_id: "p1", status: "INCOMPLETE", local_date: "2026-12-21" }),
      visit({ pdv_id: "p1", status: "IN_PROGRESS", local_date: "2026-12-21" }),
      visit({ pdv_id: "p1", local_date: "2026-12-21", annulled_at: "2026-12-22 10:00:00" }),
    ];
    expect(lateRouteStops([route({})], visits, TODAY, TZ)).toHaveLength(1);
  });

  it("Visita completa em outro PDV ou antes do dia da Rota não cobre", () => {
    const visits = [visit({ pdv_id: "outro", local_date: "2026-12-21" }), visit({ pdv_id: "p1", local_date: "2026-12-20" })];
    expect(lateRouteStops([route({})], visits, TODAY, TZ)).toHaveLength(1);
  });

  it("ignora rota com mais de 2 dias (fora do prazo, o pacote nem a traz)", () => {
    expect(lateRouteStops([route({ route_date: "2026-12-20" })], [], TODAY, TZ)).toEqual([]);
  });
});
