import { expect, test } from 'vitest';
import { ratioInfo } from '../src/core/ratio';
import { getCatalog } from '../src/data/catalog';

const rules = getCatalog().rules;

test.each([[5, 3, '169'], [4.98, 3, '169'], [5.64, 3, '169'], [5.67, 3, 'custom'], [4, 3, '43'], [4.35, 3, 'custom'], [3.6, 3, '43'], [3.59, 3, 'custom']])(
  '%p×%p → %p',
  (w, h, mode) => expect(ratioInfo(w, h, rules).mode).toBe(mode),
);

test('custom: mais perto', () => {
  expect(ratioInfo(3, 3, rules)).toMatchObject({ mode: 'custom', nearest: '43', exactWidthM: 4 });
  expect(ratioInfo(9, 3, rules)).toMatchObject({ mode: 'custom', nearest: '169', exactWidthM: 5.5 });
  expect(ratioInfo(4.65, 3, rules).nearest).toBe('169'); // 1,55: centro 16:9 (1,77) a 0,22; centro 4:3 (1,325) a 0,225
});
