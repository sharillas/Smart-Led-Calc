import { expect, test } from 'vitest';
import { assignPhases, plugFor } from '../src/core/electrical';
import { getCatalog } from '../src/data/catalog';

const rules = getCatalog().rules;

test('5×3 reto: fases cíclicas', () => {
  const r = assignPhases([12, 12, 12, 12, 12], 210, 230);
  expect(r.phases).toEqual([0, 0, 1, 1, 2]);
  expect(r.loads.map(x => +x.toFixed(2))).toEqual([21.91, 21.91, 10.96]);
  expect(+r.totalA.toFixed(2)).toBe(54.78);
  expect(r.over16).toBe(false);
});

test('18 tiles por circuito passa 16 A', () => expect(assignPhases([18], 210, 230).over16).toBe(true));

test.each([
  [16, 16, 'mono', 16, '1× ficha 16 A monofásica'],
  [16.01, 8, 'tri', 16, '1× ficha 16 A trifásica'],
  [16.01, 16.01, 'tri', 32, '1× ficha 32 A trifásica'],
  [54.78, 21.91, 'tri', 32, '1× ficha 32 A trifásica'],
  [54.78, 32, 'tri', 32, '1× ficha 32 A trifásica'],
  [200, 63.01, 'tri', 125, '1× ficha 125 A trifásica'],
  [400, 125.1, 'split', null, 'Mais de 125 A por fase'],
])('ficha %p/%p', (tot, max, kind, rating, label) => expect(plugFor(tot, max, 5, rules)).toMatchObject({ kind, ratingA: rating, label }));

test('sub-linhas', () => {
  expect(plugFor(12.3, 12.3, 1, rules).sub).toBe('12,3 A total · 230 V · 1 circuito');
  expect(plugFor(54.78, 21.91, 5, rules).sub).toBe('21,9 A por fase · 230 V · 5 circuitos');
  expect(plugFor(400, 130.2, 20, rules).sub).toBe('dividir em 2 quadros · 130,2 A por fase');
});
