/**
 * Leitor e escritor mínimos de ZIP para o .xlsx da carga por planilha, sem dependência.
 *
 * Leitura (defesa contra zip bomb, feita no navegador do Admin): tamanho do arquivo, número de entradas, tamanho declarado
 * por entrada e no total, e a descompressão em fluxo é cortada quando passa do declarado ou do teto. ZIP64, criptografia
 * e métodos além de "armazenado" e "deflate" são recusados. Só as entradas pedidas são descomprimidas.
 */
import { ImportFileError } from "./import-csv";

export const ZIP_LIMITS = { maxFileBytes: 5 * 1024 * 1024, maxEntries: 200, maxEntryBytes: 30 * 1024 * 1024, maxTotalBytes: 60 * 1024 * 1024 } as const;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export type ZipEntry = { name: string; method: number; compressedSize: number; size: number; crc: number; offset: number };

const corrupt = () => new ImportFileError("O arquivo .xlsx está corrompido ou não é uma planilha válida");

export function listZipEntries(bytes: Uint8Array): Map<string, ZipEntry> {
  if (bytes.length > ZIP_LIMITS.maxFileBytes) throw new ImportFileError("O arquivo passa de 5 MB");
  if (bytes.length < 22) throw corrupt();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let position = bytes.length - 22; position >= Math.max(0, bytes.length - 22 - 65535); position -= 1) {
    if (view.getUint32(position, true) === 0x06054b50) { eocd = position; break; }
  }
  if (eocd < 0) throw corrupt();
  const total = view.getUint16(eocd + 10, true);
  const directorySize = view.getUint32(eocd + 12, true);
  const directoryOffset = view.getUint32(eocd + 16, true);
  if (total === 0xffff || directoryOffset === 0xffffffff) throw new ImportFileError("Arquivo .xlsx grande demais (ZIP64 não é aceito)");
  if (total > ZIP_LIMITS.maxEntries) throw new ImportFileError("O .xlsx tem arquivos internos demais");
  if (directoryOffset + directorySize > bytes.length) throw corrupt();
  const entries = new Map<string, ZipEntry>();
  let position = directoryOffset;
  let declaredTotal = 0;
  for (let index = 0; index < total; index += 1) {
    if (position + 46 > bytes.length || view.getUint32(position, true) !== 0x02014b50) throw corrupt();
    const flags = view.getUint16(position + 8, true);
    const method = view.getUint16(position + 10, true);
    const crc = view.getUint32(position + 16, true);
    const compressedSize = view.getUint32(position + 20, true);
    const size = view.getUint32(position + 24, true);
    const nameLength = view.getUint16(position + 28, true);
    const extraLength = view.getUint16(position + 30, true);
    const commentLength = view.getUint16(position + 32, true);
    const offset = view.getUint32(position + 42, true);
    if (flags & 1) throw new ImportFileError("O .xlsx está protegido por senha; salve uma cópia sem senha");
    if (method !== 0 && method !== 8) throw corrupt();
    if (size > ZIP_LIMITS.maxEntryBytes) throw new ImportFileError("O .xlsx tem um arquivo interno grande demais");
    declaredTotal += size;
    if (declaredTotal > ZIP_LIMITS.maxTotalBytes) throw new ImportFileError("O .xlsx descomprimido seria grande demais");
    const name = new TextDecoder().decode(bytes.subarray(position + 46, position + 46 + nameLength));
    entries.set(name, { name, method, compressedSize, size, crc, offset });
    position += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function inflateBounded(data: Uint8Array, limit: number): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.length;
    if (received > limit) { await reader.cancel(); throw new ImportFileError("O .xlsx expande mais do que o declarado (arquivo recusado)"); }
    chunks.push(value);
  }
  const out = new Uint8Array(received);
  let cursor = 0;
  for (const chunk of chunks) { out.set(chunk, cursor); cursor += chunk.length; }
  return out;
}

export async function readZipEntry(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (entry.offset + 30 > bytes.length || view.getUint32(entry.offset, true) !== 0x04034b50) throw corrupt();
  const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
  if (start + entry.compressedSize > bytes.length) throw corrupt();
  const raw = bytes.subarray(start, start + entry.compressedSize);
  let data: Uint8Array;
  try {
    data = entry.method === 0 ? raw.slice() : await inflateBounded(raw, entry.size);
  } catch (error) {
    if (error instanceof ImportFileError) throw error;
    throw corrupt();
  }
  if (data.length !== entry.size || crc32(data) !== entry.crc) throw corrupt();
  return data;
}

function writeHeader(parts: number[]): Uint8Array {
  return new Uint8Array(parts);
}

const u16 = (value: number) => [value & 0xff, (value >>> 8) & 0xff];
const u32 = (value: number) => [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];

/** ZIP sem compressão ("armazenado"): suficiente para um modelo pequeno e sem risco de bomba. */
export function buildStoredZip(files: ReadonlyArray<{ name: string; data: Uint8Array }>): Uint8Array {
  const chunks: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = new TextEncoder().encode(file.name);
    const crc = crc32(file.data);
    const local = writeHeader([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(file.data.length), ...u32(file.data.length), ...u16(name.length), ...u16(0)]);
    chunks.push(local, name, file.data);
    directory.push(writeHeader([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(file.data.length), ...u32(file.data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), name);
    offset += local.length + name.length + file.data.length;
  }
  const directorySize = directory.reduce((sum, part) => sum + part.length, 0);
  const end = writeHeader([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(directorySize), ...u32(offset), ...u16(0)]);
  const all = [...chunks, ...directory, end];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let cursor = 0;
  for (const part of all) { out.set(part, cursor); cursor += part.length; }
  return out;
}
