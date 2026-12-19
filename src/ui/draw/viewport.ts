/**
 * Geometria pura do viewport da mesa do Draw (sem DOM).
 * `View = { s, x, y }` e `transform: translate(x, y) scale(s)` com origem 0 0, em px do viewport.
 * A mesa tem 24 x 12 celulas de `cell` px a `s = 1` (tamanho natural 24*cell x 12*cell).
 * Nas funcoes com `vw, vh, cell, sMin`: `vw x vh` = tamanho do viewport, `cell` = celula a s = 1,
 * `sMin` = escala minima (a de `fitAll(vw, vh, cell).s`).
 */
const COLS = 24;
const ROWS = 12;
/** Zoom maximo. */
export const S_MAX = 4;

export type View = { s: number; x: number; y: number };
export type Pt = { x: number; y: number };

/** Escala minima de seguranca: um viewport sem tamanho (ainda sem layout) nunca da `s = 0`. */
const S_MIN = 1e-3;

/** Mesa inteira, a maior escala que cabe (tecto S_MAX; piso S_MIN com viewport vazio), centrada. */
export function fitAll(vw: number, vh: number, cell: number): View {
  const s = Math.max(S_MIN, Math.min(S_MAX, vw / (COLS * cell), vh / (ROWS * cell)));
  return { s, x: (vw - COLS * cell * s) / 2, y: (vh - ROWS * cell * s) / 2 };
}

/** Eixo: cobre o viewport quando a mesa e maior, centra quando e menor. */
function clampAxis(t: number, size: number, view: number): number {
  return size > view ? Math.min(0, Math.max(view - size, t)) : (view - size) / 2;
}

/** `s` em `[sMin, 4]`; `x,y` prendem a mesa ao viewport (centrada se for mais pequena). */
export function clampView(v: View, vw: number, vh: number, cell: number, sMin: number): View {
  const s = Math.min(S_MAX, Math.max(sMin, v.s));
  return { s, x: clampAxis(v.x, COLS * cell * s, vw), y: clampAxis(v.y, ROWS * cell * s, vh) };
}

/** Caixa das celulas (+ 1 de margem), enquadrada e centrada; vazia = a mesa toda. `s` nunca abaixo de fitAll. */
export function fitView(cells: number[], vw: number, vh: number, cell: number): View {
  const all = fitAll(vw, vh, cell);
  if (cells.length === 0) return all;
  let c0 = COLS;
  let c1 = -1;
  let r0 = ROWS;
  let r1 = -1;
  for (const i of cells) {
    const r = Math.floor(i / COLS);
    const c = i % COLS;
    c0 = Math.min(c0, c);
    c1 = Math.max(c1, c);
    r0 = Math.min(r0, r);
    r1 = Math.max(r1, r);
  }
  const bw = (c1 - c0 + 3) * cell;
  const bh = (r1 - r0 + 3) * cell;
  const s = Math.max(all.s, Math.min(S_MAX, vw / bw, vh / bh));
  const cx = ((c0 + c1 + 1) / 2) * cell;
  const cy = ((r0 + r1 + 1) / 2) * cell;
  return clampView({ s, x: vw / 2 - cx * s, y: vh / 2 - cy * s }, vw, vh, cell, all.s);
}

/** Zoom por `factor` mantendo o ponto da mesa sob `(px, py)` (px do viewport). */
export function zoomAt(v: View, factor: number, px: number, py: number, vw: number, vh: number, cell: number, sMin: number): View {
  const s = Math.min(S_MAX, Math.max(sMin, v.s * factor));
  const k = s / v.s;
  return clampView({ s, x: px - (px - v.x) * k, y: py - (py - v.y) * k }, vw, vh, cell, sMin);
}

/** Desloca por `(dx, dy)` px e prende. */
export function panBy(v: View, dx: number, dy: number, vw: number, vh: number, cell: number, sMin: number): View {
  return clampView({ s: v.s, x: v.x + dx, y: v.y + dy }, vw, vh, cell, sMin);
}

/** Dois ponteiros de `(a0, b0)` para `(a1, b1)`: escala pela razao das distancias (0 = sem escala) em redor do ponto medio inicial e translada pelo deslocamento do ponto medio. */
export function pinch(v: View, a0: Pt, b0: Pt, a1: Pt, b1: Pt, vw: number, vh: number, cell: number, sMin: number): View {
  const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y);
  const d1 = Math.hypot(b1.x - a1.x, b1.y - a1.y);
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
  const m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 };
  const s = d0 > 0 && d1 > 0 ? Math.min(S_MAX, Math.max(sMin, v.s * (d1 / d0))) : v.s;
  const k = s / v.s;
  return clampView({ s, x: m1.x - (m0.x - v.x) * k, y: m1.y - (m0.y - v.y) * k }, vw, vh, cell, sMin);
}

/** Celula `row * 24 + col` sob o ponto do viewport, ou -1 fora da mesa. */
export function cellAt(v: View, px: number, py: number, cell: number): number {
  const mx = (px - v.x) / v.s / cell;
  const my = (py - v.y) / v.s / cell;
  if (!(mx >= 0 && my >= 0 && mx < COLS && my < ROWS)) return -1;
  return Math.floor(my) * COLS + Math.floor(mx);
}

/** A escala atual e a do enquadramento (tolerancia 1e-3). */
export function isFit(v: View, fit: View): boolean {
  return Math.abs(v.s - fit.s) < 1e-3;
}
