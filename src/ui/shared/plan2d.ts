import '../../styles/plan2d.css';
import { circuitGlobal, circuitOffsets, circuitPaths, DIAG_PAL, isMasked, MIN_TILE_PX, PHASE_COLORS, planGeometry, screenTiles, SOFT_PAPER, type RGB } from '../../core/plan-geometry';
import { portLabel } from '../../core/ports';
import type { ProjectResult } from '../../core/types';
import { el, svg } from './dom';
import { fmt, fmtInt, plural } from './format';

export { circuitOffsets, DIAG_PAL, MAX_TILE_PX, MIN_TILE_PX, PHASE_COLORS, planGeometry } from '../../core/plan-geometry';
export type { PlanBox, PlanGeometry, PlanScreenGeom } from '../../core/plan-geometry';

export type Plan2dMode = 'plan' | 'signal' | 'power';

/** Máximo de px por tile em Sinal/Power (um ecrã por linha). */
const MAX_DIAG_PX = 30;

const STAGE: RGB = [0x1b, 0x20, 0x28];
/** `SOFT` da v1.6.0 (cor suave por ecrã no plano). */
const SOFT_V16 = SOFT_PAPER;

const hex = (c: RGB): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const over = (c: RGB, alpha: number, bg: RGB): RGB => [0, 1, 2].map((i) => c[i]! * alpha + bg[i]! * (1 - alpha)) as RGB;

/** Fundo por ecrã: SOFT a 18 % sobre `--stage`. */
export const SOFT: string[] = SOFT_V16.map((c) => hex(over(c, 0.18, STAGE)));
/** Borda por ecrã: o SOFT original. */
export const SOFT_EDGE: string[] = SOFT_V16.map(hex);

/** Medida em metros: "1 m", "3,5 m". */
const metres = (m: number): string => (Number.isInteger(m) ? String(m) : fmt(m, 1));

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
type Drawn = { root: SVGElement; keys: HTMLElement[]; note: string; label: string; width: number };

function drawPlan(r: ProjectResult, fitW: number): Drawn {
  const PAD = 10;
  const TOP = 22;
  const boxH = Math.max(140, Math.min(320, fitW * 0.55));
  // Tiles nunca abaixo de MIN_TILE_PX: com muitos ecrãs o desenho fica mais largo e o painel desloca.
  const g = planGeometry(r, { w: fitW - 2 * PAD, h: boxH }, { minScale: MIN_TILE_PX });
  const W = Math.max(fitW, Math.ceil(g.totalW + 2 * PAD));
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
    const sc = r.screens[i]!;
    const fill = SOFT[i % SOFT.length]!;
    const edge = SOFT_EDGE[i % SOFT_EDGE.length]!;
    // Ecrã do Draw com forma livre: só os tiles reais e a caixa envolvente a tracejado.
    const body = isMasked(sc)
      ? [
          svg('rect', { class: 'bbox', 'data-screen': String(i), x: n2(x), y: n2(y), width: n2(s.w), height: n2(s.h), fill: 'none', stroke: edge, 'stroke-dasharray': '4 3' }),
          ...screenTiles(sc).map((t) =>
            svg('rect', { class: 'tile', 'data-screen': String(i), x: n2(x + t.col * g.scale), y: n2(y + t.row * g.scale), width: n2(g.scale), height: n2(g.scale), fill, stroke: edge }),
          ),
        ]
      : [
          svg('rect', { class: 'scr', 'data-screen': String(i), x: n2(x), y: n2(y), width: n2(s.w), height: n2(s.h), fill, stroke: edge }),
          ...(grid.length ? [svg('path', { class: 'grid', d: grid.join('') })] : []),
        ];
    root.append(
      ...body,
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
  return { root, keys, note, label, width: W };
}

// ---- Sinal / Power: um ecrã por linha, tiles coloridos por circuito ou fase
function drawDiag(r: ProjectResult, fitW: number, mode: 'signal' | 'power'): Drawn {
  const PAD = 10;
  const HEAD = 20;
  const GAP = 14;
  const maxTw = r.screens.reduce((a, s) => Math.max(a, s.tw), 1);
  const s0 = Math.max(MIN_TILE_PX, Math.min(MAX_DIAG_PX, (fitW - 2 * PAD) / maxTw));
  const W = Math.max(fitW, Math.ceil(maxTw * s0 + 2 * PAD));
  const offsets = circuitOffsets(r.screens);
  const phases = r.electrical.phases;
  // Porta main de cada circuito (índice global), para a etiqueta do primeiro tile no Sinal.
  const mainPort = new Map(r.ports.filter((p) => p.backupOf === undefined).map((p) => [p.circuit, p] as const));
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
      const c = circuitGlobal(r.screens, offsets, si, local);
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
      const c = circuitGlobal(r.screens, offsets, si, local);
      const first = path[0];
      const last = path[path.length - 1];
      if (!first || !last) return;
      const ph = phases[c] ?? 0;
      if (path.length > 1) {
        wires.append(svg('polyline', { class: mode === 'signal' ? 'wire' : `wire wire--ph-${ph}`, points: path.map((p) => `${n2(cx(p.col))},${n2(cy(p.row))}`).join(' ') }));
      }
      // Sinal: etiqueta da porta (`P3`, `C2·P3` com várias unidades) no primeiro tile; sem porta (não deve acontecer) o nº do circuito.
      const port = mode === 'signal' ? mainPort.get(c) : undefined;
      const text = mode === 'signal' ? (port ? portLabel(port, r.unitLoad.length) : String(c + 1)) : `CE${c + 1}`;
      // Etiquetas longas (`C2·P12`) encolhem para caber no marcador do primeiro tile.
      const size = mode === 'signal' ? n2(Math.max(6, Math.min(Number(fs), (Number(fs) * 2.6) / Math.max(2, text.length)))) : fs;
      const label = svg('text', { class: mode === 'signal' ? 'lbl-c' : 'lbl-ce', x: n2(cx(first.col)), y: n2(cy(first.row)), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': size });
      label.textContent = text;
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
    const keys = r.circuits.map((n, c) => key(swatch(DIAG_PAL[c % DIAG_PAL.length]!), `${mainPort.has(c) ? `${portLabel(mainPort.get(c)!, r.unitLoad.length)} · ` : ''}C${c + 1} · ${plural(n, 'tile', 'tiles')}`));
    const units = !redundant
      ? `${k.unitsMain}× ${k.ctrl.name}`
      : k.units > k.unitsMain
        ? `${k.unitsMain}× ${k.ctrl.name} main + ${k.units - k.unitsMain} backup`
        : `${k.unitsMain}× ${k.ctrl.name} · backups na metade superior (P${Math.floor(k.ctrl.ports / 2) + 1}–P${k.ctrl.ports})`;
    const marksTxt = redundant ? '● início (main) · ▲ fim (backup)' : '● início · ▲ fim do circuito';
    const note = `${plural(nC, 'circuito', 'circuitos')} de sinal · ${marksTxt} · ${units}`;
    return { root, keys, note, label: `Sinal: ${plural(nC, 'circuito', 'circuitos')}, cada cor e número é um circuito`, width: W };
  }
  const keys = r.electrical.loads.map((a, p) => key(swatch(PHASE_COLORS[p]!), `L${p + 1} · ${fmt(a, 1)} A`));
  const note = `${r.plug.label} · CE1+2 = L1, CE3+4 = L2, CE5+6 = L3 · ${plural(r.socapex, 'socapex', 'socapex')}`;
  return { root, keys, note, label: `Power: ${plural(nC, 'circuito', 'circuitos')} por fase, L1 âmbar, L2 azul, L3 verde`, width: W };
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
  // Mais largo do que o painel: a largura natural vai numa custom property e o painel desloca na horizontal.
  if (d.width > W) box.style.setProperty('--natw', `${d.width}px`);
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
