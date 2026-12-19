import { expect, test } from 'vitest';
import { cellAt, clampView, fitAll, fitView, isFit, panBy, pinch, zoomAt } from '../src/ui/draw/viewport';

const CELL = 18;
const VW = 390;
const VH = 195;
const fit = fitAll(VW, VH, CELL);

test('fitView com mesa vazia: 390x195, cell 18 -> s = 390/432, x = 0, y centrado', () => {
  const v = fitView([], VW, VH, CELL);
  expect(v.s).toBeCloseTo(390 / 432, 6);
  expect(v.x).toBeCloseTo(0, 6);
  expect(v.y).toBeCloseTo((VH - 12 * CELL * v.s) / 2, 6);
  expect(v).toEqual(fit);
});

test('fitView com caixa 4x2 (+ margem) chega ao tecto 4 e fica centrada', () => {
  const cells = [24 * 5 + 10, 24 * 5 + 11, 24 * 5 + 12, 24 * 5 + 13, 24 * 6 + 10, 24 * 6 + 11, 24 * 6 + 12, 24 * 6 + 13];
  // Caixa com margem: 6 x 4 celulas (colunas 9..14, linhas 4..7); centro em (12, 6) celulas.
  // Em 390x195 a altura limita (195 / 72); o tecto 4 so se atinge num viewport maior.
  const small = fitView(cells, VW, VH, CELL);
  expect(small.s).toBeCloseTo(195 / 72, 9);
  expect(small.x + 12 * CELL * small.s).toBeCloseTo(VW / 2, 6);
  expect(small.y + 6 * CELL * small.s).toBeCloseTo(VH / 2, 6);
  const v = fitView(cells, 800, 600, CELL);
  expect(v.s).toBe(4);
  expect(v.x + 12 * CELL * v.s).toBeCloseTo(400, 6);
  expect(v.y + 6 * CELL * v.s).toBeCloseTo(300, 6);
});

test('fitView nunca fica abaixo do enquadramento total', () => {
  const v = fitView([0, 24 * 11 + 23], VW, VH, CELL);
  expect(v.s).toBeGreaterThanOrEqual(fit.s);
});

test('clampView: s entre fit e 4, e prende x,y', () => {
  expect(clampView({ s: 0.1, x: 50, y: 50 }, VW, VH, CELL, fit.s).s).toBeCloseTo(fit.s, 9);
  expect(clampView({ s: 9, x: 0, y: 0 }, VW, VH, CELL, fit.s).s).toBe(4);
  const c = clampView({ s: 2, x: 100, y: 100 }, VW, VH, CELL, fit.s);
  expect(c.x).toBe(0);
  expect(c.y).toBe(0);
  const d = clampView({ s: 2, x: -9999, y: -9999 }, VW, VH, CELL, fit.s);
  expect(d.x).toBeCloseTo(VW - 24 * CELL * 2, 6);
  expect(d.y).toBeCloseTo(VH - 12 * CELL * 2, 6);
  // Mesa mais pequena que o viewport: centrada.
  const e = clampView({ s: fit.s, x: 30, y: 30 }, VW, VH, CELL, fit.s);
  expect(e.x).toBeCloseTo((VW - 24 * CELL * fit.s) / 2, 6);
  expect(e.y).toBeCloseTo((VH - 12 * CELL * fit.s) / 2, 6);
});

test('zoomAt mantem a celula sob o ponto', () => {
  const v0 = clampView({ s: 2, x: -100, y: -30 }, VW, VH, CELL, fit.s);
  const px = 200;
  const py = 90;
  const before = cellAt(v0, px, py, CELL);
  const v1 = zoomAt(v0, 1.5, px, py, VW, VH, CELL, fit.s);
  expect(v1.s).toBeCloseTo(3, 9);
  expect(cellAt(v1, px, py, CELL)).toBe(before);
  const v2 = zoomAt(v1, 0.5, px, py, VW, VH, CELL, fit.s);
  expect(cellAt(v2, px, py, CELL)).toBe(before);
  expect(zoomAt(v0, 100, px, py, VW, VH, CELL, fit.s).s).toBe(4);
  expect(zoomAt(v0, 0.0001, px, py, VW, VH, CELL, fit.s).s).toBeCloseTo(fit.s, 9);
});

test('panBy desloca e prende', () => {
  const v0 = clampView({ s: 2, x: -100, y: -30 }, VW, VH, CELL, fit.s);
  const v1 = panBy(v0, 20, 10, VW, VH, CELL, fit.s);
  expect(v1.x).toBeCloseTo(-80, 9);
  expect(v1.y).toBeCloseTo(-20, 9);
  expect(panBy(v0, 1e6, 1e6, VW, VH, CELL, fit.s)).toEqual({ s: 2, x: 0, y: 0 });
  const far = panBy(v0, -1e6, -1e6, VW, VH, CELL, fit.s);
  expect(far.x).toBeCloseTo(VW - 24 * CELL * 2, 6);
  expect(far.y).toBeCloseTo(VH - 12 * CELL * 2, 6);
});

test('pinch: dedos a afastarem-se para o dobro dobram s (ate ao tecto)', () => {
  const v0 = clampView({ s: 1, x: -50, y: -10 }, VW, VH, CELL, fit.s);
  const a0 = { x: 150, y: 100 };
  const b0 = { x: 250, y: 100 };
  const a1 = { x: 100, y: 100 };
  const b1 = { x: 300, y: 100 };
  const v1 = pinch(v0, a0, b0, a1, b1, VW, VH, CELL, fit.s);
  expect(v1.s).toBeCloseTo(2, 9);
  // O ponto medio manteve-se: a celula sob (200,100) e a mesma.
  expect(cellAt(v1, 200, 100, CELL)).toBe(cellAt(v0, 200, 100, CELL));
  const big = pinch(v0, a0, b0, { x: 0, y: 100 }, { x: 390, y: 100 }, VW, VH, CELL, fit.s);
  expect(big.s).toBeCloseTo(3.9, 9);
  const cap = pinch(v0, a0, { x: 160, y: 100 }, { x: 0, y: 100 }, { x: 390, y: 100 }, VW, VH, CELL, fit.s);
  expect(cap.s).toBe(4);
});

test('pinch: translacao pelo ponto medio e distancia 0 sem escala', () => {
  const v0 = clampView({ s: 2, x: -100, y: -50 }, VW, VH, CELL, fit.s);
  const a = { x: 100, y: 80 };
  const b = { x: 160, y: 80 };
  const moved = pinch(v0, a, b, { x: 110, y: 90 }, { x: 170, y: 90 }, VW, VH, CELL, fit.s);
  expect(moved.s).toBeCloseTo(2, 9);
  expect(moved.x).toBeCloseTo(-90, 9);
  expect(moved.y).toBeCloseTo(-40, 9);
  const zero = pinch(v0, { x: 50, y: 50 }, { x: 50, y: 50 }, { x: 60, y: 60 }, { x: 90, y: 90 }, VW, VH, CELL, fit.s);
  expect(zero.s).toBeCloseTo(2, 9);
});

test('cellAt: indice da celula e -1 fora da mesa', () => {
  const v = { s: 2, x: 10, y: 20 };
  expect(cellAt(v, 10 + 1, 20 + 1, CELL)).toBe(0);
  expect(cellAt(v, 10 + 2 * CELL * 5 + 1, 20 + 2 * CELL * 3 + 1, CELL)).toBe(3 * 24 + 5);
  expect(cellAt(v, 9, 30, CELL)).toBe(-1);
  expect(cellAt(v, 20, 19, CELL)).toBe(-1);
  expect(cellAt(v, 10 + 24 * CELL * 2 + 1, 30, CELL)).toBe(-1);
  expect(cellAt(v, 20, 20 + 12 * CELL * 2 + 1, CELL)).toBe(-1);
});

test('cellAt: bordas exatas e entradas degeneradas', () => {
  const v = { s: 2, x: 10, y: 20 };
  expect(cellAt(v, 10, 20, CELL)).toBe(0);
  expect(cellAt(v, 10 + 24 * CELL * 2 - 0.001, 20 + 12 * CELL * 2 - 0.001, CELL)).toBe(287);
  expect(cellAt(v, 10 + 24 * CELL * 2, 30, CELL)).toBe(-1);
  expect(cellAt(v, 30, 20 + 12 * CELL * 2, CELL)).toBe(-1);
  expect(cellAt({ s: 0, x: 0, y: 0 }, 5, 5, CELL)).toBe(-1);
  expect(cellAt(v, Number.NaN, 30, CELL)).toBe(-1);
});

test('fitAll com viewport sem tamanho: s minimo seguro, nunca 0', () => {
  expect(fitAll(0, 0, CELL).s).toBeGreaterThan(0);
  expect(fitAll(0, 195, CELL).s).toBeGreaterThan(0);
});

test('zoomAt e pinch: o ponto da mesa sob o cursor mantem-se (1e-9)', () => {
  const v0 = clampView({ s: 2, x: -100, y: -30 }, VW, VH, CELL, fit.s);
  const v1 = zoomAt(v0, 1.37, 200, 90, VW, VH, CELL, fit.s);
  expect((200 - v1.x) / v1.s).toBeCloseTo((200 - v0.x) / v0.s, 9);
  expect((90 - v1.y) / v1.s).toBeCloseTo((90 - v0.y) / v0.s, 9);
  const p = pinch(v0, { x: 150, y: 100 }, { x: 250, y: 100 }, { x: 130, y: 100 }, { x: 270, y: 100 }, VW, VH, CELL, fit.s);
  expect((200 - p.x) / p.s).toBeCloseTo((200 - v0.x) / v0.s, 9);
  expect((100 - p.y) / p.s).toBeCloseTo((100 - v0.y) / v0.s, 9);
});

test('isFit compara s com tolerancia 1e-3', () => {
  expect(isFit({ s: fit.s + 0.0005, x: 0, y: 0 }, fit)).toBe(true);
  expect(isFit({ s: fit.s + 0.01, x: 0, y: 0 }, fit)).toBe(false);
});
