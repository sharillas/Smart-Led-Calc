import { expect, test } from 'vitest';
import { compute } from '../src/core/compute';
import type { ProjectInput } from '../src/core/types';
import { assertScreens, normalizeProjectInput, roundHalf } from '../src/core/validate';
import { getCatalog } from '../src/data/catalog';

const catalog = getCatalog();

const base = (screens: ProjectInput['screens']): ProjectInput => ({
  brandId: 'reto', controllerId: 'mctrl4k', mount: 'chao', redundancy: 'none', gapM: 0.5, screens,
});

test('roundHalf arredonda ao múltiplo de 0,5 mais próximo', () => {
  expect(roundHalf(5.3)).toBe(5.5);
  expect(roundHalf(5.2)).toBe(5);
  expect(roundHalf(4.75)).toBe(5);
  expect(roundHalf(3)).toBe(3);
});

test('assertScreens aceita múltiplos de 0,5 positivos', () => {
  expect(() => assertScreens([{ wM: 5, hM: 3 }, { wM: 0.5, hM: 4.5 }])).not.toThrow();
});

test.each([
  ['zero', { wM: 0, hM: 3 }],
  ['negativo', { wM: 5, hM: -1 }],
  ['NaN', { wM: NaN, hM: 3 }],
  ['infinito', { wM: Infinity, hM: 3 }],
  ['não arredondado', { wM: 5.3, hM: 3 }],
])('assertScreens lança RangeError: %s', (_n, s) => {
  expect(() => assertScreens([s])).toThrow(RangeError);
  expect(() => assertScreens([s])).toThrow('medida inválida');
});

test('normalizeProjectInput arredonda 5.3 → 5.5 e passa', () => {
  const p = normalizeProjectInput(base([{ wM: 5.3, hM: 2.8 }]));
  expect(p.screens).toEqual([{ wM: 5.5, hM: 3 }]);
  expect(() => assertScreens(p.screens)).not.toThrow();
});

test('normalizeProjectInput lança para medidas que arredondam a 0', () => {
  expect(() => normalizeProjectInput(base([{ wM: 0.2, hM: 3 }]))).toThrow(RangeError);
});

test('compute valida as medidas', () => {
  expect(() => compute(base([{ wM: 5.3, hM: 3 }]), catalog)).toThrow(RangeError);
  expect(() => compute(base([{ wM: 5, hM: 0 }]), catalog)).toThrow(RangeError);
  expect(compute(base([{ wM: 5, hM: 3 }]), catalog).tt).toBe(60);
});
