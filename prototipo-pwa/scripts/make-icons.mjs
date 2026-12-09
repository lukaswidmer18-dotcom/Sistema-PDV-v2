// PROTOTIPO DESCARTAVEL. Gera icones PNG lisos (sem dependencias) para o manifesto e o iOS.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const crcTabela = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTabela[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const bloco = (tipo, dados) => {
  const t = Buffer.from(tipo);
  const len = Buffer.alloc(4); len.writeUInt32BE(dados.length);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, dados])));
  return Buffer.concat([len, t, dados, c]);
};

function png(tamanho, [r, g, b]) {
  const linha = Buffer.alloc(1 + tamanho * 3);
  for (let x = 0; x < tamanho; x++) { linha[1 + x * 3] = r; linha[2 + x * 3] = g; linha[3 + x * 3] = b; }
  const bruto = Buffer.concat(Array.from({ length: tamanho }, () => linha));
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tamanho, 0); ihdr.writeUInt32BE(tamanho, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8 bits, RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    bloco('IHDR', ihdr), bloco('IDAT', deflateSync(bruto)), bloco('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public', { recursive: true });
const cor = [0x1f, 0x6f, 0x5c];
writeFileSync('public/icon-192.png', png(192, cor));
writeFileSync('public/icon-512.png', png(512, cor));
writeFileSync('public/apple-touch-icon.png', png(180, cor));
console.log('icones gerados em public/');
