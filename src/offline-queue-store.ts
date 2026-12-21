/**
 * Gravação e leitura da fila única do Promotor (spec fila-offline, tarefa 01).
 *
 * `QueueStorage` é a interface do disco: `IndexedDbQueueStorage` (em `offline-queue-idb.ts`) roda no navegador e
 * `MemoryQueueStorage` nos testes e quando o aparelho não tem IndexedDB. `OfflineQueue` aplica as regras de
 * `offline-queue.ts` em cima dele e confere toda gravação lendo de volta: se a conferência falha, avisa e não finge que guardou.
 */
import {
  QUEUE_FORMAT_VERSION, buildRecord, discardRecord, neverReachedServer, orderQueue, placeRecord, readRecords,
  type ClockOffset, type CorruptEntry, type QueueKind, type QueueRecord, type QueueState,
} from "./offline-queue";

export interface QueueStorage {
  /** `false` quando a fila só vive enquanto a aba estiver aberta. */
  readonly persistent: boolean;
  /** Itens do usuário como estão no disco, sem validar: quem lê decide o que é corrompido. */
  getAll(userId: string): Promise<unknown[]>;
  get(id: string): Promise<unknown | undefined>;
  put(record: QueueRecord): Promise<void>;
  remove(id: string): Promise<void>;
  putBlob(id: string, bytes: ArrayBuffer): Promise<void>;
  getBlob(id: string): Promise<ArrayBuffer | undefined>;
  removeBlob(id: string): Promise<void>;
  /** Contador que só cresce, mesmo depois de reiniciar. Devolve o valor novo (o primeiro é 1). */
  nextCounter(name: string): Promise<number>;
  /** Cópia da última visão da Visita (etapas e fotos já enviadas) para a tela abrir sem rede. Não faz parte da fila. */
  putSnapshot(visitId: string, snapshot: unknown): Promise<void>;
  getSnapshot(visitId: string): Promise<unknown | undefined>;
}

export class QueueWriteError extends Error {
  constructor(message = "Não foi possível guardar neste aparelho. Libere espaço, mantenha esta tela aberta e tente de novo.", options?: { cause?: unknown }) {
    super(message, options);
    this.name = "QueueWriteError";
  }
}

/** O registro saiu da fila (descartado, trocado por outro ou tirado por outra aba) enquanto o envio rodava: não é falha de gravação. */
export class QueueRecordMissingError extends QueueWriteError {
  constructor() {
    super("Este registro não está mais guardado neste aparelho.");
    this.name = "QueueRecordMissingError";
  }
}

export class MemoryQueueStorage implements QueueStorage {
  readonly persistent: boolean;
  private readonly records = new Map<string, unknown>();
  private readonly blobs = new Map<string, ArrayBuffer>();
  private readonly counters = new Map<string, number>();
  private readonly snapshots = new Map<string, unknown>();

  /** `persistent: true` só para testes que precisam de um armazenamento que se comporta como durável. */
  constructor(options: { persistent?: boolean } = {}) { this.persistent = options.persistent ?? false; }

  async getAll(userId: string): Promise<unknown[]> {
    return [...this.records.values()].filter((item) => typeof item === "object" && item !== null && (item as { userId?: unknown }).userId === userId).map((item) => structuredClone(item));
  }
  async get(id: string): Promise<unknown | undefined> { const item = this.records.get(id); return item === undefined ? undefined : structuredClone(item); }
  async put(record: QueueRecord): Promise<void> { this.records.set(record.id, structuredClone(record)); }
  async remove(id: string): Promise<void> { this.records.delete(id); }
  async putBlob(id: string, bytes: ArrayBuffer): Promise<void> { this.blobs.set(id, bytes.slice(0)); }
  async getBlob(id: string): Promise<ArrayBuffer | undefined> { return this.blobs.get(id)?.slice(0); }
  async removeBlob(id: string): Promise<void> { this.blobs.delete(id); }
  async nextCounter(name: string): Promise<number> { const next = (this.counters.get(name) ?? 0) + 1; this.counters.set(name, next); return next; }
  async putSnapshot(visitId: string, snapshot: unknown): Promise<void> { this.snapshots.set(visitId, structuredClone(snapshot)); }
  async getSnapshot(visitId: string): Promise<unknown | undefined> { const item = this.snapshots.get(visitId); return item === undefined ? undefined : structuredClone(item); }

  /** Só para testes: o que está guardado, sem validar. */
  rawRecords(): unknown[] { return [...this.records.values()]; }
  /** Só para testes: simula um item que chegou corrompido ao disco. */
  injectRaw(raw: { id: string } & Record<string, unknown>): void { this.records.set(raw.id, raw); }
}

/** JSON com as chaves em ordem fixa, para comparar o que foi gravado com o que foi lido de volta. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function sameBytes(a: ArrayBuffer, b: ArrayBuffer): boolean {
  if (a.byteLength !== b.byteLength) return false;
  const left = new Uint8Array(a);
  const right = new Uint8Array(b);
  for (let index = 0; index < left.length; index += 1) if (left[index] !== right[index]) return false;
  return true;
}

export type AddInput = {
  /** UUID do fato; se não vier, a fila gera um. Reenviar o mesmo UUID troca o registro em vez de duplicar. */
  id?: string;
  visitId: string;
  kind: QueueKind;
  label: string;
  payload: Record<string, unknown>;
  /** Bytes da foto, guardados à parte e ligados ao registro. */
  blob?: ArrayBuffer;
  state?: QueueState;
  attempts?: number;
  error?: string;
  /** Item vindo das caixas antigas: mantém o instante original e não leva correção de relógio. */
  legacy?: { id: string; at: Date };
};

/** O limite de armazenamento soma `payload.byteSize` das fotos: se quem guardou não o informou (ou informou lixo), vale o tamanho dos bytes de fato guardados. */
function withStoredSize(input: AddInput): Record<string, unknown> {
  const size = input.payload.byteSize;
  const valid = typeof size === "number" && Number.isFinite(size) && size > 0;
  return input.blob && !valid ? { ...input.payload, byteSize: input.blob.byteLength } : input.payload;
}

export type QueueDeps = {
  storage: QueueStorage;
  userId: string;
  now?: () => Date;
  /** Diferença medida contra o relógio do servidor no último contato, ou `null` se ainda não houve. */
  offset?: () => ClockOffset | null;
  newId?: () => string;
  /** Exclusão mútua entre abas do mesmo aparelho. Padrão: `navigator.locks`, quando o navegador tem. */
  crossTabLock?: CrossTabLock;
};

export type CrossTabLock = <T>(work: () => Promise<T>) => Promise<T>;

/** Duas abas abertas do app compartilham o mesmo IndexedDB: sem isto, as duas leem-e-trocam ao mesmo tempo e uma perde. */
function browserLock(name: string): CrossTabLock | undefined {
  const locks = typeof navigator === "undefined" ? undefined : (navigator as { locks?: { request?: unknown } }).locks;
  if (!locks || typeof locks.request !== "function") return undefined;
  const request = locks.request.bind(locks) as (name: string, callback: () => Promise<unknown>) => Promise<unknown>;
  return <T,>(work: () => Promise<T>) => request(name, work) as Promise<T>;
}

export type QueueSnapshot = { records: QueueRecord[]; corrupt: CorruptEntry[] };
/** `firstFailedAt: null` apaga a primeira falha (o item volta a ter a conta limpa). `registered` é só de foto: o servidor já tem o registro. */
export type RecordPatch = { state?: QueueState; attempts?: number; firstFailedAt?: string | null; error?: string | null; registered?: boolean };

/** Uma tarefa por vez por armazenamento: vários registros criados juntos não podem se atropelar na leitura-e-troca. */
const locks = new WeakMap<QueueStorage, Promise<unknown>>();
/** Quem está olhando a fila (tela, chip "N a enviar"), por armazenamento: a fila de texto e a de fotos avisam os mesmos ouvintes. */
const listeners = new WeakMap<QueueStorage, Set<() => void>>();

export class OfflineQueue {
  private readonly storage: QueueStorage;
  private readonly userId: string;
  private readonly now: () => Date;
  private readonly offset: () => ClockOffset | null;
  private readonly newId: () => string;
  private readonly crossTabLock: CrossTabLock | undefined;

  constructor(deps: QueueDeps) {
    this.storage = deps.storage;
    this.userId = deps.userId;
    this.now = deps.now ?? (() => new Date());
    this.offset = deps.offset ?? (() => null);
    this.newId = deps.newId ?? (() => crypto.randomUUID());
    this.crossTabLock = deps.crossTabLock ?? browserLock(`primor-queue:${deps.userId}`);
  }

  get persistent(): boolean { return this.storage.persistent; }

  private exclusive<T>(work: () => Promise<T>): Promise<T> {
    const guarded = (): Promise<T> => (this.crossTabLock ? this.crossTabLock(work) : work());
    const run = (locks.get(this.storage) ?? Promise.resolve()).then(guarded, guarded);
    locks.set(this.storage, run.catch(() => undefined));
    return run;
  }

  /** Roda a mudança e, se ela gravou, avisa quem está olhando a fila. Mudança que falha não avisa: nada mudou. */
  private async changing<T>(work: () => Promise<T>): Promise<T> {
    const result = await this.exclusive(work);
    for (const listener of [...(listeners.get(this.storage) ?? [])]) {
      try { listener(); } catch { /* um ouvinte com defeito não pode atrapalhar a fila */ }
    }
    return result;
  }

  /** Avisa depois de cada mudança gravada na fila (deste ou de outro `OfflineQueue` sobre o mesmo armazenamento). Devolve como cancelar. */
  subscribe(listener: () => void): () => void {
    const set = listeners.get(this.storage) ?? new Set<() => void>();
    set.add(listener);
    listeners.set(this.storage, set);
    return () => { set.delete(listener); };
  }

  async load(): Promise<QueueSnapshot> {
    const { records, corrupt } = readRecords(await this.storage.getAll(this.userId));
    return { records: orderQueue(records), corrupt };
  }

  async blob(id: string): Promise<ArrayBuffer | undefined> { return this.storage.getBlob(id); }

  /**
   * Grava e confere por leitura. Se não conferiu, volta ao que havia: o registro novo é apagado e, numa troca, o
   * registro antigo (`previous`) é gravado de novo.
   */
  private async writeVerified(record: QueueRecord, previous?: QueueRecord): Promise<void> {
    try {
      await this.storage.put(record);
      const written = await this.storage.get(record.id);
      if (written === undefined || canonical(written) !== canonical(record)) throw new QueueWriteError();
    } catch (cause) {
      if (previous) await this.storage.put(previous).catch(() => undefined);
      else await this.storage.remove(record.id).catch(() => undefined);
      throw cause instanceof QueueWriteError ? cause : new QueueWriteError(undefined, { cause });
    }
  }

  private async writeBlobVerified(id: string, bytes: ArrayBuffer): Promise<void> {
    try {
      await this.storage.putBlob(id, bytes);
      const written = await this.storage.getBlob(id);
      if (!written || !sameBytes(written, bytes)) throw new QueueWriteError();
    } catch (cause) {
      await this.storage.removeBlob(id).catch(() => undefined);
      throw cause instanceof QueueWriteError ? cause : new QueueWriteError(undefined, { cause });
    }
  }

  /** Apaga registros e bytes. Com `bestEffort`, falha de limpeza não desfaz uma gravação que já deu certo. */
  private async forget(ids: readonly string[], bestEffort = false): Promise<void> {
    for (const id of ids) {
      try {
        await this.storage.remove(id);
        await this.storage.removeBlob(id);
      } catch (cause) {
        if (!bestEffort) throw cause;
      }
    }
  }

  private async allRecords(): Promise<QueueRecord[]> {
    return readRecords(await this.storage.getAll(this.userId)).records;
  }

  /** Guarda um fato novo ao final da fila. Falha (com `QueueWriteError`) se o aparelho não confirmar a gravação. */
  add(input: AddInput): Promise<QueueRecord> {
    return this.changing(async () => {
      const existing = await this.allRecords();
      const [sequence, order] = [await this.storage.nextCounter(`seq:${input.visitId}`), await this.storage.nextCounter(`order:${this.userId}`)];
      const record = buildRecord({
        id: input.id ?? this.newId(), userId: this.userId, visitId: input.visitId, kind: input.kind, label: input.label, payload: withStoredSize(input),
        sequence, order, now: input.legacy?.at ?? this.now(), offset: input.legacy ? null : this.offset(),
        ...(input.state ? { state: input.state } : {}), ...(input.attempts ? { attempts: input.attempts } : {}),
        ...(input.error ? { error: input.error } : {}), ...(input.legacy ? { legacyId: input.legacy.id } : {}),
      });
      // Trocar um registro de mesmo UUID que falha na conferência não pode apagar o que já estava guardado.
      const previous = existing.find((candidate) => candidate.id === record.id);
      // Os bytes de um UUID não mudam: quem já tem bytes guardados não os regrava.
      const writesBlob = Boolean(input.blob) && !(previous && (await this.storage.getBlob(record.id)) !== undefined);
      if (input.blob && writesBlob) await this.writeBlobVerified(record.id, input.blob);
      try {
        await this.writeVerified(record, previous);
      } catch (cause) {
        if (writesBlob) await this.storage.removeBlob(record.id).catch(() => undefined);
        throw cause;
      }
      // O registro novo já está guardado e conferido: se a limpeza do que ele substituiu falhar, a gravação vale.
      await this.forget(placeRecord(existing, record).dropped, true);
      return record;
    });
  }

  /** Muda estado, tentativas ou último erro. Os bytes de uma foto não são regravados. */
  update(id: string, patch: RecordPatch): Promise<QueueRecord> {
    return this.changing(async () => {
      const { records } = readRecords([await this.storage.get(id)]);
      const current = records[0];
      if (!current) throw new QueueRecordMissingError();
      const { error: _previous, firstFailedAt: previousFirstFailedAt, registered: previousRegistered, ...rest } = current;
      const firstFailedAt = patch.firstFailedAt === undefined ? previousFirstFailedAt : patch.firstFailedAt ?? undefined;
      const registered = patch.registered === undefined ? previousRegistered : patch.registered;
      const next: QueueRecord = {
        ...rest,
        ...(registered ? { registered: true } : {}),
        ...(patch.state ? { state: patch.state } : {}),
        ...(patch.attempts !== undefined ? { attempts: patch.attempts } : {}),
        ...(firstFailedAt ? { firstFailedAt } : {}),
        ...(patch.error === undefined ? (current.error ? { error: current.error } : {}) : patch.error ? { error: patch.error } : {}),
      };
      await this.writeVerified(next, current);
      return next;
    });
  }

  /**
   * Conversão da fila para o formato atual, antes de usá-la (fila-offline/04). O formato 1 e o 2 têm o mesmo conteúdo; o 2 só passa a ser
   * assinado no envio. Sem converter, o servidor recusaria como `format_too_old` o que ficou guardado quando a janela do formato anterior
   * fecha. Muda só `formatVersion`: ordem, estado, tentativas e bytes seguem como estão. Um registro que não grava fica como estava e
   * a conversão tenta de novo na próxima abertura.
   */
  upgradeFormats(): Promise<{ upgraded: number; failed: number }> {
    return this.changing(async () => {
      let upgraded = 0;
      let failed = 0;
      for (const record of await this.allRecords()) {
        if (record.formatVersion >= QUEUE_FORMAT_VERSION) continue;
        try { await this.writeVerified({ ...record, formatVersion: QUEUE_FORMAT_VERSION }, record); upgraded += 1; } catch { failed += 1; }
      }
      return { upgraded, failed };
    });
  }

  /** Tira da fila um registro que o servidor confirmou (ou que já não vale), com os bytes da foto. */
  remove(id: string): Promise<void> {
    return this.changing(() => this.forget([id]));
  }

  /**
   * "Apagar e refazer": o que ainda não chegou ao servidor sai antes do envio; o que já foi enviado (ou está em envio)
   * fica e a fila ganha um registro de remoção.
   */
  discard(id: string): Promise<void> {
    return this.changing(async () => {
      const existing = await this.allRecords();
      const target = existing.find((record) => record.id === id);
      if (!target) return;
      let removal: QueueRecord | undefined;
      if (!neverReachedServer(target)) {
        const [sequence, order] = [await this.storage.nextCounter(`seq:${target.visitId}`), await this.storage.nextCounter(`order:${this.userId}`)];
        removal = buildRecord({
          id: this.newId(), userId: this.userId, visitId: target.visitId, kind: "remove", label: `Remover · ${target.label}`,
          payload: { targetId: target.id, targetKind: target.kind }, sequence, order, now: this.now(), offset: this.offset(),
        });
      }
      const placement = discardRecord(existing, id, () => removal as QueueRecord);
      if (removal) await this.writeVerified(removal);
      await this.forget(placement.dropped);
    });
  }
}
