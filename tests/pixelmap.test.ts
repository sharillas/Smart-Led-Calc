import { expect, test } from 'vitest';
import { compute } from '../src/core/compute';
import { computeLayout } from '../src/core/layout-compute';
import { pixelMap, pixelMapText } from '../src/core/pixelmap';
import type { Layout, ProjectInput } from '../src/core/types';
import { defaultController, getCatalog } from '../src/data/catalog';

const cat = getCatalog();
const L = (cells: number[], maxPort = 16): Layout => ({ cols: 24, rows: 12, cells, maxPort, pack: 'h' });
const rect = (r0: number, r1: number, c0: number, c1: number) => { const out: number[] = []; for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) out.push(r * 24 + c); return out; };
// Nota: o pilar tem 2 × 8 tiles (16); o brief dizia 1 × 8 / 2496 px, incoerente com 16 tiles.
const LSHAPE = [...rect(2, 5, 2, 14), ...rect(5, 11, 2, 6)], PILLAR = rect(3, 11, 18, 20);

const input: ProjectInput = { brandId: 'reto', controllerId: defaultController(cat).id, mount: 'chao', redundancy: 'none', gapM: 0.5, screens: [] };
const r = computeLayout({ ...input, layout: L([...LSHAPE, ...PILLAR]) }, cat);
/** Golden `composite-ports` da v1.6.0. */
const composite: ProjectInput = { ...input, redundancy: 'ports', screens: [{ wM: 1, hM: 3 }, { wM: 2, hM: 4 }, { wM: 8, hM: 4.5 }, { wM: 2, hM: 4 }, { wM: 1, hM: 3 }] };

test('horizontal encosta E2 a seguir a E1', () => { const pm = pixelMap(r, 'h'); expect(pm).toMatchObject({ wTiles: 14, hTiles: 9, wPx: 2688, hPx: 1728 }); expect(pm.screens[1]).toMatchObject({ x: 2304, y: 0, w: 384, h: 1536 }); expect(pm.screens[0]!.mask.filter(Boolean).length).toBe(60); });
test('vertical empilha', () => { const pm = pixelMap(r, 'v'); expect(pm).toMatchObject({ wTiles: 12, hTiles: 17, wPx: 2304, hPx: 3264 }); expect(pm.screens[1]).toMatchObject({ x: 0, y: 1728 }); });
test('texto para media server', () => { expect(pixelMapText(pixelMap(r, 'h')).split('\n')).toEqual(['Smart Led Calc · pixel map (Horizontal) · canvas 2688 × 1728 px', 'E1 · x 0 · y 0 · 2304 × 1728 px · 12 × 9 tiles · 60 tiles', 'E2 · x 2304 · y 0 · 384 × 1536 px · 2 × 8 tiles · 16 tiles']); });
test('pixelMap de um projeto retangular normal (sem layout) tem máscara toda a true', () => { const pm = pixelMap(compute(composite, cat), 'h'); expect(pm.screens.every((s) => s.mask.every(Boolean))).toBe(true); });

// Extra
test('texto vertical e nomes/colunas por ecrã', () => {
  const pm = pixelMap(r, 'v');
  expect(pixelMapText(pm).split('\n')[0]).toBe('Smart Led Calc · pixel map (Vertical) · canvas 2304 × 3264 px');
  expect(pm.screens.map((s) => [s.name, s.cols, s.rows, s.tt])).toEqual([['E1', 12, 9, 60], ['E2', 2, 8, 16]]);
  expect(pm.pack).toBe('v');
});
test('pixelPerTile configurável e projeto vazio', () => {
  expect(pixelMap(r, 'h', 100)).toMatchObject({ wPx: 1400, hPx: 900 });
  const empty = computeLayout({ ...input, layout: L([]) }, cat);
  expect(pixelMap(empty, 'h')).toMatchObject({ wTiles: 0, hTiles: 0, wPx: 0, hPx: 0, screens: [] });
});
