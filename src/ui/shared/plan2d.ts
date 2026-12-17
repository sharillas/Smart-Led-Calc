import '../../styles/plan2d.css';
import { wiringOrder } from '../../core/routing';
import type { ProjectResult, ScreenResult } from '../../core/types';
import { el, svg } from './dom';
import { fmt, fmtInt, plural } from './format';

export type Plan2dMode = 'plan' | 'signal' | 'power';
export type PlanBox = { w: number; h: number };
export type PlanScreenGeom = { x: number; y: number; w: number; h: number; tw: number; th: number };
export type PlanGeometry = { scale: number; screens: PlanScreenGeom[]; groundY: number; totalW: number };

/** Máximo de px por tile no plano (o composto cabe em 330×140 a ≤ 26 px). */
export const MAX_TILE_PX = 26;
/** Máximo de px por tile em Sinal/Power (um ecrã por linha). */
const MAX_DIAG_PX = 30;

type RGB = [number, number, number];
const STAGE: RGB = [0x1b, 0x20, 0x28];
/** `SOFT` da v1.6.0 (cor suave por ecrã no plano). */
const SOFT_V16: RGB[] = [[225, 237, 251], [251, 227, 229], [226, 244, 228], [253, 243, 216], [243, 232, 253], [224, 247, 245]];

const hex = (c: RGB): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const over = (c: RGB, alpha: number, bg: RGB): RGB => [0, 1, 2].map((i) => c[i]! * alpha + bg[i]! * (1 - alpha)) as RGB;

/** Fundo por ecrã: SOFT a 18 % sobre `--stage`. */
export const SOFT: string[] = SOFT_V16.map((c) => hex(over(c, 0.18, STAGE)));
/** Borda por ecrã: o SOFT original. */
export const SOFT_EDGE: string[] = SOFT_V16.map(hex);
/** `DIAG_PAL` da v1.6.0 reduzida a 8 cores distinguíveis sobre `--stage` (ciano claro trocado por laranja). */
export const DIAG_PAL = ['#7DD3FC', '#FCA5A5', '#86EFAC', '#FCD34D', '#C4B5FD', '#FDBA74', '#F9A8D4', '#BEF264'];
/** Fases: L1 âmbar, L2 azul, L3 verde (v1.6.0). */
export const PHASE_COLORS = ['#D97706', '#2563EB', '#16A34A'];

/** Medida em metros: "1 m", "3,5 m". */
const metres = (m: number): string => (Number.isInteger(m) ? String(m) : fmt(m, 1));

/**
 * Plano frontal: ecrãs lado a lado, pela ordem, alinhados pela base (`groundY`).
 * Coordenadas locais a partir de (0, 0); `scale` em px por tile.
 */
export function planGeometry(r: Pick<ProjectResult, 'screens'>, box: PlanBox, opts: { gapPx?: number } = {}): PlanGeometry {
  const gap = opts.gapPx ?? 12;
  const n = r.screens.length;
  const sumTw = r.screens.reduce((a, s) => a + s.tw, 0);
  const maxTh = r.screens.reduce((a, s) => Math.max(a, s.th), 0);
  const avail = Math.max(1, box.w - gap * Math.max(0, n - 1));
  const scale = Math.min(MAX_TILE_PX, avail / Math.max(1, sumTw), box.h / Math.max(1, maxTh));
  const groundY = maxTh * scale;
  let x = 0;
  const screens = r.screens.map((s) => {
    const w = s.tw * scale;
    const h = s.th * scale;
    const g = { x, y: groundY - h, w, h, tw: s.tw, th: s.th };
    x += w + gap;
    return g;
  });
  return { scale, screens, groundY, totalW: sumTw * scale + gap * Math.max(0, n - 1) };
}

/** Índice global do primeiro circuito de cada ecrã (ordem de `compute`: ecrã a ecrã). */
export function circuitOffsets(screens: Pick<ScreenResult, 'circuitSizes'>[]): number[] {
  let acc = 0;
  return screens.map((s) => {
    const o = acc;
    acc += s.circuitSizes.length;
    return o;
  });
}

/** Tiles de cada circuito do ecrã, pela ordem de cablagem (`wiringOrder`). */
function circuitPaths(s: Pick<ScreenResult, 'tw' | 'th' | 'circuitSizes'>): { row: number; col: number }[][] {
  const order = wiringOrder(s.tw, s.th);
  let pos = 0;
  return s.circuitSizes.map((n) => {
    const out = order.slice(pos, pos + n);
    pos += n;
    return out;
  });
}

const n2 = (v: number): string => String(Math.round(v * 100) / 100);

function swatch(fill: string, stroke?: string): SVGElement {
  return svg(
    'svg',
    { class: 'plan2d__sw', width: '12', height: '12', viewBox: '0 0 12 12', 'aria-hidden': 'true' },
    svg('rect', { x: '1', y: '1', width: '10', height: '10', rx: '2', fill, ...(stroke ? { stroke, 'stroke-width': '1.5' } : {}) }),
  );
}

function key(sw: SVGElement, label: string): HTMLElement {
  return el('li', { class: 'plan2d__keyitem' }, sw, el('span', { class: 'plan2d__key' }, label));
}

const tt = (r: ProjectResult): number => r.screens.reduce((a, s) => a + s.tt, 0);

// ---- Plano
function drawPlan(r: ProjectResult, W: number): { root: SVGElement; keys: HTMLElement[]; note: string; label: string } {
  const PAD = 10;
  const TOP = 22;
  const boxH = Math.max(140, Math.min(320, W * 0.55));
  const g = planGeometry(r, { w: W - 2 * PAD, h: boxH }, {});
  const ox = PAD + (W - 2 * PAD - g.totalW) / 2;
  const ground = TOP + g.groundY;
  const H = ground + 50;
  const totalM = r.screens.reduce((a, s) => a + s.wM, 0) + r.gapM * Math.max(0, r.screens.length - 1);
  const root = svg('svg', { class: 'plan2d__svg', width: n2(W), height: n2(H), viewBox: `0 0 ${n2(W)} ${n2(H)}`, 'aria-hidden': 'true' });

  g.screens.forEach((s, i) => {
    const x = ox + s.x;
    const y = TOP + s.y;
    const grid: string[] = [];
    for (let c = 1; c < s.tw; c++) grid.push(`M${n2(x + c * g.scale)} ${n2(y)}V${n2(y + s.h)}`);
    for (let rr = 1; rr < s.th; rr++) grid.push(`M${n2(x)} ${n2(y + rr * g.scale)}H${n2(x + s.w)}`);
    const name = svg('text', { class: 'lbl-scr', x: n2(x + s.w / 2), y: n2(y - 7), 'text-anchor': 'middle' });
    name.textContent = `E${i + 1}`;
    const width = svg('text', { class: 'lbl-w', x: n2(x + s.w / 2), y: n2(ground + 19), 'text-anchor': 'middle' });
    width.textContent = `${metres(r.screens[i]!.wM)} m`;
    root.append(
      svg('rect', { class: 'scr', 'data-screen': String(i), x: n2(x), y: n2(y), width: n2(s.w), height: n2(s.h), fill: SOFT[i % SOFT.length]!, stroke: SOFT_EDGE[i % SOFT_EDGE.length]! }),
      ...(grid.length ? [svg('path', { class: 'grid', d: grid.join('') })] : []),
      name,
      svg('path', { class: 'dim', d: `M${n2(x)} ${n2(ground + 5)}H${n2(x + s.w)}M${n2(x)} ${n2(ground + 2)}V${n2(ground + 8)}M${n2(x + s.w)} ${n2(ground + 2)}V${n2(ground + 8)}` }),
      width,
    );
  });
  root.append(svg('line', { class: 'ground', x1: n2(PAD), x2: n2(W - PAD), y1: n2(ground), y2: n2(ground) }));
  const tx1 = ox;
  const tx2 = ox + g.totalW;
  root.append(
    svg('path', { class: 'dim', d: `M${n2(tx1)} ${n2(ground + 28)}H${n2(tx2)}M${n2(tx1)} ${n2(ground + 25)}V${n2(ground + 31)}M${n2(tx2)} ${n2(ground + 25)}V${n2(ground + 31)}` }),
  );
  const total = svg('text', { class: 'lbl-total', x: n2(W / 2), y: n2(ground + 43), 'text-anchor': 'middle' });
  total.textContent = `◂ ${metres(totalM)} m largura total ▸`;
  root.append(total);

  const keys = r.screens.map((s, i) => key(swatch(SOFT[i % SOFT.length]!, SOFT_EDGE[i % SOFT_EDGE.length]), `E${i + 1} · ${metres(s.wM)} × ${metres(s.hM)} m`));
  const note = `${fmtInt(tt(r))} tiles · vista frontal · espaçamento ${metres(r.gapM)} m · alinhados pela base · 1 quadrado = 1 tile`;
  const label = `Plano frontal: ${plural(r.screens.length, 'ecrã', 'ecrãs')} lado a lado, ${metres(totalM)} m de largura total`;
  return { root, keys, note, label };
}

// ---- Sinal / Power: um ecrã por linha, tiles coloridos por circuito ou fase
function drawDiag(r: ProjectResult, W: number, mode: 'signal' | 'power'): { root: SVGElement; keys: HTMLElement[]; note: string; label: string } {
  const PAD = 10;
  const HEAD = 20;
  const GAP = 14;
  const maxTw = r.screens.reduce((a, s) => Math.max(a, s.tw), 1);
  const s0 = Math.min(MAX_DIAG_PX, (W - 2 * PAD) / maxTw);
  const offsets = circuitOffsets(r.screens);
  const phases = r.electrical.phases;
  const H = PAD + r.screens.reduce((a, s) => a + HEAD + s.th * s0 + GAP, 0);
  const root = svg('svg', { class: `plan2d__svg plan2d__svg--${mode}`, width: n2(W), height: n2(H), viewBox: `0 0 ${n2(W)} ${n2(H)}`, 'aria-hidden': 'true' });
  const fs = n2(Math.max(10, Math.min(13, s0 * 0.48)));
  const tiles = svg('g', { class: 'tiles' });
  const wires = svg('g', { class: 'wires' });
  const marks = svg('g', { class: 'marks' });
  const labels = svg('g', { class: 'labels' });
  root.append(labels, tiles, wires, marks);

  let y = PAD;
  r.screens.forEach((s, si) => {
    const head = svg('text', { class: 'lbl-head', x: n2(PAD), y: n2(y + 13) });
    head.textContent = `E${si + 1} · ${metres(s.wM)} × ${metres(s.hM)} m · ${plural(s.circuitSizes.length, 'circuito', 'circuitos')}`;
    labels.append(head);
    const gx = PAD + (W - 2 * PAD - s.tw * s0) / 2;
    const gy = y + HEAD;
    const cx = (col: number) => gx + col * s0 + s0 / 2;
    const cy = (row: number) => gy + row * s0 + s0 / 2;
    // Tiles por ordem `row * tw + col` (igual a tileCircuitMap).
    const byTile: { c: number; first: boolean; last: boolean }[] = [];
    const paths = circuitPaths(s);
    paths.forEach((path, local) => {
      const c = offsets[si]! + local;
      path.forEach((p, k) => (byTile[p.row * s.tw + p.col] = { c, first: k === 0, last: k === path.length - 1 }));
    });
    for (let row = 0; row < s.th; row++) {
      for (let col = 0; col < s.tw; col++) {
        const t = byTile[row * s.tw + col];
        if (!t) continue;
        const ph = phases[t.c] ?? 0;
        const attrs: Record<string, string> = {
          x: n2(gx + col * s0 + 0.75),
          y: n2(gy + row * s0 + 0.75),
          width: n2(Math.max(1, s0 - 1.5)),
          height: n2(Math.max(1, s0 - 1.5)),
          rx: '1.5',
          'data-circuit': String(t.c),
        };
        if (mode === 'signal') tiles.append(svg('rect', { ...attrs, class: 'tile', fill: DIAG_PAL[t.c % DIAG_PAL.length]! }));
        else tiles.append(svg('rect', { ...attrs, class: `tile ph-${ph}`, 'data-phase': String(ph) }));
      }
    }
    paths.forEach((path, local) => {
      const c = offsets[si]! + local;
      const first = path[0];
      const last = path[path.length - 1];
      if (!first || !last) return;
      const ph = phases[c] ?? 0;
      if (path.length > 1) {
        wires.append(svg('polyline', { class: mode === 'signal' ? 'wire' : `wire wire--ph-${ph}`, points: path.map((p) => `${n2(cx(p.col))},${n2(cy(p.row))}`).join(' ') }));
      }
      const label = svg('text', { class: mode === 'signal' ? 'lbl-c' : 'lbl-ce', x: n2(cx(first.col)), y: n2(cy(first.row)), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': fs });
      label.textContent = mode === 'signal' ? String(c + 1) : `CE${c + 1}`;
      if (mode === 'signal') {
        const rad = n2(Math.max(5, s0 * 0.42));
        marks.append(svg('circle', { class: 'mk mk--start', cx: n2(cx(first.col)), cy: n2(cy(first.row)), r: rad }));
        const a = Math.max(3, s0 * 0.2);
        const ex = cx(last.col);
        const ey = cy(last.row);
        marks.append(svg('path', { class: 'mk mk--end', d: `M${n2(ex)} ${n2(ey - a)}L${n2(ex + a)} ${n2(ey + a * 0.8)}L${n2(ex - a)} ${n2(ey + a * 0.8)}Z` }));
      }
      marks.append(label);
    });
    y += HEAD + s.th * s0 + GAP;
  });

  const nC = r.circuits.length;
  if (mode === 'signal') {
    const k = r.controller;
    const redundant = k.portsBackup > 0 || k.units > k.unitsMain;
    const keys = r.circuits.map((n, c) => key(swatch(DIAG_PAL[c % DIAG_PAL.length]!), `C${c + 1} · ${plural(n, 'tile', 'tiles')}`));
    const units = redundant ? `${k.unitsMain}× ${k.ctrl.name} main + ${k.units - k.unitsMain} backup` : `${k.unitsMain}× ${k.ctrl.name}`;
    const marksTxt = redundant ? '● início (main) · ▲ fim (backup)' : '● início · ▲ fim do circuito';
    const note = `${plural(nC, 'circuito', 'circuitos')} de sinal · ${marksTxt} · ${units}`;
    return { root, keys, note, label: `Sinal: ${plural(nC, 'circuito', 'circuitos')}, cada cor e número é um circuito` };
  }
  const keys = r.electrical.loads.map((a, p) => key(swatch(PHASE_COLORS[p]!), `L${p + 1} · ${fmt(a, 1)} A`));
  const note = `${r.plug.label} · CE1+2 = L1, CE3+4 = L2, CE5+6 = L3 · ${plural(r.socapex, 'socapex', 'socapex')}`;
  return { root, keys, note, label: `Power: ${plural(nC, 'circuito', 'circuitos')} por fase, L1 âmbar, L2 azul, L3 verde` };
}

const ZMIN = 0.5;
const ZMAX = 3;
const ZSTEP = 0.25;

/**
 * Desenha o Plano, o Sinal ou o Power de um projeto em `container` (substitui o conteúdo).
 * SVG só com atributos; o zoom é a custom property `--zoom` (única escrita de estilo).
 */
export function renderPlan2d(container: HTMLElement, r: ProjectResult, mode: Plan2dMode): void {
  const W = Math.max(260, Math.round(container.clientWidth || 340) - 2);
  const d = mode === 'plan' ? drawPlan(r, W) : drawDiag(r, W, mode);
  const box = el('div', { class: `plan2d plan2d--${mode}` });
  let zoom = 1;
  const out = el('span', { class: 'plan2d__zval', 'aria-live': 'polite' }, '100 %');
  const zbtn = (act: string, label: string, aria: string) => el('button', { type: 'button', class: 'plan2d__zbtn', 'data-zoom': act, 'aria-label': aria, onClick: () => setZoom(act) }, label);
  const zout = zbtn('out', '−', 'Reduzir');
  const zin = zbtn('in', '+', 'Ampliar');
  const fit = zbtn('fit', 'Ajustar', 'Ajustar à largura');
  function setZoom(act: string): void {
    zoom = act === 'fit' ? 1 : Math.min(ZMAX, Math.max(ZMIN, zoom + (act === 'in' ? ZSTEP : -ZSTEP)));
    box.style.setProperty('--zoom', String(zoom));
    out.textContent = `${Math.round(zoom * 100)} %`;
    zin.disabled = zoom >= ZMAX;
    zout.disabled = zoom <= ZMIN;
  }
  const view = el('div', { class: 'plan2d__view', role: 'img', tabindex: '0', 'aria-label': d.label });
  view.append(d.root);
  box.append(
    el('div', { class: 'plan2d__bar' }, zout, out, zin, fit),
    view,
    el('ul', { class: 'plan2d__legend', 'aria-label': 'Legenda' }, ...d.keys),
    el('p', { class: 'plan2d__note' }, d.note),
  );
  setZoom('fit');
  container.replaceChildren(box);
}
