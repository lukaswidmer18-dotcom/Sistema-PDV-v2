import { describe, expect, it } from "vitest";
import { qrDrawing } from "../src/qr-code";
import { otpauthUri } from "../src/second-factor";

const URI = otpauthUri("Teste Diretoria", "Primor", "WP3UKECRO73SJVGMNKXANSMPJZBPLN74");

/** Reconstrói os módulos escuros a partir do traçado (uma faixa horizontal por comando). */
function darkCells(path: string): Set<string> {
  const cells = new Set<string>();
  for (const [, x, y, width] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let step = 0; step < Number(width); step++) cells.add(`${Number(x) + step},${y}`);
  }
  return cells;
}

describe("qrDrawing", () => {
  it("deixa a margem branca de 4 módulos que o leitor precisa", () => {
    const { size, path } = qrDrawing(URI);
    const positions = [...darkCells(path)].map((cell) => cell.split(",").map(Number));
    const columns = positions.map(([x]) => x);
    const lines = positions.map(([, y]) => y);
    expect([Math.min(...columns), Math.min(...lines)]).toEqual([4, 4]);
    expect([Math.max(...columns), Math.max(...lines)]).toEqual([size - 5, size - 5]);
  });

  it("desenha os três quadrados de localização nos cantos", () => {
    const { size, path } = qrDrawing(URI);
    const cells = darkCells(path);
    const far = size - 4 - 7;
    for (const [left, top] of [[4, 4], [far, 4], [4, far]]) {
      for (let step = 0; step < 7; step++) {
        expect(cells.has(`${left + step},${top}`)).toBe(true);
        expect(cells.has(`${left},${top + step}`)).toBe(true);
      }
      expect(cells.has(`${left + 1},${top + 1}`)).toBe(false);
      expect(cells.has(`${left + 3},${top + 3}`)).toBe(true);
    }
  });

  it("muda o desenho quando a chave muda", () => {
    expect(qrDrawing(URI).path).not.toBe(qrDrawing(otpauthUri("Teste Diretoria", "Primor", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")).path);
  });
});
