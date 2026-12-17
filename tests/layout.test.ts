import { expect, test } from 'vitest';
import { countJumps, detectScreens, layoutToScreens, normalizeLayout, routeScreen, serpentineOrder, toggleCell } from '../src/core/layout';
import type { Layout } from '../src/core/types';

const L = (cells: number[], maxPort = 16): Layout => ({ cols: 24, rows: 12, cells, maxPort, pack: 'h' });
const rect = (r0: number, r1: number, c0: number, c1: number) => { const out: number[] = []; for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) out.push(r * 24 + c); return out; };
// Forma do artboard: L (3×12 em cima + perna 6×4) + pilar 8×2 separado
const LSHAPE = [...rect(2, 5, 2, 14), ...rect(5, 11, 2, 6)], PILLAR = rect(3, 11, 18, 20);

test('detectScreens: L e pilar são 2 ecrãs, ordenados por coluna', () => {
  const s = detectScreens(L([...PILLAR, ...LSHAPE]));
  expect(s.map((x) => x.tt)).toEqual([60, 16]);
  expect(s[0]).toMatchObject({ minRow: 2, maxRow: 10, minCol: 2, maxCol: 13, tw: 12, th: 9 });
  expect(s[0]!.mask.filter(Boolean).length).toBe(60);
  expect(s[0]!.mask[0]).toBe(true);      // (row 2, col 2)
  expect(s[0]!.mask[3 * 12 + 11]).toBe(false); // (row 5, col 13) vazio
});
test('detectScreens: diagonal não liga; uma ponte liga', () => {
  expect(detectScreens(L([0, 25])).length).toBe(2);
  expect(detectScreens(L([0, 1, 25])).length).toBe(1);
});
test('serpentineOrder num 3×2 (tw 3, th 2) e routeScreen por 4', () => {
  const [s] = detectScreens(L(rect(0, 2, 0, 3)));
  expect(serpentineOrder(s!)).toEqual([{ row: 1, col: 0 }, { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 1 }, { row: 1, col: 2 }, { row: 0, col: 2 }]);
  expect(routeScreen(s!, 4).map((c) => c.length)).toEqual([4, 2]);
});
test('routeScreen salta células vazias do L e respeita maxPort 16', () => {
  const [s] = detectScreens(L(LSHAPE));
  const circuits = routeScreen(s!, 16);
  expect(circuits.map((c) => c.length)).toEqual([16, 16, 16, 12]);
  expect(circuits.flat().length).toBe(60);
  // primeira coluna da caixa (col 0) tem 9 tiles, de baixo (row 8) para cima (row 0)
  expect(circuits[0]!.slice(0, 9).map((p) => p.row)).toEqual([8, 7, 6, 5, 4, 3, 2, 1, 0]);
});
test('countJumps: o L tem 1 salto; o pilar e os retângulos não têm nenhum', () => {
  // L na caixa 12 × 9: colunas 0–3 têm 9 tiles (linhas 0–8), colunas 4–11 têm 3 (linhas 0–2).
  // Serpentina: col 0 sobe (fim na linha 0), col 1 desce (fim na 8), col 2 sobe (fim na 0), col 3 desce
  // (fim na linha 8, ordem 36.ª); col 4 sobe e começa na linha 2 (37.ª) → (8,3)→(2,4) não são vizinhos: 1 salto.
  // Daí em diante as colunas de 3 tiles encadeiam (0→0, 2→2…). Os tiles 36 e 37 caem ambos no 3.º circuito
  // (33–48 com 16 por porta), logo o salto fica dentro de um circuito: countJumps = 1.
  const [l] = detectScreens(L(LSHAPE));
  const lPath = routeScreen(l!, 16);
  // No 3.º circuito: 4 tiles da coluna 3 (33.º–36.º) e depois a coluna 4.
  expect(lPath[2]!.findIndex((p) => p.col === 4)).toBe(4);
  expect(lPath[2]![3]).toEqual({ row: 8, col: 3 });
  expect(lPath[2]![4]).toEqual({ row: 2, col: 4 });
  expect(countJumps(lPath)).toBe(1);
  // Com 4 por porta o salto cai entre circuitos (36.º é o último do 9.º circuito): 0 saltos.
  expect(countJumps(routeScreen(l!, 4))).toBe(0);
  const [p] = detectScreens(L(PILLAR));
  expect(countJumps(routeScreen(p!, 16))).toBe(0);
  const [r] = detectScreens(L(rect(0, 6, 0, 10)));
  expect(countJumps(routeScreen(r!, 16))).toBe(0);
  expect(countJumps([[{ row: 0, col: 0 }, { row: 1, col: 1 }]])).toBe(1); // diagonal conta
  expect(countJumps([])).toBe(0);
});

test('layoutToScreens devolve caixas envolventes em metros', () => {
  expect(layoutToScreens(L([...LSHAPE, ...PILLAR]))).toEqual([{ wM: 6, hM: 4.5 }, { wM: 1, hM: 4 }]);
});
test('normalizeLayout valida e ordena', () => {
  expect(normalizeLayout({ cols: 24, rows: 12, cells: [5, 1, 1], maxPort: 16, pack: 'h' }).cells).toEqual([1, 5]);
  expect(() => normalizeLayout({ cols: 24, rows: 12, cells: [288], maxPort: 16, pack: 'h' })).toThrow(RangeError);
  expect(() => normalizeLayout({ cols: 24, rows: 12, cells: [], maxPort: 3, pack: 'h' })).toThrow(RangeError);
  expect(() => normalizeLayout({ cols: 20, rows: 12, cells: [], maxPort: 16, pack: 'h' })).toThrow(RangeError);
});
test('toggleCell é imutável', () => { const a = L([1]); const b = toggleCell(a, 2, true); expect(a.cells).toEqual([1]); expect(b.cells).toEqual([1, 2]); expect(toggleCell(b, 1, false).cells).toEqual([2]); });
