import { expect, test } from 'vitest';
import { metersToTiles, tilesFor } from '../src/core/tiles';

const tile = { sizeMm: 500, pxPerTile: 192, weightKg: 9 };

test('5×3', () =>
  expect(tilesFor(5, 3, tile)).toEqual({ tw: 10, th: 6, tt: 60, pxW: 1920, pxH: 1152, areaM2: 15, weightKg: 540 }));

test.each([[5.3, 11], [2.49, 5], [0.3, 1], [0.1 + 0.2, 1], [4.5, 9], [5.0000000001, 10], [0, 1]])('metros %p → %p tiles', (m, t) =>
  expect(metersToTiles(m)).toBe(t));
