import { createHash } from "node:crypto";

/** R2 em memória, com o mesmo contrato que o Worker usa: put (confere sha256), get, head, delete. Aceita falhas injetadas. */
export type FakeR2 = R2Bucket & {
  objects: Map<string, { bytes: Uint8Array; contentType: string | null }>;
  puts: string[];
  deletes: string[];
  failNext: { put?: Error; get?: Error; delete?: Error };
};

export function createFakeR2(): FakeR2 {
  const objects = new Map<string, { bytes: Uint8Array; contentType: string | null }>();
  const fake = {
    objects, puts: [] as string[], deletes: [] as string[], failNext: {} as FakeR2["failNext"],
    async put(key: string, value: ArrayBuffer | ArrayBufferView | string | null, options?: { sha256?: string; httpMetadata?: { contentType?: string } }) {
      if (fake.failNext.put) { const error = fake.failNext.put; fake.failNext.put = undefined; throw error; }
      const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value instanceof ArrayBuffer ? new Uint8Array(value) : value ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : new Uint8Array();
      if (options?.sha256 && createHash("sha256").update(bytes).digest("hex") !== options.sha256.toLowerCase()) throw new Error("put: The SHA-256 checksum you specified did not match what we received. (10037)");
      objects.set(key, { bytes: new Uint8Array(bytes), contentType: options?.httpMetadata?.contentType ?? null });
      fake.puts.push(key);
      return { key, size: bytes.length } as unknown as R2Object;
    },
    async get(key: string) {
      if (fake.failNext.get) { const error = fake.failNext.get; fake.failNext.get = undefined; throw error; }
      const found = objects.get(key);
      if (!found) return null;
      return { key, size: found.bytes.length, arrayBuffer: async () => found.bytes.slice().buffer } as unknown as R2ObjectBody;
    },
    async head(key: string) {
      const found = objects.get(key);
      return found ? ({ key, size: found.bytes.length } as unknown as R2Object) : null;
    },
    async delete(key: string | string[]) {
      if (fake.failNext.delete) { const error = fake.failNext.delete; fake.failNext.delete = undefined; throw error; }
      for (const item of Array.isArray(key) ? key : [key]) { objects.delete(item); fake.deletes.push(item); }
    },
  };
  return fake as unknown as FakeR2;
}
