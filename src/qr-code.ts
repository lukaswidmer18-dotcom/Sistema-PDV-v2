/**
 * Desenho do QR Code, calculado no navegador: o texto pode levar a chave do autenticador, por isso nada sai para
 * serviço externo.
 */
import qrcode from "qrcode-generator";

/** Margem branca ao redor, em módulos: o mínimo que a norma pede para a câmera achar o código. */
const QUIET_ZONE = 4;

export type QrDrawing = { size: number; path: string };

/** Lado do desenho (em módulos, com a margem) e o traçado SVG dos módulos escuros. */
export function qrDrawing(text: string): QrDrawing {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  const indexes = Array.from({ length: count }, (_, index) => index);
  const path = indexes
    .flatMap((row) => indexes
      .filter((column) => code.isDark(row, column) && (column === 0 || !code.isDark(row, column - 1)))
      .map((start) => {
        const end = indexes.find((column) => column > start && !code.isDark(row, column)) ?? count;
        return `M${start + QUIET_ZONE} ${row + QUIET_ZONE}h${end - start}v1h-${end - start}z`;
      }))
    .join("");
  return { size: count + QUIET_ZONE * 2, path };
}
