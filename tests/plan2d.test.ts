import { afterEach, beforeEach, expect, test } from 'vitest';
import { compute } from '../src/core/compute';
import { tileCircuitMap } from '../src/core/routing';
import type { ProjectInput } from '../src/core/types';
import { getCatalog } from '../src/data/catalog';
import { MIN_TILE_PX, planGeometry, renderPlan2d } from '../src/ui/shared/plan2d';

const catalog = getCatalog();

const base: Omit<ProjectInput, 'screens'> = { brandId: 'reto', controllerId: 'mctrl4k', redundancy: 'ports', mount: 'chao', gapM: 0.5 };
/** Golden `composite-ports` da v1.6.0. */
const composite = compute({ ...base, screens: [{ wM: 1, hM: 3 }, { wM: 2, hM: 4 }, { wM: 8, hM: 4.5 }, { wM: 2, hM: 4 }, { wM: 1, hM: 3 }] }, catalog);
const single = compute({ ...base, redundancy: 'none', screens: [{ wM: 5, hM: 3 }] }, catalog);

let host: HTMLElement;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
});
afterEach(() => document.body.replaceChildren());

/** CSP: a única escrita de estilo é a custom property --zoom no contentor. */
function onlyZoomStyle(): void {
  const styled = [...host.querySelectorAll('[style]')];
  expect(styled).toHaveLength(1);
  expect(styled[0]!.classList.contains('plan2d')).toBe(true);
  expect(styled[0]!.getAttribute('style')).toMatch(/^--zoom: [\d.]+;?$/);
}

test('planGeometry do composto numa caixa 330×140: escala ≤ 26, bases alinhadas e larguras proporcionais', () => {
  const g = planGeometry(composite, { w: 330, h: 140 }, {});
  expect(g.screens).toHaveLength(5);
  // Σtw = 2+4+16+4+2 = 28; 4 espaços de 12 px → (330 − 48) / 28; maxTh = 9 → 140 / 9.
  expect(g.scale).toBeCloseTo(282 / 28, 10);
  expect(g.scale).toBeLessThanOrEqual(26);
  expect(g.totalW).toBeCloseTo(330, 10);
  expect(g.groundY).toBeCloseTo(9 * g.scale, 10);
  g.screens.forEach((s, i) => {
    const r = composite.screens[i]!;
    expect(s.tw).toBe(r.tw);
    expect(s.th).toBe(r.th);
    expect(s.w).toBeCloseTo(r.tw * g.scale, 10);
    expect(s.h).toBeCloseTo(r.th * g.scale, 10);
    expect(s.y + s.h).toBeCloseTo(g.groundY, 10);
  });
  // Lado a lado, por ordem, com o espaço entre eles.
  for (let i = 1; i < 5; i++) expect(g.screens[i]!.x).toBeCloseTo(g.screens[i - 1]!.x + g.screens[i - 1]!.w + 12, 10);
  expect(g.screens[0]!.x).toBeCloseTo(0, 10);
});

test('planGeometry limita a escala a 26 px por tile e respeita gapPx', () => {
  const g = planGeometry(single, { w: 1000, h: 1000 }, { gapPx: 30 });
  expect(g.scale).toBe(26);
  expect(g.screens[0]).toEqual({ x: 0, y: 0, w: 260, h: 156, tw: 10, th: 6 });
  expect(g.groundY).toBe(156);
  expect(g.totalW).toBe(260);
  // Limitado pela altura.
  const h = planGeometry(single, { w: 1000, h: 60 }, {});
  expect(h.scale).toBe(10);
});

test('plan: um retângulo por ecrã, rótulos E1…, larguras e linha de chão', () => {
  renderPlan2d(host, composite, 'plan');
  expect(host.querySelector('.plan2d')).not.toBeNull();
  expect(host.querySelectorAll('rect.scr')).toHaveLength(5);
  expect([...host.querySelectorAll('.lbl-scr')].map((t) => t.textContent)).toEqual(['E1', 'E2', 'E3', 'E4', 'E5']);
  expect([...host.querySelectorAll('.lbl-w')].map((t) => t.textContent)).toEqual(['1 m', '2 m', '8 m', '2 m', '1 m']);
  // 14 m de ecrãs + 4 × 0,5 m.
  expect(host.querySelector('.lbl-total')?.textContent).toContain('16 m');
  expect(host.querySelectorAll('.ground')).toHaveLength(1);
  onlyZoomStyle();
});

test('signal 5×3: 60 tiles com data-circuit 0..4, 5 inícios e legenda por circuito', () => {
  renderPlan2d(host, single, 'signal');
  const tiles = [...host.querySelectorAll('rect.tile')];
  expect(tiles).toHaveLength(60);
  expect(new Set(tiles.map((t) => t.getAttribute('data-circuit')))).toEqual(new Set(['0', '1', '2', '3', '4']));
  expect(host.querySelectorAll('.mk--start')).toHaveLength(5);
  expect(host.querySelectorAll('.mk--end')).toHaveLength(5);
  // 2.2: o primeiro tile de cada circuito mostra a porta (`P1…P5`; `C2·P1` com mais de uma unidade).
  expect([...host.querySelectorAll('.lbl-c')].map((t) => t.textContent)).toEqual(['P1', 'P2', 'P3', 'P4', 'P5']);
  const legend = [...host.querySelectorAll('.plan2d__key')].map((n) => n.textContent);
  expect(legend).toEqual(['P1 · C1 · 12 tiles', 'P2 · C2 · 12 tiles', 'P3 · C3 · 12 tiles', 'P4 · C4 · 12 tiles', 'P5 · C5 · 12 tiles']);
  // O tile de início de cada circuito segue tileCircuitMap (coluna 0 começa em baixo).
  const map = tileCircuitMap(single.screens[0]!);
  tiles.forEach((t, i) => expect(Number(t.getAttribute('data-circuit'))).toBe(map[i]!.circuit));
  onlyZoomStyle();
});

test('signal numera os circuitos globalmente, ecrã a ecrã (igual a electrical e PowerCon CE)', () => {
  renderPlan2d(host, composite, 'signal');
  const tiles = [...host.querySelectorAll('rect.tile')];
  expect(tiles).toHaveLength(composite.tt);
  const ids = new Set(tiles.map((t) => Number(t.getAttribute('data-circuit'))));
  expect(ids.size).toBe(composite.circuits.length);
  expect(Math.max(...ids)).toBe(composite.circuits.length - 1);
  // Contagem por circuito = composite.circuits[n].
  composite.circuits.forEach((n, c) => expect(tiles.filter((t) => t.getAttribute('data-circuit') === String(c))).toHaveLength(n));
  // Com redundância a legenda diz main/backup.
  expect(host.querySelector('.plan2d__note')?.textContent).toMatch(/main.*backup/);
});

test('power: classes ph-0/ph-1/ph-2 conforme electrical.phases, CEn no início e A por fase', () => {
  renderPlan2d(host, composite, 'power');
  const tiles = [...host.querySelectorAll('rect.tile')];
  expect(tiles).toHaveLength(composite.tt);
  for (const t of tiles) {
    const c = Number(t.getAttribute('data-circuit'));
    expect(t.classList.contains(`ph-${composite.electrical.phases[c]}`)).toBe(true);
  }
  expect(host.querySelectorAll('.lbl-ce')).toHaveLength(composite.circuits.length);
  expect(host.querySelector('.lbl-ce')?.textContent).toBe('CE1');
  const keys = [...host.querySelectorAll('.plan2d__key')].map((n) => n.textContent);
  const [l1, l2, l3] = composite.electrical.loads.map((a) => a.toFixed(1).replace('.', ','));
  expect(keys).toEqual([`L1 · ${l1} A`, `L2 · ${l2} A`, `L3 · ${l3} A`]);
});

test('zoom: + e − mudam --zoom entre 0,5 e 3; Ajustar volta a 1', () => {
  renderPlan2d(host, single, 'plan');
  const box = host.querySelector<HTMLElement>('.plan2d')!;
  const zoom = () => box.style.getPropertyValue('--zoom');
  const btn = (a: string) => host.querySelector<HTMLButtonElement>(`[data-zoom="${a}"]`)!;
  expect(zoom()).toBe('1');
  btn('in').click();
  expect(zoom()).toBe('1.25');
  for (let i = 0; i < 20; i++) btn('in').click();
  expect(zoom()).toBe('3');
  expect(btn('in').disabled).toBe(true);
  btn('fit').click();
  expect(zoom()).toBe('1');
  for (let i = 0; i < 20; i++) btn('out').click();
  expect(zoom()).toBe('0.5');
  expect(btn('out').disabled).toBe(true);
});

test('renderPlan2d substitui o conteúdo anterior (re-render depois de Editar)', () => {
  renderPlan2d(host, composite, 'signal');
  renderPlan2d(host, single, 'signal');
  expect(host.querySelectorAll('.plan2d')).toHaveLength(1);
  expect(host.querySelectorAll('rect.tile')).toHaveLength(60);
});

/** 12 ecrãs de 8 × 3 m (16 tiles de largura cada): não cabem a ≥ 4 px num telemóvel. */
const many = compute({ ...base, redundancy: 'none', screens: Array.from({ length: 12 }, () => ({ wM: 8, hM: 3 })) }, catalog);

test('planGeometry com minScale: não desce abaixo do mínimo e o total passa a largura da caixa', () => {
  const free = planGeometry(many, { w: 300, h: 140 }, {});
  expect(free.scale).toBeLessThan(4);
  const g = planGeometry(many, { w: 300, h: 140 }, { minScale: MIN_TILE_PX });
  expect(MIN_TILE_PX).toBeGreaterThanOrEqual(4);
  expect(g.scale).toBe(MIN_TILE_PX);
  expect(g.totalW).toBeGreaterThan(300);
});

test('muitos ecrãs: tiles ≥ 4 px e o desenho fica mais largo do que o painel (desloca na horizontal)', () => {
  Object.defineProperty(host, 'clientWidth', { configurable: true, value: 340 });
  for (const mode of ['plan', 'signal'] as const) {
    renderPlan2d(host, many, mode);
    const svgEl = host.querySelector('svg.plan2d__svg')!;
    const w = Number(svgEl.getAttribute('width'));
    if (mode === 'plan') {
      const scr = host.querySelector('rect.scr')!;
      expect(Number(scr.getAttribute('width')) / 16).toBeGreaterThanOrEqual(4);
      expect(w).toBeGreaterThan(340);
      // Largura natural via custom property (CSP: só custom properties).
      expect((host.querySelector('.plan2d') as HTMLElement).style.getPropertyValue('--natw')).toBe(`${w}px`);
    } else {
      const tile = host.querySelector('rect.tile')!;
      expect(Number(tile.getAttribute('width')) + 1.5).toBeGreaterThanOrEqual(4);
    }
  }
});

// ---- Projeto do Draw: forma em L (60 tiles numa caixa 12 × 9) + pilar 2 × 8 (16 tiles)
const rectCells = (r0: number, r1: number, c0: number, c1: number) => { const out: number[] = []; for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) out.push(r * 24 + c); return out; };
const LSHAPE = [...rectCells(2, 5, 2, 14), ...rectCells(5, 11, 2, 6)];
const PILLAR = rectCells(3, 11, 18, 20);
const lproj = compute({ ...base, redundancy: 'none', screens: [], layout: { cols: 24, rows: 12, cells: [...LSHAPE, ...PILLAR], maxPort: 16, pack: 'h' } }, catalog);

test('signal do projeto L: 60 tiles no E1 (não 108), circuitos 0..4 (corte no salto), 6 inícios e o 1.º na base da coluna 0', () => {
  renderPlan2d(host, lproj, 'signal');
  const tiles = [...host.querySelectorAll('rect.tile')];
  expect(tiles).toHaveLength(76);
  const e1 = tiles.filter((t) => Number(t.getAttribute('data-circuit')) <= 4);
  expect(e1).toHaveLength(60);
  expect(new Set(e1.map((t) => t.getAttribute('data-circuit')))).toEqual(new Set(['0', '1', '2', '3', '4']));
  const starts = [...host.querySelectorAll('.mk--start')];
  expect(starts).toHaveLength(6);
  // Início do circuito 0: no tile mais à esquerda e mais em baixo do E1.
  const num = (e: Element, a: string) => Number(e.getAttribute(a));
  const minX = Math.min(...e1.map((t) => num(t, 'x')));
  const maxY = Math.max(...e1.map((t) => num(t, 'y')));
  const s = num(e1[0]!, 'width');
  const c0 = starts[0]!;
  expect(num(c0, 'cx')).toBeGreaterThan(minX);
  expect(num(c0, 'cx')).toBeLessThan(minX + s);
  expect(num(c0, 'cy')).toBeGreaterThan(maxY);
  expect(num(c0, 'cy')).toBeLessThan(maxY + s);
  onlyZoomStyle();
});

test('plano do projeto L: 60 tiles reais + caixa a tracejado; o pilar (cheio) continua um retângulo', () => {
  renderPlan2d(host, lproj, 'plan');
  expect(host.querySelectorAll('rect.tile[data-screen="0"]')).toHaveLength(60);
  const bbox = [...host.querySelectorAll('rect.bbox')];
  expect(bbox).toHaveLength(1);
  expect(bbox[0]!.getAttribute('stroke-dasharray')).toBeTruthy();
  expect(bbox[0]!.getAttribute('fill')).toBe('none');
  expect(host.querySelectorAll('rect.scr')).toHaveLength(1);
  expect([...host.querySelectorAll('.lbl-scr')].map((t) => t.textContent)).toEqual(['E1', 'E2']);
  expect(host.querySelector('.plan2d__note')?.textContent).toContain('76 tiles');
  onlyZoomStyle();
});

test('power do projeto L: fases 0,0,1,1,2 no E1 e 2 no E2, só nos tiles reais', () => {
  renderPlan2d(host, lproj, 'power');
  const tiles = [...host.querySelectorAll('rect.tile')];
  expect(tiles).toHaveLength(76);
  const phaseOf = new Map<string, string>();
  for (const t of tiles) phaseOf.set(t.getAttribute('data-circuit')!, t.getAttribute('data-phase')!);
  expect([0, 1, 2, 3, 4, 5].map((c) => phaseOf.get(String(c)))).toEqual(['0', '0', '1', '1', '2', '2']);
});

test('L em Sinal/Power: um fio por circuito, só entre tiles vizinhos (nenhum fio atravessa a zona vazia)', () => {
  for (const mode of ['signal', 'power'] as const) {
    renderPlan2d(host, lproj, mode);
    const wires = [...host.querySelectorAll('polyline.wire')];
    expect(wires).toHaveLength(lproj.circuits.length);
    expect(host.querySelectorAll('polyline[stroke-dasharray]')).toHaveLength(0);
    const s = Number(host.querySelector('rect.tile')!.getAttribute('width'));
    for (const w of wires) {
      const pts = w.getAttribute('points')!.split(' ').map((p) => p.split(',').map(Number) as [number, number]);
      // Passo entre pontos = 1 tile (com a junta entre tiles): nunca mais do que ~1,5 tiles.
      for (let i = 1; i < pts.length; i++) expect(Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])).toBeLessThan(s * 1.5);
    }
    onlyZoomStyle();
  }
});


test('2.2: Sinal de um projeto do Draw mostra a porta no primeiro tile (P4 pedida; C1·P1… com várias unidades)', () => {
  const rect = (rows: number, cols: number) => Array.from({ length: rows * cols }, (_, i) => Math.floor(i / cols) * 24 + (i % cols));
  const one = compute({ ...base, redundancy: 'none', screens: [], layout: { cols: 24, rows: 12, cells: rect(1, 16), maxPort: 16, pack: 'h', manual: [Array.from({ length: 16 }, (_, i) => i)], manualPorts: [3] } }, catalog);
  renderPlan2d(host, one, 'signal');
  expect([...host.querySelectorAll('.lbl-c')].map((t) => t.textContent)).toEqual(['P4']);
  expect([...host.querySelectorAll('.plan2d__key')].map((n) => n.textContent)).toEqual(['P4 · C1 · 16 tiles']);
  host.replaceChildren();
  // Mesa toda (288 tiles, circuitos de 16) → 18 circuitos, 2 unidades main de 9: as etiquetas levam a unidade.
  const full = compute({ ...base, redundancy: 'none', screens: [], layout: { cols: 24, rows: 12, cells: Array.from({ length: 288 }, (_, i) => i), maxPort: 16, pack: 'h' } }, catalog);
  expect(full.unitLoad).toHaveLength(2);
  renderPlan2d(host, full, 'signal');
  const labels = [...host.querySelectorAll('.lbl-c')].map((t) => t.textContent);
  expect(labels).toHaveLength(18);
  expect(labels[0]).toBe('C1·P1');
  expect(labels[17]).toBe('C2·P9');
});
