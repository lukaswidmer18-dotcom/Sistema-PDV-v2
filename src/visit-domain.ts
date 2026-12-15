import { textAnswerProblem } from "./checklist-item-types";

export type ChecklistAnswerDefinition = {
  id: string;
  type: "photo" | "text" | "yes_no" | "multiple_choice";
  required: boolean;
  minPhotos?: number;
  maxPhotos?: number;
  choices?: string[];
  photoRequired?: boolean;
};

export type VisitCompletionInput = {
  facadePhotoCount: number;
  validityCount: number;
  noProductsFound: boolean;
  /** "Todos disponíveis": conclui a etapa de Ruptura sem listar Produto. */
  allAvailable?: boolean;
  boxesGenerated: number;
  requiredChecklistCount: number;
  completedRequiredChecklistCount: number;
  stockoutCount?: number;
  priceCheckCount?: number;
};

export type ValidityInput = {
  productBelongsToPdv: boolean;
  expirationDate: string;
  quantity: number;
};

export type PriceCheckInput = {
  productBelongsToPdv: boolean;
  observedPrice: number;
  competitorName?: string | null;
  competitorPrice?: number | null;
};

export type StockoutInput = {
  productIds: string[];
  linkedProductIds: ReadonlySet<string>;
  observation?: string;
};

export type ChecklistAnswerInput = {
  definition: ChecklistAnswerDefinition;
  answer?: unknown;
  photoCount?: number;
};

export type VisitStartInput = {
  journeyOpen: boolean;
  visitAlreadyInProgress: boolean;
  pdvActive: boolean;
  promoterRegionId: string | null;
  pdvRegionId: string | null;
  outOfRoute: boolean;
  outOfRouteReason?: string;
};

export type PhotoUploadInput = {
  mimeType: string;
  byteSize: number;
  sha256: string;
};

export type Coordinates = { latitude: number | null; longitude: number | null };

export function isRealCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function localDateInTimeZone(instant: string | Date, timeZone: string): string | null {
  if (!isValidTimeZone(timeZone)) return null;
  const value = typeof instant === "string" && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(instant)
    ? `${instant.replace(" ", "T")}Z`
    : instant;
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function validateVisitStart(input: VisitStartInput): string[] {
  const errors: string[] = [];
  if (!input.journeyOpen) errors.push("Inicie a Jornada antes da Visita");
  if (input.visitAlreadyInProgress) errors.push("Já existe uma Visita em andamento");
  if (!input.pdvActive) errors.push("PDV não encontrado ou inativo");
  if (!input.promoterRegionId || input.promoterRegionId !== input.pdvRegionId) errors.push("PDV não pertence à Região do Promotor");
  if (input.outOfRoute && (input.outOfRouteReason?.trim().length ?? 0) < 10) errors.push("Visita fora da Rota exige motivo de pelo menos 10 caracteres");
  return errors;
}

export function validatePhotoUpload(input: PhotoUploadInput): string[] {
  const errors: string[] = [];
  if (input.mimeType !== "image/jpeg") errors.push("A foto deve estar no formato JPEG");
  if (!Number.isInteger(input.byteSize) || input.byteSize < 1 || input.byteSize > 1_572_864) errors.push("A foto deve ter até 1,5 MB");
  if (!/^[\da-f]{64}$/i.test(input.sha256)) errors.push("Checksum da foto inválido");
  return errors;
}

export function validateCoordinates(input: Coordinates): string[] {
  const { latitude, longitude } = input;
  if (latitude === null && longitude === null) return [];
  if (latitude === null || longitude === null) return ["Latitude e longitude devem vir juntas"];
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return ["Coordenadas inválidas"];
  }
  return [];
}

export function validateValidity(input: ValidityInput): string[] {
  const errors: string[] = [];
  if (!input.productBelongsToPdv) errors.push("Produto não vinculado ao PDV");
  if (!isRealCalendarDate(input.expirationDate)) errors.push("Data de vencimento inválida");
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) errors.push("Quantidade deve ser um inteiro maior que zero");
  return errors;
}

export function validateStockout(input: StockoutInput): string[] {
  const errors: string[] = [];
  if (new Set(input.productIds).size !== input.productIds.length) errors.push("Produto repetido na lista de Ruptura");
  if (input.productIds.some((id) => !input.linkedProductIds.has(id))) errors.push("Produto não vinculado ao PDV");
  if ((input.observation ?? "").length > 500) errors.push("Observação deve ter até 500 caracteres");
  return errors;
}

export function validatePriceCheck(input: PriceCheckInput): string[] {
  const errors: string[] = [];
  if (!input.productBelongsToPdv) errors.push("Produto não vinculado ao PDV");
  if (!Number.isFinite(input.observedPrice) || input.observedPrice < 0) errors.push("Preço observado inválido");
  if (input.competitorPrice != null && (!Number.isFinite(input.competitorPrice) || input.competitorPrice < 0)) {
    errors.push("Preço do concorrente inválido");
  }
  if (input.competitorPrice != null && !input.competitorName?.trim()) errors.push("Informe o concorrente ou remova o preço dele");
  if ((input.competitorName?.length ?? 0) > 160) errors.push("Nome do concorrente deve ter até 160 caracteres");
  return errors;
}

/** Mensagens do vínculo entre a resposta e a foto que ela exige (ticket 05); o encerramento as reconhece pelo texto. */
export const PHOTO_REQUIRED_MESSAGE = "Foto obrigatória para esta resposta";
export const PHOTO_WITHOUT_ANSWER_MESSAGE = "Foto sem resposta: responda o item ou remova a foto";

export function validateChecklistAnswer(input: ChecklistAnswerInput): string[] {
  const { definition, answer } = input;
  const photoCount = input.photoCount ?? 0;
  const hasAnswer = answer !== undefined && answer !== null && answer !== "";
  const errors: string[] = [];

  if (definition.type === "photo") {
    const minimum = definition.minPhotos ?? 0;
    const maximum = definition.maxPhotos ?? minimum;
    if (!Number.isInteger(photoCount) || photoCount < minimum || photoCount > maximum) {
      errors.push(`Envie de ${minimum} a ${maximum} foto(s)`);
    }
    return errors;
  }

  if (definition.required && !hasAnswer) errors.push("Resposta obrigatória");
  if (definition.type === "text" && hasAnswer) {
    if (typeof answer !== "string") errors.push("Resposta deve ser texto");
    else {
      const problem = textAnswerProblem(answer);
      if (problem) errors.push(problem);
    }
  }
  if (definition.type === "yes_no" && hasAnswer && typeof answer !== "boolean") errors.push("Resposta deve ser Sim ou Não");
  if (definition.type === "multiple_choice" && hasAnswer
    && (typeof answer !== "string" || !definition.choices?.includes(answer))) {
    errors.push("Escolha uma opção válida");
  }
  if (definition.photoRequired) {
    // A foto e a resposta andam juntas: responder exige a foto, e foto sem resposta não fica solta.
    if (hasAnswer && photoCount < 1) errors.push(PHOTO_REQUIRED_MESSAGE);
    if (!hasAnswer && photoCount >= 1) errors.push(PHOTO_WITHOUT_ANSWER_MESSAGE);
  }
  return errors;
}

export function validateVisitCompletion(input: VisitCompletionInput): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(input.facadePhotoCount) || input.facadePhotoCount < 1) errors.push("Foto de fachada obrigatória");
  if (typeof input.noProductsFound !== "boolean") errors.push("Confirme se encontrou produtos");
  if (!Number.isInteger(input.validityCount) || input.validityCount < 0) errors.push("Estado da Validade inválido");
  if (input.noProductsFound && input.validityCount > 0) errors.push("Não encontrei produtos exclui o registro de Validade");
  if (!input.noProductsFound && input.validityCount < 1) errors.push("Registre uma Validade ou confirme que não encontrou produtos");
  if (!Number.isInteger(input.boxesGenerated) || input.boxesGenerated < 0) errors.push("Caixas abertas deve ser um inteiro maior ou igual a zero");
  if (!Number.isInteger(input.requiredChecklistCount) || input.requiredChecklistCount < 0
    || !Number.isInteger(input.completedRequiredChecklistCount)
    || input.completedRequiredChecklistCount < 0
    || input.completedRequiredChecklistCount > input.requiredChecklistCount) {
    errors.push("Estado do Checklist inválido");
  } else if (input.completedRequiredChecklistCount < input.requiredChecklistCount) {
    errors.push("Preencha todos os itens obrigatórios do Checklist");
  }
  if (input.noProductsFound && ((input.stockoutCount ?? 0) > 0 || (input.priceCheckCount ?? 0) > 0)) {
    errors.push("Não encontrei produtos exclui Ruptura e Pesquisa de preço");
  }
  if (input.allAvailable && input.noProductsFound) errors.push("Todos disponíveis não vale com Não encontrei produtos");
  if (input.allAvailable && (input.stockoutCount ?? 0) > 0) errors.push("Todos disponíveis exclui Ruptura registrada");
  return errors;
}

export function validateIncompleteReason(reason: string): string[] {
  if (!reason.trim()) return ["Informe o motivo para encerrar a Visita como incompleta"];
  if (reason.trim().length > 500) return ["Motivo deve ter até 500 caracteres"];
  return [];
}
