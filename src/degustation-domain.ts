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
/** Envios aceitos por Empresa em 1 hora: segura abuso mesmo com o Turnstile resolvido. */
export const DEGUSTATION_HOURLY_CAP = 60;
export const DEGUSTATION_EVENT_MAX_DAYS_AHEAD = 730;
export const DEGUSTATION_JUSTIFICATION_MIN = 50;
export const DEGUSTATION_DECISION_NOTE_MIN = 5;

const MAX_LENGTH: Record<DegustationField, number> = {
  supervisor: 160, eventDate: 10, startsAt: 5, endsAt: 5, city: 160, address: 200, storeName: 160, clifor: 40, productEvent: 160, seller: 160, promoter: 160, justification: 2000,
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const codePoints = (text: string) => [...text].length;
/** Remove caracteres de controle e de formatação (inclui bidi e largura zero), que permitem enganar quem lê a tela do Admin. */
const stripInvisible = (text: string) => text.replace(/[\p{Cc}\p{Cf}]/gu, (character) => character === "\n" ? character : "");

function sanitizeText(raw: string, multiline: boolean): string {
  const unified = raw.replace(/\r\n?/g, "\n");
  if (!multiline) return stripInvisible(unified.replace(/\s+/g, " ")).trim();
  return stripInvisible(unified).replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

export function validateDegustationInput(input: Record<string, unknown>, now: Date = new Date()): { value?: DegustationInput; error?: string } {
  const value = {} as DegustationInput;
  for (const key of degustationFields) {
    const raw = input[key];
    const label = degustationFieldLabels[key];
    if (typeof raw !== "string") return { error: `Preencha o campo ${label}.` };
    const normalized = sanitizeText(raw, key === "justification");
    if (!normalized) return { error: `Preencha o campo ${label}.` };
    if (codePoints(normalized) > MAX_LENGTH[key]) return { error: `${label} passa de ${MAX_LENGTH[key]} caracteres.` };
    value[key] = normalized;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.eventDate) || !isRealCalendarDate(value.eventDate)) return { error: "Informe uma data válida." };
  // Janela larga de propósito: o dia local da Região do PDV ainda não é conhecido aqui (ticket 14, item 3).
  if (value.eventDate < isoDay(new Date(now.getTime() - 86_400_000))) return { error: "A data do evento não pode estar no passado." };
  if (value.eventDate > isoDay(new Date(now.getTime() + DEGUSTATION_EVENT_MAX_DAYS_AHEAD * 86_400_000))) return { error: "A data do evento está longe demais." };
  if (!TIME.test(value.startsAt) || !TIME.test(value.endsAt)) return { error: "Informe horários válidos." };
  if (value.endsAt <= value.startsAt) return { error: "O fim do evento deve ser depois do início." };
  if (codePoints(value.justification) < DEGUSTATION_JUSTIFICATION_MIN) return { error: `A justificativa precisa ter pelo menos ${DEGUSTATION_JUSTIFICATION_MIN} caracteres.` };
  return { value };
}

export const degustationTextLength = codePoints;

export function validateDecision(input: { status?: unknown; note?: unknown }): { status?: "APPROVED" | "REJECTED"; note?: string; error?: string } {
  if (input.status !== "APPROVED" && input.status !== "REJECTED") return { error: "Decisão inválida." };
  const note = typeof input.note === "string" ? sanitizeText(input.note, false) : "";
  if (note.length < DEGUSTATION_DECISION_NOTE_MIN) return { error: `Informe um motivo com pelo menos ${DEGUSTATION_DECISION_NOTE_MIN} caracteres.` };
  if (note.length > 1000) return { error: "O motivo passa de 1.000 caracteres." };
  return { status: input.status, note };
}

// Sem 0, 1, I e O para o código não ser confundido ao ser lido ou digitado. 32 símbolos: sem viés ao usar o resto de 32.
const RECEIPT_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const RECEIPT_LENGTH = 20;

function formatReceipt(symbols: string[]) { return [0, 5, 10, 15].map((start) => symbols.slice(start, start + 5).join("")).join("-"); }

/** Código de acompanhamento: 100 bits aleatórios, no formato XXXXX-XXXXX-XXXXX-XXXXX. */
export function generateReceiptCode(random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = (bytes) => crypto.getRandomValues(bytes)): string {
  return formatReceipt(Array.from(random(new Uint8Array(RECEIPT_LENGTH)), (byte) => RECEIPT_ALPHABET[byte % 32]));
}

/**
 * Código derivado do identificador do formulário: um reenvio do mesmo formulário (resposta perdida na rede móvel)
 * devolve o mesmo código, sem criar outro pedido. Sem o segredo não dá para prever o código de um pedido alheio.
 */
export async function deriveReceiptCode(secret: string, companyId: string, submissionId: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`degustation-receipt:${companyId}:${submissionId}`)));
  return formatReceipt(Array.from(mac.subarray(0, RECEIPT_LENGTH), (byte) => RECEIPT_ALPHABET[byte % 32]));
}

export const isUuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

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

/**
 * Triagem simples de PDF com conteúdo ativo (script, abrir programa, arquivo embutido). Não substitui antivírus:
 * objetos comprimidos escapam. Reduz o risco enquanto o anexo é aberto por pessoas fora do sistema.
 */
export function hasActivePdfContent(bytes: Uint8Array): boolean {
  const text = new TextDecoder("latin1").decode(bytes);
  return text.includes("/JavaScript") || text.includes("/Launch") || text.includes("/EmbeddedFile");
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

export type StorageGate = { ok: true } | { ok: false; error: string; status: 429 | 507 };

/** Decide se a Empresa ainda pode receber outro PDF na D1; bloqueia de forma explícita, nunca corta o arquivo. */
export function checkDegustationCapacity(usage: { pendingCount: number; storedBytes: number; recentCount?: number }, incomingBytes: number): StorageGate {
  if ((usage.recentCount ?? 0) >= DEGUSTATION_HOURLY_CAP) return { ok: false, status: 429, error: "Muitas solicitações em pouco tempo. Aguarde alguns minutos e envie de novo." };
  if (usage.pendingCount >= DEGUSTATION_PENDING_CAP) return { ok: false, status: 429, error: "Há muitas solicitações aguardando análise. Avise o escritório e tente novamente depois." };
  if (usage.storedBytes + incomingBytes > DEGUSTATION_STORAGE_CAP_BYTES) return { ok: false, status: 507, error: "O armazenamento de anexos desta empresa está cheio. Avise o escritório antes de enviar." };
  return { ok: true };
}
