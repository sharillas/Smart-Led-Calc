import { expect, test } from 'vitest';
import { wiringOrder } from '../src/core/routing';
import { detectScreens, isAdjacent, layoutToScreens, normalizeLayout, pruneManual, routeScreen, serpentineOrder, toggleCell } from '../src/core/layout';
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
test('routeScreen salta células vazias do L, respeita maxPort 16 e corta o circuito no salto', () => {
  // L na caixa 12 × 9: colunas 0–3 têm 9 tiles (linhas 0–8), colunas 4–11 têm 3 (linhas 0–2).
  // Serpentina: col 0 sobe (fim na linha 0), col 1 desce (fim na 8), col 2 sobe (fim na 0), col 3 desce
  // (fim na linha 8, 36.º tile); col 4 sobe e começa na linha 2 (37.º) → (8,3)→(2,4) não são vizinhos.
  // Entre tiles só há links de 70 cm: o salto fecha o circuito. 36 = 16+16+4; 24 = 16+8.
  const [s] = detectScreens(L(LSHAPE));
  const circuits = routeScreen(s!, 16);
  expect(circuits.map((c) => c.length)).toEqual([16, 16, 4, 16, 8]);
  expect(circuits.flat().length).toBe(60);
  // primeira coluna da caixa (col 0) tem 9 tiles, de baixo (row 8) para cima (row 0)
  expect(circuits[0]!.slice(0, 9).map((p) => p.row)).toEqual([8, 7, 6, 5, 4, 3, 2, 1, 0]);
  expect(circuits[2]![3]).toEqual({ row: 8, col: 3 });
  expect(circuits[3]![0]).toEqual({ row: 2, col: 4 });
  // Nenhum circuito tem tiles consecutivos não adjacentes.
  for (const c of circuits) for (let i = 1; i < c.length; i++) expect(isAdjacent(c[i - 1]!, c[i]!)).toBe(true);
});
test('routeScreen no L com 8 e 4 por porta: 36 = 8×4+4 e 24 = 8×3; 36 = 4×9 e 24 = 4×6', () => {
  const [s] = detectScreens(L(LSHAPE));
  expect(routeScreen(s!, 8).map((c) => c.length)).toEqual([8, 8, 8, 8, 4, 8, 8, 8]);
  expect(routeScreen(s!, 4).map((c) => c.length)).toEqual(new Array(15).fill(4));
});
test('routeScreen: o pilar e os retângulos nunca cortam fora do maxPort', () => {
  const [p] = detectScreens(L(PILLAR));
  expect(routeScreen(p!, 16).map((c) => c.length)).toEqual([16]);
  const [r] = detectScreens(L(rect(0, 3, 0, 5))); // 5 × 3 = 15 tiles
  expect(routeScreen(r!, 4).map((c) => c.length)).toEqual([4, 4, 4, 3]);
  expect(routeScreen(r!, 16).map((c) => c.length)).toEqual([15]);
  const [big] = detectScreens(L(rect(0, 6, 0, 10)));
  expect(routeScreen(big!, 16).map((c) => c.length)).toEqual([16, 16, 16, 12]);
});
test('isAdjacent: só 4-vizinhança', () => {
  expect(isAdjacent({ row: 0, col: 0 }, { row: 0, col: 1 })).toBe(true);
  expect(isAdjacent({ row: 0, col: 0 }, { row: 1, col: 1 })).toBe(false);
  expect(isAdjacent({ row: 8, col: 3 }, { row: 2, col: 4 })).toBe(false);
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

test('serpentina por coluna: retangulo 5x3 igual a wiringOrder', () => {
  const [s] = detectScreens(L(rect(0, 3, 0, 5)));
  expect(serpentineOrder(s!)).toEqual(wiringOrder(5, 3));
});
// U: dois bracos 6x2 ligados por baixo por 2 filas (32 tiles)
const USHAPE = [...rect(0, 6, 0, 2), ...rect(4, 6, 2, 6), ...rect(0, 6, 6, 8)];
test('U: o circuito segue continuo pela ponte e so corta pelo maxPort', () => {
  const [s] = detectScreens(L(USHAPE));
  expect(s!.tt).toBe(32);
  const order = serpentineOrder(s!);
  for (let i = 1; i < order.length; i++) expect(isAdjacent(order[i - 1]!, order[i]!)).toBe(true);
  expect(routeScreen(s!, 16).map((c) => c.length)).toEqual([16, 16]);
  expect(routeScreen(s!, 10).map((c) => c.length)).toEqual([10, 10, 10, 2]);
  for (const mp of [4, 8, 16]) {
    const cs = routeScreen(s!, mp);
    expect(cs.length).toBe(Math.ceil(32 / mp));
    for (const c of cs) for (let i = 1; i < c.length; i++) expect(isAdjacent(c[i - 1]!, c[i]!)).toBe(true);
  }
});
test('toggleCell fora de [0, 288) lanca RangeError', () => {
  expect(() => toggleCell(L([]), 288, true)).toThrow(RangeError);
  expect(() => toggleCell(L([]), -1, true)).toThrow(RangeError);
  expect(() => toggleCell(L([]), 1.5, true)).toThrow(RangeError);
  expect(toggleCell(L([]), 287, true).cells).toEqual([287]);
});

// ---- Ligações manuais (ferramenta Ligar)
const LM = (cells: number[], manual?: number[][], maxPort = 16): Layout => ({ ...L(cells, maxPort), ...(manual ? { manual } : {}) });

test('pruneManual: corta em maxPort, em saltos e remove células apagadas', () => {
  expect(pruneManual(LM([0, 1, 2, 3], [[0, 1, 2, 3]], 2))).toEqual([[0, 1], [2, 3]]);
  expect(pruneManual(LM([0, 1, 5], [[0, 1, 5]]))).toEqual([[0, 1], [5]]);
  expect(pruneManual(LM([0, 1], [[0, 1, 5]]))).toEqual([[0, 1]]);
  expect(pruneManual(LM([0], [[9]]))).toBeUndefined();
  expect(pruneManual(L([0, 1]))).toBeUndefined();
  expect(pruneManual(LM([0, 1, 3], [[0, 1, 2, 3]]))).toEqual([[0, 1], [3]]);
  expect(pruneManual(LM([0, 1], [[], [0, 1]]))).toEqual([[0, 1]]);
});

test('normalizeLayout: manual válido é saneado; duplicados e fora de gama rejeitados; sem manual não há chave', () => {
  const base = { cols: 24, rows: 12, cells: [0, 1, 2, 5], maxPort: 16, pack: 'h' };
  expect(normalizeLayout({ ...base, manual: [[2, 1], [0]] }).manual).toEqual([[2, 1], [0]]);
  expect(normalizeLayout({ ...base, manual: [[0, 1, 5]] }).manual).toEqual([[0, 1], [5]]);
  expect(() => normalizeLayout({ ...base, manual: [[0], [0]] })).toThrow(RangeError);
  expect(() => normalizeLayout({ ...base, manual: [[300]] })).toThrow('Layout inválido');
  expect(() => normalizeLayout({ ...base, manual: [[7]] })).toThrow(RangeError);
  expect(() => normalizeLayout({ ...base, manual: 'x' })).toThrow(RangeError);
  expect(() => normalizeLayout({ ...base, manual: [[1.5]] })).toThrow(RangeError);
  expect('manual' in normalizeLayout(base)).toBe(false);
  expect('manual' in normalizeLayout({ ...base, manual: [] })).toBe(false);
  expect('manual' in normalizeLayout({ ...base, manual: [[]] })).toBe(false);
  expect(() => normalizeLayout({ ...base, manual: [[9]] })).toThrow(RangeError);
});

test('routeScreen com manual: circuitos pela ordem dada, em posições relativas à caixa', () => {
  const l = LM([0, 1, 24, 25], [[25, 24, 0, 1]]);
  const [s] = detectScreens(l);
  expect(routeScreen(s!, 16, l.manual)).toEqual([[{ row: 1, col: 1 }, { row: 1, col: 0 }, { row: 0, col: 0 }, { row: 0, col: 1 }]]);
  expect(routeScreen(s!, 16, [[0, 1]])).toEqual([[{ row: 0, col: 0 }, { row: 0, col: 1 }]]);
  // Sem manual continua a serpentina.
  expect(routeScreen(s!, 16)).toEqual(routeScreen(s!, 16, undefined));
});

test('routeScreen com manual: cada circuito cai no ecrã do seu primeiro tile', () => {
  const l = LM([0, 1, 10, 11], [[11, 10], [0, 1]]);
  const [a, b] = detectScreens(l);
  expect(routeScreen(a!, 16, l.manual)).toEqual([[{ row: 0, col: 0 }, { row: 0, col: 1 }]]);
  expect(routeScreen(b!, 16, l.manual)).toEqual([[{ row: 0, col: 1 }, { row: 0, col: 0 }]]);
});
