import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RouteKanban } from "../src/route-board";
import { AddStopForm } from "../src/route-add-stop";
import { buildBoard, moveStop, parseStoredRouteFilters, pdvsToAdd, planStopAddition, routeStopOrder, type BoardRow, openDays } from "../src/route-board-model";
import { FILTER_SCOPES } from "../src/persisted-filters";
import { RouteGroupActions, type RouteSummary } from "../src/route-revision-panel";

const noop = () => undefined;
const plain = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const row = (promoter: "ana" | "bia", date: string, order: number, pdv: string): BoardRow => ({
  id: `rota-${promoter}-${date}`,
  route_stop_id: `parada-${promoter}-${date}-${order}`,
  route_date: date,
  promoter_id: promoter,
  promoter_name: promoter === "ana" ? "Ana" : "Bia Terceira",
  pdv_id: pdv,
  pdv_name: `Mercado ${pdv}`,
  clifor: `C-${pdv}`,
  order_index: order,
});

const promoters = [{ id: "bia", username: "Bia Terceira" }, { id: "ana", username: "Ana" }, { id: "caio", username: "Caio" }];
const dates = ["2026-12-23", "2026-12-24"];
const rows = [
  row("bia", "2026-12-23", 1, "Gama"),
  row("ana", "2026-12-23", 2, "Beta"),
  row("ana", "2026-12-23", 1, "Alfa"),
  row("ana", "2026-12-24", 1, "Alfa"),
];
const visits = [{ pdv_id: "Alfa", promoter_id: "ana", route_stop_id: "parada-ana-2026-12-23-1", status: "COMPLETED", started_at: "2026-12-23T12:00:00Z" }];
const board = () => buildBoard({ rows, visits, today: "2026-12-24", dates, promoters });

describe("quadro das Rotas", () => {
  it("tem uma linha por Promotor, em ordem de nome, inclusive quem não tem Rota", () => {
    expect(board().map((line) => line.promoterName)).toEqual(["Ana", "Bia Terceira", "Caio"]);
    expect(board()[2].cells.map((cell) => cell.stops.length)).toEqual([0, 0]);
  });

  it("não mistura as paradas: cada célula tem só as do Promotor, na ordem da Rota", () => {
    const [ana, bia] = board();
    expect(ana.cells[0].stops.map((stop) => stop.pdvName)).toEqual(["Mercado Alfa", "Mercado Beta"]);
    expect(bia.cells[0].stops.map((stop) => stop.pdvName)).toEqual(["Mercado Gama"]);
    expect(ana.cells[0].routeIds).toEqual(["rota-ana-2026-12-23"]);
  });

  it("traz a situação e o atraso de cada parada", () => {
    const [yesterday, today] = board()[0].cells;
    expect(yesterday.stops.map((stop) => [stop.status, stop.late])).toEqual([["Atendido", false], ["Pendente", true]]);
    expect(today.stops.map((stop) => stop.late)).toEqual([false]);
  });

  it("mostra o Promotor de uma parada mesmo que ele não esteja na lista", () => {
    const lines = buildBoard({ rows, visits: [], today: "2026-12-24", dates, promoters: [] });
    expect(lines.map((line) => line.promoterName)).toEqual(["Ana", "Bia Terceira"]);
  });
});

const days = [{ key: "2026-12-23", short: "QUA", name: "Quarta-feira", date: "23/12" }, { key: "2026-12-24", short: "QUI", name: "Quinta-feira", date: "24/12" }];

const renderActions = (routeId: string) => createElement("span", null, `ações ${routeId}`);

describe("kanban da semana", () => {
  const html = renderToString(createElement(RouteKanban, {
    days, lines: board(), today: "2026-12-24", renderActions,
    dayOffsOn: (date: string) => (date === "2026-12-24" ? ["Dia sem Rota: Caio"] : []),
  }));
  const [yesterday, today] = html.split('<article class="route-day-column').slice(1);

  it("tem uma coluna por dia, com cada Rota acima das próprias paradas e sem misturar os Promotores", () => {
    const text = plain(yesterday);
    expect(text.indexOf("ações rota-ana-2026-12-23")).toBeLessThan(text.indexOf("Mercado Alfa"));
    expect(text.indexOf("Mercado Beta")).toBeLessThan(text.indexOf("ações rota-bia-2026-12-23"));
    expect(text.indexOf("ações rota-bia-2026-12-23")).toBeLessThan(text.indexOf("Mercado Gama"));
  });

  it("mostra em cada parada o Clifor, o Promotor, a situação e o atraso", () => {
    const text = plain(yesterday);
    expect(text).toContain("Clifor C-Alfa");
    expect(text).toContain("Ana");
    expect(text).toContain("Atendido");
    expect(text).toContain("Atrasado");
    expect(text).toContain("Terceiro");
  });

  it("dá uma lista com rolagem própria a cada dia", () => {
    expect(html.match(/class="route-stop-list"/g)).toHaveLength(2);
  });

  it("mostra o Dia sem Rota na coluna do dia e avisa o dia sem PDV", () => {
    expect(plain(today)).toContain("Dia sem Rota: Caio");
    expect(plain(yesterday)).not.toContain("Dia sem Rota");
    const empty = renderToString(createElement(RouteKanban, { days, lines: [], today: "2026-12-24", renderActions, dayOffsOn: () => [] }));
    expect(plain(empty)).toContain("Sem PDV nesse dia");
  });
});

describe("cabeçalho da Rota", () => {
  const route: RouteSummary = { id: "rota-1", promoterName: "Ana", routeDate: "2026-12-24", pdvIds: ["Alfa"], regionPdvs: [] };
  const render = (canEdit: boolean) => renderToString(createElement(RouteGroupActions, { route, canEdit, onEdit: noop, onHistory: noop, onDelete: noop }));

  it("tem o X de apagar só quando a Rota pode ser mudada", () => {
    expect(render(true)).toContain('class="route-delete-button" type="button" aria-label="Apagar a Rota de Ana"');
    expect(render(false)).not.toContain("Apagar a Rota");
    expect(render(false)).toContain("Ver histórico da Rota de Ana");
  });
});

describe("endereço do PDV no cartão", () => {
  const pdvs = [{ id: "Alfa", address: "Rua das Flores, 10", city: "Campinas" }, { id: "Beta", address: null, city: "Valinhos" }];
  const lines = buildBoard({ rows, visits, today: "2026-12-24", dates, promoters, pdvs });
  const html = renderToString(createElement(RouteKanban, { days, lines, today: "2026-12-24", renderActions, dayOffsOn: () => [] }));

  it("junta endereço e cidade, e fica sem linha quando não há nenhum", () => {
    expect(lines[0].cells[0].stops.map((stop) => stop.place)).toEqual(["Rua das Flores, 10 · Campinas", "Valinhos"]);
    expect(lines[1].cells[0].stops[0].place).toBe("");
    expect(html.match(/class="stop-address"/g)).toHaveLength(3);
    expect(html).toContain("Rua das Flores, 10 · Campinas");
  });
});

describe("arrastar para mudar a ordem", () => {
  it("leva o PDV arrastado para o lugar do alvo, sem mudar a lista original", () => {
    const order = ["a", "b", "c"];
    expect(moveStop(order, "a", "c")).toEqual(["b", "c", "a"]);
    expect(moveStop(order, "c", "a")).toEqual(["c", "a", "b"]);
    expect(order).toEqual(["a", "b", "c"]);
  });

  it("não faz nada quando o alvo é o próprio PDV ou não está na Rota", () => {
    expect(moveStop(["a", "b"], "a", "a")).toBeNull();
    expect(moveStop(["a", "b"], "a", "z")).toBeNull();
    expect(moveStop(["a", "b"], "z", "a")).toBeNull();
  });

  it("manda todas as paradas da Rota, em ordem, para o servidor não retirar nenhuma", () => {
    // Vale mesmo para PDV que a tela não tem como ativo no cadastro: o que não vai na lista sai da Rota.
    expect(routeStopOrder(rows, "rota-ana-2026-12-23")).toEqual(["Alfa", "Beta"]);
    expect(routeStopOrder(rows, "rota-inexistente")).toEqual([]);
  });

  it("só deixa arrastar as paradas das Rotas que podem ser mudadas", () => {
    const html = renderToString(createElement(RouteKanban, {
      days, lines: board(), today: "2026-12-24", renderActions, dayOffsOn: () => [],
      canReorder: (routeId: string) => routeId === "rota-ana-2026-12-23", onReorder: noop,
    }));
    expect(html.match(/draggable="true"/g)).toHaveLength(2);
    expect(renderToString(createElement(RouteKanban, { days, lines: board(), today: "2026-12-24", renderActions, dayOffsOn: () => [] }))).not.toContain('draggable="true"');
  });
});

describe("filtros lembrados das Rotas", () => {
  const stored = { promoterId: "ana", activeDays: { 0: false, 1: true, 2: true, 3: true, 4: true, 5: true, 6: true } };

  it("entram na lista que o logout apaga", () => {
    expect(FILTER_SCOPES).toContain("rotas-admin");
  });

  it("aceita o que a própria tela guardou e descarta formato estranho", () => {
    expect(parseStoredRouteFilters(stored)).toEqual(stored);
    // Quem tinha a escolha antiga Kanban/Geral guardada não perde o Promotor nem os dias.
    expect(parseStoredRouteFilters({ ...stored, view: "day" })).toEqual(stored);
    expect(parseStoredRouteFilters({ ...stored, promoterId: 7 })).toBeNull();
    expect(parseStoredRouteFilters({ ...stored, activeDays: { 0: true } })).toBeNull();
    expect(parseStoredRouteFilters(null)).toBeNull();
  });
});

const pdv = (id: string, name: string, extra: Partial<{ active: number; region_id: string }> = {}) => ({ id, name, clifor: `C-${id}`, active: 1, region_id: "sul", ...extra });
const catalog = [pdv("Alfa", "Mercado Alfa"), pdv("Delta", "Açougue São João"), pdv("Eco", "Mercado Eco"), pdv("Fim", "Mercado Fechado", { active: 0 }), pdv("Norte", "Mercado do Norte", { region_id: "norte" })];
const ana = { id: "ana", username: "Ana", region_id: "sul" };

describe("adicionar PDV direto na coluna", () => {
  const target = { promoterId: "ana", regionId: "sul", date: "2026-12-23" };
  const names = (query: string) => pdvsToAdd(catalog, rows, target, query).map((item) => item.id);

  it("oferece só PDV ativo, da Região do Promotor e que ainda não está no dia dele", () => {
    expect(names("")).toEqual(["Delta", "Eco"]);
    expect(pdvsToAdd(catalog, rows, { ...target, date: "2026-12-24" }, "").map((item) => item.id)).toEqual(["Delta", "Eco"]);
    expect(pdvsToAdd(catalog, rows, { ...target, regionId: null }, "")).toEqual([]);
  });

  it("procura por nome, sem ligar para acento e maiúscula, ou por Clifor", () => {
    expect(names("acougue sao")).toEqual(["Delta"]);
    expect(names("c-eco")).toEqual(["Eco"]);
    expect(names("nada")).toEqual([]);
  });

  it("põe o PDV no fim da Rota que já existe, mandando todas as paradas", () => {
    expect(planStopAddition(rows, { promoterId: "ana", date: "2026-12-23", pdvId: "Eco" }))
      .toEqual({ method: "PUT", url: "/api/routes/rota-ana-2026-12-23/stops", body: { pdvIds: ["Alfa", "Beta", "Eco"] } });
  });

  it("cria a Rota quando o Promotor não tem nenhuma no dia, e não repete PDV", () => {
    expect(planStopAddition(rows, { promoterId: "caio", date: "2026-12-23", pdvId: "Eco" }))
      .toEqual({ method: "POST", url: "/api/routes", body: { promoterId: "caio", routeDate: "2026-12-23", pdvIds: ["Eco"] } });
    expect(planStopAddition(rows, { promoterId: "ana", date: "2026-12-23", pdvId: "Alfa" })).toBeNull();
  });

  const form = (promoters: typeof ana[]) => renderToString(createElement(AddStopForm, { date: "2026-12-23", promoters, pdvs: catalog, rows, disabled: false, onAdd: noop, onClose: noop }));

  it("com um Promotor só já lista os PDVs; com vários pede o Promotor primeiro", () => {
    expect(plain(form([ana]))).toContain("Açougue São João");
    expect(form([ana])).not.toContain("<select");
    const many = form([ana, { id: "caio", username: "Caio", region_id: "sul" }]);
    expect(many).toContain("<select");
    expect(plain(many)).not.toContain("Açougue São João");
  });

  it("o kanban põe o pé em cada coluna que receber um", () => {
    const html = renderToString(createElement(RouteKanban, {
      days, lines: [], today: "2026-12-24", renderActions, dayOffsOn: () => [],
      renderFooter: (day: { key: string }) => (day.key === "2026-12-24" ? createElement("button", null, "Adicionar PDV") : null),
    }));
    expect(html.match(/class="route-day-footer"/g)).toHaveLength(1);
  });
});

describe("dias em que dá para criar Rota", () => {
  const week = [{ key: "2026-12-21" }, { key: "2026-12-22" }, { key: "2026-12-23" }];

  it("oferece só de hoje em diante", () => {
    expect(openDays(week, "2026-12-22")).toEqual([{ key: "2026-12-22" }, { key: "2026-12-23" }]);
  });

  it("semana passada não oferece dia nenhum", () => {
    expect(openDays(week, "2026-12-24")).toEqual([]);
  });
});
