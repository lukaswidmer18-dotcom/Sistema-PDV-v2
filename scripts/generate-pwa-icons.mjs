// Gera os PNGs do PWA a partir do desenho de design/marca/primor-icone.svg (vermelho Swiss Red em tela cheia + letra P Alpine em traço grosso).
// Sem dependências nem rede: rasteriza o traço com distância a segmentos (cantos e pontas arredondados) e grava o PNG com zlib.
// Uso: node scripts/generate-pwa-icons.mjs   (saída em public/icons/)
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const OUT = new URL("../public/icons/", import.meta.url);
const MARCA = new URL("../design/marca/", import.meta.url);
const BACKGROUND = [0xc8, 0x10, 0x2e]; // #C8102E, Swiss Red
const INK = [0xf5, 0xf5, 0xf2]; // #F5F5F2, Alpine: o mesmo traço do SVG
const SAMPLES = 4; // 4x4 amostras por pixel para suavizar as bordas

// Caminho do SVG: M37 68 V25 h13 a14 14 0 0 1 0 28 H37, dentro de translate(48 48) scale(.86) translate(-48 -46).
const place = ([x, y]) => [48 + 0.86 * (x - 48), 48 + 0.86 * (y - 46)];
const arc = Array.from({ length: 25 }, (_, step) => {
  const angle = (-90 + (180 * step) / 24) * (Math.PI / 180);
  return [50 + 14 * Math.cos(angle), 39 + 14 * Math.sin(angle)];
});
const path = [[37, 68], [37, 25], [50, 25], ...arc, [50, 53], [37, 53]].map(place);
const segments = path.slice(1).map((end, index) => [path[index], end]);
const halfStroke = (10.5 * 0.86) / 2;

function distanceToSegment(px, py, [[ax, ay], [bx, by]]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function render(size) {
  const scale = 96 / size;
  const rows = [];
  for (let y = 0; y < size; y += 1) {
    const row = Buffer.alloc(1 + size * 3); // byte de filtro 0 + RGB
    for (let x = 0; x < size; x += 1) {
      let covered = 0;
      for (let sy = 0; sy < SAMPLES; sy += 1) {
        for (let sx = 0; sx < SAMPLES; sx += 1) {
          const px = (x + (sx + 0.5) / SAMPLES) * scale;
          const py = (y + (sy + 0.5) / SAMPLES) * scale;
          if (segments.some((segment) => distanceToSegment(px, py, segment) <= halfStroke)) covered += 1;
        }
      }
      const weight = covered / (SAMPLES * SAMPLES);
      for (let channel = 0; channel < 3; channel += 1) row[1 + x * 3 + channel] = Math.round(BACKGROUND[channel] * (1 - weight) + INK[channel] * weight);
    }
    rows.push(row);
  }
  return Buffer.concat(rows);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buffer) => {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}
function png(size) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // 8 bits por canal
  header[9] = 2; // RGB, sem transparência: o ícone é vermelho em tela cheia
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", deflateSync(render(size), { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

mkdirSync(OUT, { recursive: true });
const targets = [["icon-192.png", 192], ["icon-512.png", 512], ["icon-maskable-512.png", 512], ["apple-touch-icon.png", 180]];
const cache = new Map();
for (const [name, size] of targets) {
  if (!cache.has(size)) cache.set(size, png(size));
  writeFileSync(new URL(name, OUT), cache.get(size));
  console.log(`public/icons/${name} (${size}x${size})`);
}
for (const name of ["primor-icone.svg", "primor-tecla.svg"]) copyFileSync(new URL(name, MARCA), new URL(name, OUT));
console.log("public/icons/primor-icone.svg, primor-tecla.svg (cópias de design/marca)");
