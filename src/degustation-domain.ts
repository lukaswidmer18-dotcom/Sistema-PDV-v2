import { isRealCalendarDate } from "./visit-domain";

export const degustationFields = ["supervisor", "eventDate", "startsAt", "endsAt", "city", "address", "storeName", "clifor", "productEvent", "seller", "promoter", "justification"] as const;
export type DegustationField = (typeof degustationFields)[number];
export type DegustationInput = Record<DegustationField, string>;
export type DegustationStatus = "PENDING" | "APPROVED" | "REJECTED";

export const degustationFieldLabels: Record<DegustationField, string> = {
  supervisor: "Supervisor", eventDate: "Data", startsAt: "Início do evento", endsAt: "Fim do evento", city: "Cidade", address: "Endereço",
  storeName: "Loja", clifor: "Clifor", productEvent: "Produto / Evento", seller: "Vendedor", promoter: "Promotor", justification: "Justificativa",
};

export const DEGUSTATION_MAX_PDF_BYTES = 5 * 1024 * 1024;
/** Tamanho bruto de cada parte do PDF; em base64 fica ~700 KB, bem abaixo dos 2 MB por linha do D1. */
export const DEGUSTATION_CHUNK_BYTES = 512 * 1024;
/** Teto de PDFs guardados na D1 de uma Empresa: protege o limite do banco enquanto não houver R2. */
export const DEGUSTATION_STORAGE_CAP_BYTES = 150 * 1024 * 1024;
export const DEGUSTATION_PENDING_CAP = 300;
export const DEGUSTATION_JUSTIFICATION_MIN = 50;
export const DEGUSTATION_DECISION_NOTE_MIN = 5;

const MAX_LENGTH: Record<DegustationField, number> = {
  supervisor: 160, eventDate: 10, startsAt: 5, endsAt: 5, city: 160, address: 200, storeName: 160, clifor: 40, productEvent: 160, seller: 160, promoter: 160, justification: 2000,
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validateDegustationInput(input: Record<string, unknown>): { value?: DegustationInput; error?: string } {
  const value = {} as DegustationInput;
  for (const key of degustationFields) {
    const raw = input[key];
    const label = degustationFieldLabels[key];
    if (typeof raw !== "string") return { error: `Preencha o campo ${label}.` };
    const normalized = key === "justification" ? raw.trim().replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n") : raw.trim().replace(/\s+/g, " ");
    if (!normalized) return { error: `Preencha o campo ${label}.` };
    if (normalized.length > MAX_LENGTH[key]) return { error: `${label} passa de ${MAX_LENGTH[key]} caracteres.` };
    value[key] = normalized;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.eventDate) || !isRealCalendarDate(value.eventDate)) return { error: "Informe uma data válida." };
  if (!TIME.test(value.startsAt) || !TIME.test(value.endsAt)) return { error: "Informe horários válidos." };
  if (value.endsAt <= value.startsAt) return { error: "O fim do evento deve ser depois do início." };
  if (value.justification.length < DEGUSTATION_JUSTIFICATION_MIN) return { error: `A justificativa precisa ter pelo menos ${DEGUSTATION_JUSTIFICATION_MIN} caracteres.` };
  return { value };
}

export function validateDecision(input: { status?: unknown; note?: unknown }): { status?: "APPROVED" | "REJECTED"; note?: string; error?: string } {
  if (input.status !== "APPROVED" && input.status !== "REJECTED") return { error: "Decisão inválida." };
  const note = typeof input.note === "string" ? input.note.trim().replace(/\s+/g, " ") : "";
  if (note.length < DEGUSTATION_DECISION_NOTE_MIN) return { error: `Informe um motivo com pelo menos ${DEGUSTATION_DECISION_NOTE_MIN} caracteres.` };
  if (note.length > 1000) return { error: "O motivo passa de 1.000 caracteres." };
  return { status: input.status, note };
}

// Sem 0, 1, I e O para o código não ser confundido ao ser lido ou digitado. 32 símbolos: sem viés ao usar o resto de 32.
const RECEIPT_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const RECEIPT_LENGTH = 20;

/** Código de acompanhamento: 100 bits aleatórios, no formato XXXXX-XXXXX-XXXXX-XXXXX. */
export function generateReceiptCode(random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = (bytes) => crypto.getRandomValues(bytes)): string {
  const symbols = Array.from(random(new Uint8Array(RECEIPT_LENGTH)), (byte) => RECEIPT_ALPHABET[byte % 32]);
  return [0, 5, 10, 15].map((start) => symbols.slice(start, start + 5).join("")).join("-");
}

/** Aceita o código com ou sem hífens, espaços e minúsculas; devolve a forma canônica ou null. */
export function normalizeReceiptCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const compact = value.toUpperCase().replace(/[\s-]+/g, "");
  if (compact.length !== RECEIPT_LENGTH || [...compact].some((symbol) => !RECEIPT_ALPHABET.includes(symbol))) return null;
  return [0, 5, 10, 15].map((start) => compact.slice(start, start + 5)).join("-");
}

export function isPdfBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function splitPdfIntoChunks(bytes: Uint8Array, chunkBytes = DEGUSTATION_CHUNK_BYTES): string[] {
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += chunkBytes) chunks.push(bytesToBase64(bytes.subarray(offset, offset + chunkBytes)));
  return chunks;
}

export function joinPdfChunks(chunks: readonly string[]): Uint8Array<ArrayBuffer> {
  const parts = chunks.map(base64ToBytes);
  const joined = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) { joined.set(part, offset); offset += part.length; }
  return joined;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function safePdfFilename(name: string): string {
  const base = name.replace(/\.pdf$/i, "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 80);
  return `${base || "pedidos-pdv"}.pdf`;
}

export type StorageGate = { ok: true } | { ok: false; error: string };

/** Decide se a Empresa ainda pode receber outro PDF na D1; bloqueia de forma explícita, nunca corta o arquivo. */
export function checkDegustationCapacity(usage: { pendingCount: number; storedBytes: number }, incomingBytes: number): StorageGate {
  if (usage.pendingCount >= DEGUSTATION_PENDING_CAP) return { ok: false, error: "Há muitas solicitações aguardando análise. Avise o escritório e tente novamente depois." };
  if (usage.storedBytes + incomingBytes > DEGUSTATION_STORAGE_CAP_BYTES) return { ok: false, error: "O armazenamento de anexos desta empresa está cheio. Avise o escritório antes de enviar." };
  return { ok: true };
}
