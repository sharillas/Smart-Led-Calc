import { expect, test } from 'vitest';
import { circuitSizes, circuitTiles } from '../src/core/circuits';

test.each([[6, 12], [8, 16], [9, 18], [10, 20], [16, 32], [17, 34], [1, 16], [3, 15]])('th %p → %p tiles/circuito', (th, n) => expect(circuitTiles(th, 16)).toBe(n));

test('tamanhos', () => {
  expect(circuitSizes(60, 12)).toEqual([12, 12, 12, 12, 12]);
  expect(circuitSizes(28, 16)).toEqual([16, 12]);
  expect(circuitSizes(1, 16)).toEqual([1]);
});
