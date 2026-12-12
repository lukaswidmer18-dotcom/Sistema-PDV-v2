/**
 * Captura no aparelho: valida que a foto veio da câmera agora, reduz para no máximo 1600 px e comprime em JPEG
 * (alvo de 250 a 500 KB) e calcula o SHA-256 que o servidor confere (ticket 08).
 * A parte que depende do navegador (decodificar e desenhar no canvas) fica isolada; o resto é função pura e testável.
 */
import { PHOTO_JPEG_QUALITY, PHOTO_MAX_BYTES, PHOTO_MAX_EDGE, PHOTO_TARGET_BYTES, fitWithin, sha256OfBytes } from "./photo-domain";

export type PreparedPhoto = { bytes: ArrayBuffer; sha256: string; byteSize: number; width: number; height: number; capturedAtClient: string };

export type PhotoCaptureErrorCode = "not_image" | "from_gallery" | "decode_failed" | "encode_failed" | "too_large";

export class PhotoCaptureError extends Error {
  readonly code: PhotoCaptureErrorCode;
  constructor(code: PhotoCaptureErrorCode, message: string) {
    super(message);
    this.name = "PhotoCaptureError";
    this.code = code;
  }
}

/** Foto da câmera tem `lastModified` de agora. Arquivo mais velho que isto veio da galeria (ticket 06: só câmera ao vivo). */
export const CAMERA_FILE_MAX_AGE_MS = 10 * 60_000;

/** `lastModified` 0 ou no futuro é aparelho que não informa; não bloqueia o Promotor por isso. */
export function isStaleCameraFile(lastModified: number, now: number = Date.now()): boolean {
  return Number.isFinite(lastModified) && lastModified > 0 && lastModified <= now && now - lastModified > CAMERA_FILE_MAX_AGE_MS;
}

export type EncodeStep = { maxEdge: number; quality: number };

/** Do melhor para o menor: a primeira que couber no alvo vale; se nenhuma couber, vale a menor que ainda caiba no limite do servidor. */
export const ENCODE_STEPS: readonly EncodeStep[] = [
  { maxEdge: PHOTO_MAX_EDGE, quality: PHOTO_JPEG_QUALITY },
  { maxEdge: PHOTO_MAX_EDGE, quality: 0.6 },
  { maxEdge: 1400, quality: 0.55 },
  { maxEdge: 1200, quality: 0.5 },
  { maxEdge: 1000, quality: 0.45 },
];

export async function encodeWithinBudget(encode: (step: EncodeStep) => Promise<Uint8Array>, steps: readonly EncodeStep[] = ENCODE_STEPS, targetBytes: number = PHOTO_TARGET_BYTES, maxBytes: number = PHOTO_MAX_BYTES): Promise<{ bytes: Uint8Array; step: EncodeStep }> {
  let smallest: { bytes: Uint8Array; step: EncodeStep } | null = null;
  for (const step of steps) {
    const bytes = await encode(step);
    if (bytes.length <= targetBytes) return { bytes, step };
    if (!smallest || bytes.length < smallest.bytes.length) smallest = { bytes, step };
  }
  if (smallest && smallest.bytes.length <= maxBytes) return smallest;
  throw new PhotoCaptureError("too_large", "Não foi possível reduzir a foto o bastante. Tire de novo mais perto do que precisa aparecer.");
}

type Decoded = { source: CanvasImageSource; width: number; height: number; release: () => void };

async function decode(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch { /* tenta pelo elemento <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    await image.decode();
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new PhotoCaptureError("decode_failed", "Não foi possível abrir a foto. Tire de novo.");
  }
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => canvas.toBlob(async (blob) => {
    if (!blob) { reject(new PhotoCaptureError("encode_failed", "Este aparelho não conseguiu comprimir a foto. Tire de novo.")); return; }
    resolve(new Uint8Array(await blob.arrayBuffer()));
  }, "image/jpeg", quality));
}

/** Aceita só imagem fresca da câmera, reduz, comprime e calcula o checksum. */
export async function prepareCapturedPhoto(file: File, now: number = Date.now()): Promise<PreparedPhoto> {
  if (!file.type.startsWith("image/")) throw new PhotoCaptureError("not_image", "O arquivo escolhido não é uma imagem. Use a câmera para tirar a foto.");
  if (isStaleCameraFile(file.lastModified, now)) throw new PhotoCaptureError("from_gallery", "Esta imagem não foi tirada agora. Use a câmera para fotografar o local.");
  const decoded = await decode(file);
  try {
    const encoded = await encodeWithinBudget(async (step) => {
      const size = fitWithin(decoded.width, decoded.height, step.maxEdge);
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext("2d");
      if (!context) throw new PhotoCaptureError("encode_failed", "Este aparelho não conseguiu processar a foto. Tire de novo.");
      context.drawImage(decoded.source, 0, 0, size.width, size.height);
      return canvasToJpeg(canvas, step.quality);
    });
    const size = fitWithin(decoded.width, decoded.height, encoded.step.maxEdge);
    const bytes = encoded.bytes.buffer.slice(encoded.bytes.byteOffset, encoded.bytes.byteOffset + encoded.bytes.byteLength) as ArrayBuffer;
    return {
      bytes, sha256: await sha256OfBytes(encoded.bytes), byteSize: encoded.bytes.length, width: size.width, height: size.height,
      capturedAtClient: new Date(Number.isFinite(file.lastModified) && file.lastModified > 0 && file.lastModified <= now ? file.lastModified : now).toISOString(),
    };
  } finally {
    decoded.release();
  }
}
