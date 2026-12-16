import { expect, test } from 'vitest';
import { computeScreen } from '../src/core/compute';
import { getCatalog } from '../src/data/catalog';

const c = getCatalog();

test('5×3 Reto: ficha 32 A trifásica, 1 MCTRL, em stock, 16:9', () => {
  const r = computeScreen(5, 3, 'reto', c);
  expect(r.plug.label).toBe('1× ficha 32 A trifásica');
  expect(r.controller.unitsMain).toBe(1);
  expect(r.controller.ctrl.id).toBe('mctrl4k');
  expect(r.stock.ok).toBe(true);
  expect(r.ratio.mode).toBe('169');
  expect(r.tt).toBe(60);
  expect(r.weightKg).toBe(540);
});

test('stock exatamente igual aos tiles (440 Reto): tudo em stock', () => {
  const r = computeScreen(22, 5, 'reto', c);
  expect(r.tt).toBe(440);
  expect(r.stock.ok).toBe(true);
  expect(r.stock.missing).toBe(0);
});

test('484 tiles Reto: faltam 44', () => {
  const r = computeScreen(22, 5.5, 'reto', c);
  expect(r.tt).toBe(484);
  expect(r.stock.ok).toBe(false);
  expect(r.stock.missing).toBe(44);
});

test('441 tiles: falta 1', () => {
  const r = computeScreen(24.5, 4.5, 'reto', c);
  expect(r.tt).toBe(441);
  expect(r.stock.missing).toBe(1);
});

test('1×1 Unillumin: ficha monofásica', () => {
  expect(computeScreen(1, 1, 'uni', c).plug.kind).toBe('mono');
});
