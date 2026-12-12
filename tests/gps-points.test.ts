import { describe, expect, it } from "vitest";
import {
  LIVE_FRESH_SECONDS, buildMapModel, formatAccuracy, formatAge, formatDistance, formatEventTime, haversineMeters, parseDbTimestamp, popupContent,
  type HistoryRow, type LiveRow, type MapModelInput, type PdvRow,
} from "../src/gps-points";

const NOW = Date.parse("2026-12-12T15:00:00Z");

function live(overrides: Partial<LiveRow> = {}): LiveRow {
  return {
    user_id: "u1", username: "Ana Costa", latitude: -23.55052, longitude: -46.63331, accuracy: 18.4, received_at: "2026-12-12 14:59:30", journey_started_at: "2026-12-12 11:00:00",
    region_id: "r1", region_name: "São Paulo", region_time_zone: "America/Sao_Paulo",
    visit_id: null, visit_started_at: null, pdv_id: null, pdv_name: null, pdv_clifor: null, pdv_latitude: null, pdv_longitude: null, ...overrides,
  };
}

function event(overrides: Partial<HistoryRow> = {}): HistoryRow {
  return {
    id: "j1:start", user_id: "u1", username: "Ana Costa", event_type: "journey_start", event: "Início da Jornada", captured_at: "2026-12-11 11:00:00",
    latitude: -23.55, longitude: -46.63, accuracy: 30, region_id: "r1", region_name: "São Paulo", region_time_zone: "America/Sao_Paulo",
    visit_id: null, visit_status: null, pdv_id: null, pdv_name: null, pdv_clifor: null, pdv_latitude: null, pdv_longitude: null, ...overrides,
  };
}

function pdv(overrides: Partial<PdvRow> = {}): PdvRow {
  return { id: "p1", name: "Loja Centro", clifor: "100", active: 1, latitude: -23.56, longitude: -46.64, region_id: "r1", region_name: "São Paulo", ...overrides };
}

function input(overrides: Partial<MapModelInput> = {}): MapModelInput {
  return { mode: "live", live: [], history: [], pdvs: [], showPdvs: false, promoterId: null, regionId: null, now: NOW, ...overrides };
}

describe("datas do banco e formatação", () => {
  it("lê o texto UTC do SQLite e aceita ISO com zona", () => {
    expect(parseDbTimestamp("2026-12-12 15:00:00")).toBe(NOW);
    expect(parseDbTimestamp("2026-12-12T15:00:00Z")).toBe(NOW);
    expect(parseDbTimestamp("2026-12-12T12:00:00-03:00")).toBe(NOW);
    expect(Number.isNaN(parseDbTimestamp("lixo"))).toBe(true);
    expect(Number.isNaN(parseDbTimestamp(null))).toBe(true);
  });

  it("mostra a hora no fuso da Região quando ele é válido e cai no fuso do navegador quando não", () => {
    expect(formatEventTime("2026-12-12 15:00:00", "America/Sao_Paulo")).toMatch(/12\/12\/2026.*12:00:00/);
    expect(formatEventTime("2026-12-12 15:00:00", "America/Manaus")).toMatch(/11:00:00/);
    expect(formatEventTime("2026-12-12 15:00:00", "Nao/Existe")).toMatch(/12\/12\/2026/);
    expect(formatEventTime("lixo", "America/Sao_Paulo")).toBe("—");
  });

  it("formata precisão, distância e idade", () => {
    expect(formatAccuracy(18.4)).toBe("±18 m");
    expect(formatAccuracy(null)).toBe("—");
    expect(formatDistance(42.4)).toBe("42 m");
    expect(formatDistance(1530)).toBe("1,5 km");
    expect(formatDistance(null)).toBe("—");
    expect(formatAge(45)).toBe("há 45 s");
    expect(formatAge(300)).toBe("há 5 min");
    expect(formatAge(3 * 3600 + 120)).toBe("há 3 h 2 min");
  });
});

describe("distância", () => {
  it("calcula haversine em metros", () => {
    expect(haversineMeters([0, 0], [0, 0])).toBe(0);
    // 1 grau de latitude no equador ~ 111,19 km
    expect(haversineMeters([0, 0], [1, 0])).toBeGreaterThan(111_000);
    expect(haversineMeters([0, 0], [1, 0])).toBeLessThan(111_400);
    // Praça da Sé a Av. Paulista (aprox. 2,5 km)
    const distance = haversineMeters([-23.5505, -46.6333], [-23.5614, -46.6559]);
    expect(distance).toBeGreaterThan(2_400);
    expect(distance).toBeLessThan(2_800);
  });

  it("é simétrica e atravessa o antimeridiano pelo caminho curto", () => {
    expect(haversineMeters([10, 20], [30, 40])).toBeCloseTo(haversineMeters([30, 40], [10, 20]), 6);
    expect(haversineMeters([0, 179.5], [0, -179.5])).toBeLessThan(112_000);
  });
});

describe("posições ao vivo", () => {
  it("considera atual até 120 s e desatualizada depois", () => {
    expect(LIVE_FRESH_SECONDS).toBe(120);
    const model = buildMapModel(input({ live: [
      live({ user_id: "a", received_at: "2026-12-12 14:58:00" }), // exatamente 120 s
      live({ user_id: "b", received_at: "2026-12-12 14:57:59" }), // 121 s
      live({ user_id: "c", received_at: "2026-12-12 15:00:03" }), // relógio adiantado
      live({ user_id: "d", received_at: "lixo" }),
    ] }));
    expect(model.live.map((feature) => [feature.userId, feature.fresh])).toEqual([["a", true], ["b", false], ["c", true], ["d", false]]);
    expect(model.live[0].ageSeconds).toBe(120);
    expect(model.live[3].ageSeconds).toBeNull();
  });

  it("liga a Visita em andamento ao PDV, mede a distância e traça a linha", () => {
    const model = buildMapModel(input({ live: [live({ visit_id: "v1", visit_started_at: "2026-12-12 14:00:00", pdv_id: "p1", pdv_name: "Loja Centro", pdv_clifor: "100", pdv_latitude: -23.5515, pdv_longitude: -46.63331 })] }));
    expect(model.live[0].pdv?.name).toBe("Loja Centro");
    expect(model.live[0].pdv?.distanceMeters).toBeGreaterThan(95);
    expect(model.live[0].pdv?.distanceMeters).toBeLessThan(125);
    expect(model.lines).toHaveLength(1);
    expect(model.lines[0].from).toEqual([-23.55052, -46.63331]);
    expect(model.lines[0].to).toEqual([-23.5515, -46.63331]);
    expect(model.pdvs).toEqual([expect.objectContaining({ id: "p1", linked: true })]);
  });

  it("em visita num PDV sem coordenada: mostra o nome, sem linha, sem distância e sem pino", () => {
    const model = buildMapModel(input({ live: [live({ visit_id: "v1", pdv_id: "p9", pdv_name: "Loja Nova", pdv_clifor: "900" })] }));
    expect(model.live[0].pdv).toMatchObject({ name: "Loja Nova", latitude: null, longitude: null, distanceMeters: null });
    expect(model.lines).toEqual([]);
    expect(model.pdvs).toEqual([]);
    expect(popupContent(model.live[0]).rows).toContainEqual({ label: "Distância ao PDV", value: "—" });
  });

  it("descarta posição sem coordenada válida e conta quantas foram descartadas", () => {
    const model = buildMapModel(input({ live: [live({ user_id: "x", latitude: Number.NaN }), live({ user_id: "y", latitude: 95 }), live({ user_id: "ok" })] }));
    expect(model.live.map((feature) => feature.userId)).toEqual(["ok"]);
    expect(model.skippedWithoutCoordinates).toBe(2);
  });

  it("filtra por Promotor e por Região", () => {
    const rows = [live({ user_id: "a", region_id: "r1" }), live({ user_id: "b", region_id: "r2" }), live({ user_id: "c", region_id: null })];
    expect(buildMapModel(input({ live: rows, promoterId: "b" })).live.map((feature) => feature.userId)).toEqual(["b"]);
    expect(buildMapModel(input({ live: rows, regionId: "r1" })).live.map((feature) => feature.userId)).toEqual(["a"]);
    expect(buildMapModel(input({ live: rows, promoterId: "a", regionId: "r2" })).live).toEqual([]);
  });

  it("ignora as linhas de histórico no modo ao vivo e vice-versa", () => {
    const model = buildMapModel(input({ mode: "live", live: [live()], history: [event()] }));
    expect(model.live).toHaveLength(1);
    expect(model.evidence).toHaveLength(0);
    const history = buildMapModel(input({ mode: "history", live: [live()], history: [event()] }));
    expect(history.live).toHaveLength(0);
    expect(history.evidence).toHaveLength(1);
  });
});

describe("evidências do histórico", () => {
  it("guarda o tipo do evento e liga o fim da Visita ao PDV", () => {
    const model = buildMapModel(input({ mode: "history", history: [
      event({ id: "j1:start" }),
      event({ id: "v1:end", event_type: "visit_end", event: "Fim da Visita", visit_id: "v1", visit_status: "COMPLETED", pdv_id: "p1", pdv_name: "Loja Centro", pdv_clifor: "100", pdv_latitude: -23.5505, pdv_longitude: -46.63 }),
    ] }));
    expect(model.evidence.map((feature) => feature.eventType)).toEqual(["journey_start", "visit_end"]);
    expect(model.evidence[0].eventLabel).toBe("Início da Jornada");
    expect(model.evidence[0].pdv).toBeNull();
    expect(model.evidence[1].pdv?.distanceMeters).toBeGreaterThan(40);
    expect(model.evidence[1].pdv?.distanceMeters).toBeLessThan(70);
    expect(model.lines).toHaveLength(1);
    expect(model.lines[0].id).toBe("line:v1:end");
  });

  it("não deixa evidência sem posição ir para o mapa", () => {
    const model = buildMapModel(input({ mode: "history", history: [event({ id: "a", latitude: null, longitude: null }), event({ id: "b", latitude: -23.5, longitude: null }), event({ id: "c" })] }));
    expect(model.evidence.map((feature) => feature.id)).toEqual(["c"]);
    expect(model.skippedWithoutCoordinates).toBe(2);
  });

  it("filtra o histórico por Promotor e Região", () => {
    const rows = [event({ id: "a", user_id: "u1", region_id: "r1" }), event({ id: "b", user_id: "u2", region_id: "r2" })];
    expect(buildMapModel(input({ mode: "history", history: rows, promoterId: "u2" })).evidence.map((feature) => feature.id)).toEqual(["b"]);
    expect(buildMapModel(input({ mode: "history", history: rows, regionId: "r1" })).evidence.map((feature) => feature.id)).toEqual(["a"]);
  });

  it("mostra o PDV ligado uma vez só, mesmo com várias Visitas nele", () => {
    const visit = (id: string) => event({ id, event_type: "visit_end", pdv_id: "p1", pdv_name: "Loja Centro", pdv_clifor: "100", pdv_latitude: -23.56, pdv_longitude: -46.64 });
    const model = buildMapModel(input({ mode: "history", history: [visit("a"), visit("b")] }));
    expect(model.pdvs).toHaveLength(1);
    expect(model.lines).toHaveLength(2);
  });
});

describe("pinos de PDV", () => {
  it("só mostra PDVs soltos com o interruptor ligado", () => {
    expect(buildMapModel(input({ live: [live()], pdvs: [pdv()] })).pdvs).toEqual([]);
    const shown = buildMapModel(input({ live: [live()], pdvs: [pdv()], showPdvs: true }));
    expect(shown.pdvs).toEqual([expect.objectContaining({ id: "p1", linked: false, regionName: "São Paulo" })]);
  });

  it("ignora PDV inativo, filtra por Região e conta os sem coordenada", () => {
    const pdvs = [
      pdv({ id: "ativo" }), pdv({ id: "inativo", active: 0 }), pdv({ id: "outra", region_id: "r2" }),
      pdv({ id: "sem1", latitude: null, longitude: null }), pdv({ id: "sem2", latitude: undefined, longitude: undefined }),
    ];
    const model = buildMapModel(input({ pdvs, showPdvs: true, regionId: "r1" }));
    expect(model.pdvs.map((pin) => pin.id)).toEqual(["ativo"]);
    expect(model.pdvsWithoutCoordinates).toBe(2);
  });

  it("limita a quantidade de pinos e informa quantos ficaram de fora", () => {
    const pdvs = Array.from({ length: 5 }, (_, index) => pdv({ id: `p${index}`, latitude: -23 - index / 100 }));
    const model = buildMapModel(input({ pdvs, showPdvs: true, maxPdvPins: 3 }));
    expect(model.pdvs).toHaveLength(3);
    expect(model.truncatedPdvs).toBe(2);
  });

  it("não repete o PDV ligado à posição quando ele também está na lista", () => {
    const model = buildMapModel(input({ live: [live({ pdv_id: "p1", pdv_name: "Loja Centro", pdv_latitude: -23.56, pdv_longitude: -46.64 })], pdvs: [pdv()], showPdvs: true }));
    expect(model.pdvs).toHaveLength(1);
    expect(model.pdvs[0].linked).toBe(true);
  });
});

describe("enquadramento do mapa", () => {
  it("é nulo sem nenhum ponto", () => {
    expect(buildMapModel(input()).bounds).toBeNull();
  });

  it("cobre as posições e o PDV ligado, e ignora PDVs soltos quando há posições", () => {
    const model = buildMapModel(input({
      live: [live({ user_id: "a", latitude: -23.5, longitude: -46.6 }), live({ user_id: "b", latitude: -23.6, longitude: -46.7, pdv_id: "p1", pdv_name: "L", pdv_latitude: -23.65, pdv_longitude: -46.75 })],
      pdvs: [pdv({ id: "longe", latitude: -3, longitude: -60 })], showPdvs: true,
    }));
    expect(model.bounds).toEqual([[-23.65, -46.75], [-23.5, -46.6]]);
  });

  it("sem posições, usa os pinos de PDV visíveis", () => {
    const model = buildMapModel(input({ pdvs: [pdv({ id: "a", latitude: -23, longitude: -46 }), pdv({ id: "b", latitude: -24, longitude: -47 })], showPdvs: true }));
    expect(model.bounds).toEqual([[-24, -47], [-23, -46]]);
  });
});

describe("conteúdo dos balões", () => {
  it("identifica quem, PDV, hora no fuso da Região, precisão e situação", () => {
    const model = buildMapModel(input({ live: [live({ received_at: "2026-12-12 14:50:00", visit_id: "v", pdv_id: "p1", pdv_name: "Loja Centro", pdv_clifor: "100", pdv_latitude: -23.5515, pdv_longitude: -46.63331 })] }));
    const popup = popupContent(model.live[0]);
    expect(popup.title).toBe("Ana Costa");
    const rows = Object.fromEntries(popup.rows.map((row) => [row.label, row.value]));
    expect(rows["Situação"]).toBe("Desatualizada (há 10 min)");
    expect(rows["Recebida em"]).toMatch(/11:50:00/);
    expect(rows["Precisão"]).toBe("±18 m");
    expect(rows["Em visita no PDV"]).toBe("Loja Centro (Clifor 100)");
    expect(rows["Distância ao PDV"]).toMatch(/m$/);
  });

  it("descreve evidência e PDV", () => {
    const history = buildMapModel(input({ mode: "history", history: [event({ event_type: "journey_end", captured_at: "2026-12-11 21:00:00" })] }));
    const rows = Object.fromEntries(popupContent(history.evidence[0]).rows.map((row) => [row.label, row.value]));
    expect(rows["Evento"]).toBe("Fim da Jornada");
    expect(rows["Registrado em"]).toMatch(/18:00:00/);
    const pdvPopup = popupContent(buildMapModel(input({ pdvs: [pdv()], showPdvs: true })).pdvs[0]);
    expect(pdvPopup.title).toBe("Loja Centro");
    expect(pdvPopup.rows).toContainEqual({ label: "Clifor", value: "100" });
  });
});
