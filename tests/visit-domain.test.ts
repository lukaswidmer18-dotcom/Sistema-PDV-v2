import { describe, expect, it } from "vitest";
import {
  isRealCalendarDate,
  localDateInTimeZone,
  validateChecklistAnswer,
  validateCoordinates,
  validateVisitCompletion,
  validateVisitStart,
  validateValidity,
} from "../src/visit-domain";

describe("datas de operação", () => {
  it("aceita datas reais e anos bissextos", () => {
    expect(isRealCalendarDate("2024-02-29")).toBe(true);
    expect(isRealCalendarDate("2025-02-29")).toBe(false);
    expect(isRealCalendarDate("2026-13-01")).toBe(false);
  });

  it("calcula o dia local da Região a partir do instante UTC", () => {
    expect(localDateInTimeZone("2026-12-11 02:30:00", "America/Sao_Paulo")).toBe("2026-12-10");
    expect(localDateInTimeZone("2026-12-11T02:30:00Z", "fuso-inexistente")).toBeNull();
  });
});

describe("início da Visita", () => {
  const validStart = {
    journeyOpen: true,
    visitAlreadyInProgress: false,
    pdvActive: true,
    promoterRegionId: "region-1",
    pdvRegionId: "region-1",
    outOfRoute: false,
  };

  it("aceita uma Visita de PDV ativo na Região da Jornada aberta", () => {
    expect(validateVisitStart(validStart)).toEqual([]);
  });

  it("exige Jornada, impede duas Visitas simultâneas e respeita a Região", () => {
    expect(validateVisitStart({
      ...validStart,
      journeyOpen: false,
      visitAlreadyInProgress: true,
      pdvActive: false,
      pdvRegionId: "region-2",
    })).toHaveLength(4);
  });

  it("exige motivo de ao menos 10 caracteres para visita fora da Rota", () => {
    expect(validateVisitStart({ ...validStart, outOfRoute: true, outOfRouteReason: "Urgente" })).toHaveLength(1);
    expect(validateVisitStart({ ...validStart, outOfRoute: true, outOfRouteReason: "Solicitado pelo gestor" })).toEqual([]);
  });
});

describe("dados coletados na Visita", () => {
  it("aceita coordenadas ausentes ou dentro dos limites geográficos", () => {
    expect(validateCoordinates({ latitude: null, longitude: null })).toEqual([]);
    expect(validateCoordinates({ latitude: -90, longitude: 180 })).toEqual([]);
  });

  it("recusa coordenada parcial ou fora dos limites", () => {
    expect(validateCoordinates({ latitude: -23.5, longitude: null })).toContain("Latitude e longitude devem vir juntas");
    expect(validateCoordinates({ latitude: 91, longitude: 0 })).toContain("Coordenadas inválidas");
  });

  it("exige produto vinculado, validade real e quantidade positiva inteira", () => {
    expect(validateValidity({ productBelongsToPdv: true, expirationDate: "2028-02-29", quantity: 1 })).toEqual([]);
    expect(validateValidity({ productBelongsToPdv: false, expirationDate: "2028-02-30", quantity: 0 })).toHaveLength(3);
  });
});

describe("Checklist e conclusão", () => {
  it("trata a resposta Não como resposta válida para item Sim/Não obrigatório", () => {
    expect(validateChecklistAnswer({
      definition: { id: "check-1", type: "yes_no", required: true },
      answer: false,
    })).toEqual([]);
  });

  it("recusa resposta fora das opções e foto obrigatória ausente", () => {
    expect(validateChecklistAnswer({
      definition: { id: "check-2", type: "multiple_choice", required: true, choices: ["Sim", "Não"], photoRequired: true },
      answer: "Talvez",
      photoCount: 0,
    })).toEqual(["Escolha uma opção válida", "Foto obrigatória para esta resposta"]);
  });

  it("aceita conclusão completa e aponta os requisitos que faltam", () => {
    const complete = {
      facadePhotoCount: 1,
      validityCount: 1,
      noProductsFound: false,
      boxesGenerated: 0,
      requiredChecklistCount: 2,
      completedRequiredChecklistCount: 2,
    };
    expect(validateVisitCompletion(complete)).toEqual([]);
    expect(validateVisitCompletion({ ...complete, facadePhotoCount: 0, validityCount: 0, completedRequiredChecklistCount: 1 })).toHaveLength(3);
  });

  it('"Todos disponíveis" não vale com Ruptura registrada nem com Não encontrei produtos', () => {
    const complete = { facadePhotoCount: 1, validityCount: 1, noProductsFound: false, boxesGenerated: 0, requiredChecklistCount: 0, completedRequiredChecklistCount: 0 };
    expect(validateVisitCompletion({ ...complete, allAvailable: true })).toEqual([]);
    expect(validateVisitCompletion({ ...complete, allAvailable: true, stockoutCount: 1 })).toEqual(["Todos disponíveis exclui Ruptura registrada"]);
    expect(validateVisitCompletion({ ...complete, validityCount: 0, noProductsFound: true, allAvailable: true })).toContain("Todos disponíveis não vale com Não encontrei produtos");
  });
});
