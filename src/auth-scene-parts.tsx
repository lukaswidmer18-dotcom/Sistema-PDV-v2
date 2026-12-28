/** Peças do desenho do fundo das telas de acesso: fachada de PDV e parada no mapa. Só SVG, sem lógica. */
import type { CSSProperties, ReactNode } from "react";

const INK = "var(--pdv-ink)";
export const RED = "var(--pdv-primary)";
export const CARD = "var(--pdv-card)";
export const EDGE = "var(--pdv-edge)";
const SOFT = "var(--pdv-primary-soft)";

export const paint = (fill: string, stroke = INK, strokeWidth = 3): CSSProperties => ({ fill, stroke, strokeWidth });
const flat = (fill: string): CSSProperties => ({ fill, stroke: "none" });

export function Line({ d, color = INK, width = 3, dash }: { d: string; color?: string; width?: number; dash?: string }) {
  return <path d={d} style={{ fill: "none", stroke: color, strokeWidth: width, strokeDasharray: dash, strokeLinecap: "round", strokeLinejoin: "round" }} />;
}

function Rect({ x, y, w, h, fill, r = 8 }: { x: number; y: number; w: number; h: number; fill: string; r?: number }) {
  return <rect x={x} y={y} width={w} height={h} rx={r} style={paint(fill)} />;
}

function Label({ x, y, size, color = INK, children }: { x: number; y: number; size: number; color?: string; children: ReactNode }) {
  return <text x={x} y={y} textAnchor="middle" style={{ fill: color, fontFamily: "var(--pdv-font)", fontSize: size, fontWeight: 700 }}>{children}</text>;
}

/** Parada no mapa: com número quando falta visitar, escura com o check quando já foi. */
export function Pin({ x, y, label, done = false }: { x: number; y: number; label?: string; done?: boolean }) {
  return (
    <>
      <ellipse cx={x + 6} cy={y + 4} rx={20} ry={7} style={flat(EDGE)} />
      <path d={`M${x} ${y}c-10 -18 -30 -32 -30 -54a30 30 0 0 1 60 0c0 22 -20 36 -30 54z`} style={paint(done ? INK : RED)} />
      <circle cx={x} cy={y - 54} r={16} style={paint(CARD)} />
      {done ? <Line d={`M${x - 7} ${y - 54}l5 5 10 -11`} width={4.5} /> : <Label x={x} y={y - 47} size={19}>{label}</Label>}
    </>
  );
}

/** Fachada de PDV: letreiro, toldo listrado, vitrine lisa e porta, com a sombra dura dos cartões do sistema. */
export function Store({ x, y, w, h, name }: { x: number; y: number; w: number; h: number; name: string }) {
  const stripe = w / 6;
  return (
    <>
      <rect x={x + 8} y={y + 8} width={w} height={h} rx={10} style={flat(INK)} />
      <Rect x={x} y={y} w={w} h={h} r={10} fill={CARD} />
      <Rect x={x + 14} y={y + 12} w={w - 28} h={36} fill={INK} r={6} />
      <Label x={x + w / 2} y={y + 37} size={20} color={CARD}>{name}</Label>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path key={i} d={`M${x + i * stripe} ${y + 58}h${stripe}v24a${stripe / 2} ${stripe / 2.6} 0 0 1 ${-stripe} 0z`} style={paint(i % 2 ? CARD : RED)} />
      ))}
      <Rect x={x + 18} y={y + 124} w={w * 0.52} h={h - 148} fill={SOFT} r={6} />
      <Rect x={x + w - w * 0.28 - 16} y={y + 124} w={w * 0.28} h={h - 124} fill={EDGE} r={6} />
    </>
  );
}
