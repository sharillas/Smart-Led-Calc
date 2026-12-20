import { expect, test } from 'vitest';
import { detectScreens } from '../src/core/layout';
import type { Layout } from '../src/core/types';
import { getCatalog } from '../src/data/catalog';
import { createDrawStore } from '../src/ui/draw/store';
import { createWires, WIRE_HEAD, WIRE_SHORTEN } from '../src/ui/draw/wires';

const catalog = getCatalog();
const layout = (cells: number[], extra: Partial<Layout> = {}): Layout => ({ cols: 24, rows: 12, cells, maxPort: 16, pack: 'h', ...extra });

/** Dois ecrãs em linha: 3 tiles (P1) e 4 tiles (P2). */
const TWO = [50, 51, 52, 122, 123, 124, 125];

function draw(l: Layout) {
  const store = createDrawStore({ layout: l }, null, catalog);
  const r = store.result();
  const w = createWires();
  w.render(r, detectScreens(store.get().layout), r.unitLoad.length);
  return { w, r, paths: [...w.node.querySelectorAll<SVGPathElement>('.dw-wire')] };
}

test('svg.dw-wires: viewBox 0 0 24 12, aria-hidden, 8 marcadores de seta (um por cor)', () => {
  const w = createWires();
  expect(w.node.tagName.toLowerCase()).toBe('svg');
  expect(w.node.classList.contains('dw-wires')).toBe(true);
  expect(w.node.getAttribute('viewBox')).toBe('0 0 24 12');
  expect(w.node.getAttribute('aria-hidden')).toBe('true');
  const markers = [...w.node.querySelectorAll('marker')];
  markers.forEach((m, k) => expect(m.id).toMatch(new RegExp(`^dw-arrow-(\\d+-)?${k}$`)));
  // Cada instância tem os seus ids (são globais no documento).
  const other = createWires();
  const ids = new Set(markers.map((m) => m.id));
  expect([...other.node.querySelectorAll('marker')].some((m) => ids.has(m.id))).toBe(false);
  expect(markers.every((m, k) => m.classList.contains(`c-${k}`))).toBe(true);
  // Cabeça ≥ 1/3 de célula: ≥ 6 px a 1× (célula de 18 px).
  expect(WIRE_HEAD * 18).toBeGreaterThanOrEqual(6);
  expect(markers[0]!.getAttribute('markerWidth')).toBe(String(WIRE_HEAD));
});

test('um path por par consecutivo de cada circuito (N − 1), classe e seta da cor da porta', () => {
  const { paths, w } = draw(layout(TWO));
  expect(paths.length).toBe(2 + 3);
  expect(paths.filter((p) => p.classList.contains('c-0')).length).toBe(2);
  expect(paths.filter((p) => p.classList.contains('c-1')).length).toBe(3);
  for (const p of paths) {
    const k = [...p.classList].find((c) => /^c-\d$/.test(c))!.slice(2);
    expect(p.getAttribute('marker-end')).toBe(`url(#${w.node.querySelectorAll('marker')[Number(k)]!.id})`);
  }
});

test('do centro ao centro, encurtado 0,3 célula de cada lado (tiles vizinhos: 0,4 célula)', () => {
  const { paths, r } = draw(layout(TWO));
  const box = detectScreens(layout(TWO))[0]!;
  const p0 = r.ports[0]!.path!;
  const [a, b] = [p0[0]!, p0[1]!];
  const ax = box.minCol + a.col + 0.5;
  const ay = box.minRow + a.row + 0.5;
  const dx = b.col - a.col;
  const dy = b.row - a.row;
  const nums = paths[0]!.getAttribute('d')!.match(/-?\d+(\.\d+)?/g)!.map(Number);
  expect(nums[0]).toBeCloseTo(ax + dx * WIRE_SHORTEN, 5);
  expect(nums[1]).toBeCloseTo(ay + dy * WIRE_SHORTEN, 5);
  expect(nums[2]).toBeCloseTo(ax + dx * (1 - WIRE_SHORTEN), 5);
  expect(nums[3]).toBeCloseTo(ay + dy * (1 - WIRE_SHORTEN), 5);
  for (const p of paths) {
    const [x1, y1, x2, y2] = p.getAttribute('d')!.match(/-?\d+(\.\d+)?/g)!.map(Number) as [number, number, number, number];
    expect(Math.hypot(x2 - x1, y2 - y1)).toBeCloseTo(1 - 2 * WIRE_SHORTEN, 5);
  }
});

test('portas manuais: a cor segue a porta global (P5 → c-4); backups (redundância Portas) não têm setas próprias', () => {
  const { paths } = draw(layout([50, 51, 52], { manual: [[52, 51, 50]], manualPorts: [4] }));
  expect(paths.length).toBe(2);
  expect(paths.every((p) => p.classList.contains('c-4'))).toBe(true);
  const red = draw(layout(TWO, { redundancy: 'ports' }));
  expect(red.r.ports.some((p) => p.backupOf !== undefined)).toBe(true);
  expect(red.paths.length).toBe(5);
});

test('clear() tira as setas; render seguinte refaz (sem duplicar)', () => {
  const { w, r } = draw(layout(TWO));
  w.clear();
  expect(w.node.querySelectorAll('.dw-wire').length).toBe(0);
  w.render(r, detectScreens(layout(TWO)), 1);
  w.render(r, detectScreens(layout(TWO)), 1);
  expect(w.node.querySelectorAll('.dw-wire').length).toBe(5);
});

test('setScale: a cabeça tem ≥ 7 px no ecrã no zoom mínimo (s 0,8) e a 1×; ampliada fica em 0,38 célula', () => {
  const w = createWires();
  const width = () => Number(w.node.querySelector('marker')!.getAttribute('markerWidth'));
  w.setScale(0.8);
  expect(width() * 18 * 0.8).toBeGreaterThanOrEqual(7);
  expect([...w.node.querySelectorAll('marker')].every((m) => m.getAttribute('markerHeight') === String(width()))).toBe(true);
  w.setScale(1);
  expect(width() * 18).toBeGreaterThanOrEqual(7);
  w.setScale(3);
  expect(width()).toBe(WIRE_HEAD);
  // Teto: nunca mais de 0,6 célula; escalas inválidas não mexem.
  w.setScale(0.1);
  expect(width()).toBe(0.6);
  w.setScale(0);
  expect(width()).toBe(0.6);
});
