/**
 * Converte as duas caixas antigas do Promotor para a fila única (spec fila-offline, tarefa 01):
 * a de texto (`localStorage`, formulários, respostas do Checklist e encerramentos) e a de fotos (IndexedDB).
 *
 * Nada se perde: o original de cada item só é apagado depois de a leitura da fila nova conferir. Item que não coube na fila
 * nova, ou que veio corrompido, continua na caixa antiga e é reportado. Pode rodar de novo sem duplicar (cada item convertido
 * guarda o identificador de origem), então uma queda no meio da conversão só repete o que faltou.
 *
 * As fotos antigas não guardam o usuário: passam a ser do usuário que abriu o app depois da atualização. O Aparelho tem um
 * só Promotor vinculado, então é o dono delas.
 */
import { supersededBy, type CorruptEntry, type QueueRecord } from "./offline-queue";
import type { AddInput, OfflineQueue, QueueStorage } from "./offline-queue-store";
import type { OutboxEntry } from "./photo-outbox";
import { outboxKey, sanitizePending, type PendingItem, type StorageLike } from "./promoter-drafts";
import type { VisitPhotosSnapshot } from "./visit-photos-model";

/** A caixa antiga de fotos (IndexedDB `primor-photo-outbox`), vista só pelo que a conversão precisa. */
export interface LegacyPhotoSource {
  /** Metadados de cada foto, sem os bytes (a caixa antiga pode ter dezenas de MB). O que não for objeto vem como está. */
  listPhotoMeta(): Promise<unknown[]>;
  /** Bytes de uma foto; a conversão lê uma por vez. */
  readPhotoBytes(clientId: string): Promise<ArrayBuffer | undefined>;
  removePhoto(clientId: string): Promise<void>;
  listSnapshots(): Promise<VisitPhotosSnapshot[]>;
  removeSnapshot(visitId: string): Promise<void>;
  /** Chamado ao fim da conversão: fecha a caixa antiga e a apaga se ficou vazia. */
  finish?(): Promise<void>;
}

export type MigrationResult = {
  migrated: number;
  /** Itens que continuam na caixa antiga porque a fila nova não os guardou. */
  failed: { id: string; reason: string }[];
  /** Itens ilegíveis; também continuam na caixa antiga. */
  corrupt: CorruptEntry[];
};

export type MigrationArgs = {
  userId: string;
  queue: OfflineQueue;
  storage: QueueStorage;
  legacyText: StorageLike;
  /** `null` quando o aparelho não tem a caixa antiga de fotos. */
  legacyPhotos: LegacyPhotoSource | null;
  /** Instante usado em item antigo sem data válida. */
  now?: () => Date;
};

type LegacyPhotoMeta = Omit<OutboxEntry, "bytes">;

type Candidate = {
  at: number;
  legacyId: string;
  input: AddInput;
  isPhoto: boolean;
  /** Item de texto de origem, para devolver à caixa antiga se não passar. */
  rawText?: unknown;
  /** Só fotos: lê os bytes da caixa antiga, no momento de gravar. */
  readBlob?: () => Promise<ArrayBuffer | undefined>;
  discardOriginal: () => Promise<void>;
};

const failureReason = (cause: unknown) => (cause instanceof Error && cause.message ? cause.message : "não foi possível gravar");

/** Instante de criação do item antigo; sem data que o navegador entenda, vale o momento da conversão. */
const instantOf = (createdAt: string, fallback: number): number => {
  const parsed = Date.parse(createdAt);
  return Number.isNaN(parsed) ? fallback : parsed;
};

/**
 * UUID (versão 5) derivado do usuário e do identificador antigo: o mesmo item antigo vira sempre o mesmo UUID, em qualquer
 * conversão. Se o item já tiver ido ao servidor e a origem sobrar, reenviá-lo não duplica. `undefined` sem `crypto.subtle`.
 */
async function legacyUuid(userId: string, legacyId: string): Promise<string | undefined> {
  const subtle = typeof crypto === "undefined" ? undefined : crypto.subtle;
  if (!subtle) return undefined;
  const digest = new Uint8Array(await subtle.digest("SHA-256", new TextEncoder().encode(`primor-legacy:${userId}:${legacyId}`)));
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = [...digest.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

async function textInput(item: PendingItem, userId: string, at: number): Promise<AddInput> {
  const answerId = item.kind === "checklist-answer" && typeof item.payload.clientId === "string" && item.payload.clientId ? item.payload.clientId : undefined;
  // O identificador do envio (clientId) já é o UUID do fato quando o item o tem; o servidor o usa para não duplicar.
  // Sem ele (encerramentos, respostas antigas), o UUID sai do identificador antigo.
  const id = item.kind === "form-record" ? item.id : answerId ?? (await legacyUuid(userId, item.id));
  return {
    ...(id ? { id } : {}),
    visitId: item.visitId, kind: item.kind, label: item.label, payload: item.payload,
    state: item.rejected ? "rejected" : "saved", attempts: item.attempts, ...(item.error ? { error: item.error } : {}),
    legacy: { id: item.id, at: new Date(at) },
  };
}

function photoInput(meta: LegacyPhotoMeta, at: number): AddInput {
  return {
    id: meta.clientId, visitId: meta.visitId, kind: "photo", label: meta.kind === "facade" ? "Foto · Fachada" : "Foto · Checklist",
    payload: { photoKind: meta.kind, checklistItemId: meta.checklistItemId, sha256: meta.sha256, byteSize: meta.byteSize, capturedAtClient: meta.capturedAtClient },
    state: meta.permanent ? "rejected" : "saved", attempts: meta.attempts, ...(meta.lastError ? { error: meta.lastError } : {}),
    legacy: { id: `photo:${meta.clientId}`, at: new Date(at) },
  };
}

const asText = (value: unknown): string => (typeof value === "string" ? value : "");
const asCount = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

/** `null` quando faltam os campos sem os quais a foto não se reconhece (identificador, Visita, tipo). */
function sanitizePhotoMeta(raw: unknown): LegacyPhotoMeta | null {
  if (typeof raw !== "object" || raw === null) return null;
  const entry = raw as Record<string, unknown>;
  if (typeof entry.clientId !== "string" || !entry.clientId || typeof entry.visitId !== "string" || !entry.visitId) return null;
  if (entry.kind !== "facade" && entry.kind !== "checklist") return null;
  return {
    clientId: entry.clientId, visitId: entry.visitId, kind: entry.kind,
    checklistItemId: typeof entry.checklistItemId === "string" && entry.checklistItemId ? entry.checklistItemId : null,
    sha256: asText(entry.sha256), byteSize: asCount(entry.byteSize), capturedAtClient: asText(entry.capturedAtClient), createdAt: asText(entry.createdAt),
    attempts: asCount(entry.attempts), lastError: typeof entry.lastError === "string" && entry.lastError ? entry.lastError : null, permanent: entry.permanent === true,
  };
}

const idOf = (raw: unknown): string | null => (typeof raw === "object" && raw !== null && typeof (raw as { clientId?: unknown }).clientId === "string" ? (raw as { clientId: string }).clientId : null);

/** Lê a caixa de texto antiga: os itens válidos viram candidatos; o resto é reportado e guardado para devolver. */
function readLegacyText(storage: StorageLike, userId: string): { items: { item: PendingItem; raw: unknown }[]; unreadable: unknown[]; corrupt: CorruptEntry[] } {
  const items: { item: PendingItem; raw: unknown }[] = [];
  const unreadable: unknown[] = [];
  const corrupt: CorruptEntry[] = [];
  let document: unknown;
  try {
    const raw = storage.getItem(outboxKey(userId));
    if (!raw) return { items, unreadable, corrupt };
    document = JSON.parse(raw);
  } catch {
    // A caixa inteira está ilegível: não mexe nela.
    return { items, unreadable, corrupt: [{ id: null, reason: "a caixa de texto antiga está ilegível" }] };
  }
  const raws = typeof document === "object" && document !== null && Array.isArray((document as { items?: unknown }).items) ? (document as { items: unknown[] }).items : [];
  for (const raw of raws) {
    const item = sanitizePending(raw);
    if (item) { items.push({ item, raw }); continue; }
    unreadable.push(raw);
    corrupt.push({ id: typeof raw === "object" && raw !== null && typeof (raw as { id?: unknown }).id === "string" ? (raw as { id: string }).id : null, reason: "item da caixa de texto antiga inválido" });
  }
  return { items, unreadable, corrupt };
}

function rewriteLegacyText(storage: StorageLike, userId: string, leftover: readonly unknown[]): void {
  try {
    if (leftover.length === 0) storage.removeItem(outboxKey(userId));
    else storage.setItem(outboxKey(userId), JSON.stringify({ version: 1, items: leftover }));
  } catch { /* não conseguiu mexer na caixa antiga: o que sobrou lá é reconhecido pelo identificador de origem na próxima vez */ }
}

async function migrateSnapshots(storage: QueueStorage, source: LegacyPhotoSource, keepOriginals: boolean): Promise<void> {
  try {
    for (const snapshot of await source.listSnapshots()) {
      const visitId = snapshot?.visit?.id;
      if (!visitId) continue;
      await storage.putSnapshot(visitId, snapshot);
      if (!keepOriginals && (await storage.getSnapshot(visitId)) !== undefined) await source.removeSnapshot(visitId);
    }
  } catch { /* é só cópia para abrir sem rede; a tela refaz com sinal */ }
}

/** Item antigo que um mais novo já guardado na fila tomaria o lugar: aplicá-lo agora desfaria o que a pessoa fez depois. */
function isStale(candidate: Candidate, current: readonly QueueRecord[]): boolean {
  const old = { id: candidate.input.id ?? candidate.legacyId, kind: candidate.input.kind, visitId: candidate.input.visitId, state: "saved" as const, payload: candidate.input.payload };
  return current.some((record) => record.id !== old.id && Date.parse(record.rawAt) > candidate.at && supersededBy(old, record));
}

async function readPhotoCandidates(source: LegacyPhotoSource, fallback: number, corrupt: CorruptEntry[]): Promise<Candidate[]> {
  const candidates: Candidate[] = [];
  for (const raw of await source.listPhotoMeta()) {
    const meta = sanitizePhotoMeta(raw);
    if (!meta) { corrupt.push({ id: idOf(raw), reason: "foto da caixa antiga inválida" }); continue; }
    const at = instantOf(meta.createdAt, fallback);
    candidates.push({
      at, legacyId: `photo:${meta.clientId}`, input: photoInput(meta, at), isPhoto: true,
      readBlob: () => source.readPhotoBytes(meta.clientId), discardOriginal: () => source.removePhoto(meta.clientId),
    });
  }
  return candidates;
}

const isBytes = (value: unknown): value is ArrayBuffer => value instanceof ArrayBuffer && value.byteLength > 0;

async function runMigration({ userId, queue, storage, legacyText, legacyPhotos, now = () => new Date() }: MigrationArgs): Promise<MigrationResult> {
  // Sem armazenamento durável a fila só vive na aba: apagar a origem seria perder tudo ao fechar. Os itens entram na fila
  // para aparecer na tela e as caixas antigas ficam como estão; o UUID de cada um é o mesmo, então reenviar não duplica.
  const keepOriginals = !storage.persistent;
  const migratedAt = now().getTime();
  const text = readLegacyText(legacyText, userId);
  const failed: MigrationResult["failed"] = [];
  const corrupt = [...text.corrupt];
  const candidates: Candidate[] = [];
  for (const { item, raw } of text.items) {
    const at = instantOf(item.createdAt, migratedAt);
    candidates.push({ at, legacyId: item.id, input: await textInput(item, userId, at), isPhoto: false, rawText: raw, discardOriginal: async () => undefined });
  }

  if (legacyPhotos) {
    try {
      candidates.push(...(await readPhotoCandidates(legacyPhotos, migratedAt, corrupt)));
    } catch (cause) {
      failed.push({ id: "fotos", reason: `não foi possível ler a caixa de fotos antiga: ${failureReason(cause)}` });
    }
  }

  const before = await queue.load();
  const matches = (candidate: Candidate, record: QueueRecord) => record.legacyId === candidate.legacyId || (candidate.input.id !== undefined && record.id === candidate.input.id);
  const stored: { candidate: Candidate; byteLength?: number }[] = [];
  const stale: Candidate[] = [];
  const leftover: unknown[] = [...text.unreadable];
  const keepLegacy = (candidate: Candidate, reason: string) => {
    failed.push({ id: candidate.input.id ?? candidate.legacyId, reason });
    if (candidate.rawText !== undefined) leftover.push(candidate.rawText);
  };

  // A ordem de criação é preservada: texto e foto entram juntos, do mais antigo ao mais novo.
  for (const candidate of [...candidates].sort((a, b) => a.at - b.at)) {
    const existing = before.records.find((record) => matches(candidate, record));
    // Foto já na fila só conta se os bytes também estão: o registro sem eles não serve para enviar.
    if (existing && (!candidate.isPhoto || (await queue.blob(existing.id)) !== undefined)) { stored.push({ candidate }); continue; }
    if (!existing && isStale(candidate, before.records)) { stale.push(candidate); continue; }
    try {
      let blob: ArrayBuffer | undefined;
      if (candidate.readBlob) {
        blob = await candidate.readBlob();
        // Foto sem bytes na caixa antiga não tem como ser enviada nem recuperada: fica lá e é reportada.
        if (!isBytes(blob)) { corrupt.push({ id: candidate.input.id ?? candidate.legacyId, reason: "foto da caixa antiga sem os bytes" }); continue; }
      }
      await queue.add({ ...candidate.input, ...(blob ? { blob } : {}) });
      stored.push({ candidate, ...(blob ? { byteLength: blob.byteLength } : {}) });
    } catch (cause) {
      keepLegacy(candidate, failureReason(cause));
    }
  }

  // Só apaga o original do que a leitura da fila nova confere.
  const after = await queue.load();
  let migrated = 0;
  for (const { candidate, byteLength } of stored) {
    const record = after.records.find((item) => matches(candidate, item));
    const blob = record && candidate.isPhoto ? await queue.blob(record.id) : undefined;
    const photoOk = !candidate.isPhoto || (blob !== undefined && (byteLength === undefined || blob.byteLength === byteLength));
    if (!record || !photoOk) { keepLegacy(candidate, "a leitura da fila nova não conferiu"); continue; }
    if (!keepOriginals) {
      try {
        await candidate.discardOriginal();
      } catch { /* o item já está na fila nova; a origem que sobrar é reconhecida e apagada na próxima abertura */ }
    } else if (candidate.rawText !== undefined) leftover.push(candidate.rawText);
    if (!before.records.some((existing) => existing.id === record.id)) migrated += 1;
  }
  // Os antigos que um item mais novo já substituiu não valem mais: saem da caixa sem entrar na fila.
  if (!keepOriginals) for (const candidate of stale) await candidate.discardOriginal().catch(() => undefined);
  else for (const candidate of stale) if (candidate.rawText !== undefined) leftover.push(candidate.rawText);

  if (!keepOriginals && (text.items.length > 0 || text.unreadable.length > 0)) rewriteLegacyText(legacyText, userId, leftover);
  if (legacyPhotos) {
    await migrateSnapshots(storage, legacyPhotos, keepOriginals);
    if (!keepOriginals) {
      try { await legacyPhotos.finish?.(); } catch { /* a caixa antiga vazia é apagada na próxima abertura */ }
    }
  }
  return { migrated, failed, corrupt };
}

/**
 * Espera o trabalho por até `ms`; passado o prazo devolve `onTimeout` e deixa o trabalho seguir sozinho. Um IndexedDB que
 * não responde (aba velha segurando o banco, aparelho lento) não pode deixar a tela esperando para sempre.
 */
export function settleWithin<T>(work: Promise<T>, ms: number, onTimeout: T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => resolve(onTimeout), ms);
    work.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (cause: unknown) => { clearTimeout(timer); reject(cause); },
    );
  });
}

const running = new Map<string, Promise<MigrationResult>>();

/** Converte as caixas antigas para a fila nova. Chamadas ao mesmo tempo para o mesmo usuário compartilham uma só conversão. */
export function migrateLegacyQueues(args: MigrationArgs): Promise<MigrationResult> {
  const current = running.get(args.userId);
  if (current) return current;
  const started = runMigration(args).finally(() => running.delete(args.userId));
  running.set(args.userId, started);
  return started;
}
