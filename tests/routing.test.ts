import { expect, test } from 'vitest';
import { compute, computeScreen } from '../src/core/compute';
import { tileCircuitMap, wiringOrder } from '../src/core/routing';
import { getCatalog } from '../src/data/catalog';

const catalog = getCatalog();

test('wiringOrder(2,3): coluna par de baixo para cima, ímpar de cima para baixo', () => {
  expect(wiringOrder(2, 3)).toEqual([
    { row: 2, col: 0 }, { row: 1, col: 0 }, { row: 0, col: 0 },
    { row: 0, col: 1 }, { row: 1, col: 1 }, { row: 2, col: 1 },
  ]);
});

test('tileCircuitMap 10×6 Reto: 5 circuitos de 12 tiles', () => {
  const s = computeScreen(5, 3, 'reto', catalog).screens[0]!;
  expect(s.circuitSizes).toEqual([12, 12, 12, 12, 12]);
  const m = tileCircuitMap(s);
  expect(m).toHaveLength(60);
  const at = (row: number, col: number) => m[row * s.tw + col]!;
  // Início do circuito 0: fundo da coluna 0.
  expect(at(5, 0)).toEqual({ circuit: 0, index: 0, isStart: true, isEnd: false });
  // A coluna 1 desce de cima: topo = 7.º tile, fundo = último (12.º) do circuito 0.
  expect(at(0, 1)).toEqual({ circuit: 0, index: 6, isStart: false, isEnd: false });
  expect(at(5, 1)).toEqual({ circuit: 0, index: 11, isStart: false, isEnd: true });
  // Circuito 1 recomeça no fundo da coluna 2.
  expect(at(5, 2)).toEqual({ circuit: 1, index: 0, isStart: true, isEnd: false });
  expect(at(5, 9)).toEqual({ circuit: 4, index: 11, isStart: false, isEnd: true });
  for (let k = 0; k < 5; k++) expect(m.filter((t) => t.circuit === k)).toHaveLength(12);
});

test('tileCircuitMap com último circuito mais curto (resto)', () => {
  // 0,5 × 0,5 m → 1×1 tile, 1 circuito de 1: início e fim.
  const one = computeScreen(0.5, 0.5, 'reto', catalog).screens[0]!;
  expect(tileCircuitMap(one)).toEqual([{ circuit: 0, index: 0, isStart: true, isEnd: true }]);
  // 7 × 1 m → 14×2 tiles; circuitos conforme circuitSizes; todos os tiles cobertos.
  const r = compute(
    { brandId: 'reto', controllerId: 'mctrl4k', mount: 'chao', redundancy: 'none', gapM: 0.5, screens: [{ wM: 7, hM: 1 }] },
    catalog,
  ).screens[0]!;
  const m = tileCircuitMap(r);
  expect(m).toHaveLength(r.tt);
  r.circuitSizes.forEach((n, k) => {
    const tiles = m.filter((t) => t.circuit === k);
    expect(tiles).toHaveLength(n);
    expect(tiles.filter((t) => t.isStart)).toHaveLength(1);
    expect(tiles.filter((t) => t.isEnd)).toHaveLength(1);
  });
});
