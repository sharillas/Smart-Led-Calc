import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computeScreen } from '../src/core/compute';
import { pixelMap, pixelMapText } from '../src/core/pixelmap';
import type { Catalog } from '../src/core/types';
import { getCatalog } from '../src/data/catalog';
import { mountDrawPanel } from '../src/ui/draw/panel';
import { createDrawStore } from '../src/ui/draw/store';
import { mountDraw } from '../src/ui/draw/view';

const catalog = getCatalog();
const rect = (r0: number, r1: number, c0: number, c1: number) => {
  const out: number[] = [];
  for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) out.push(r * 24 + c);
  return out;
};
// L (12 × 3 + 4 × 6 = 60 tiles) e pilar 2 × 8 (16 tiles): 76 tiles, 2 ecrãs.
const LSHAPE = [...rect(2, 5, 2, 14), ...rect(5, 11, 2, 6)];
const PILLAR = rect(3, 11, 18, 20);
const SHAPE = [...LSHAPE, ...PILLAR].sort((a, b) => a - b);

function storeWith(cells: number[], cat: Catalog = catalog) {
  const store = createDrawStore({ brandId: 'reto' }, null, cat);
  store.set({ layout: { ...store.get().layout, cells } });
  return store;
}

const q = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
const txt = (sel: string) => q(sel).textContent;

let root: HTMLElement;
let writeText: ReturnType<typeof vi.fn>;
beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
  writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});
afterEach(() => {
  document.body.replaceChildren();
});

test('L + pilar: totais, ficha com stock, pixel map horizontal e 2 ecrãs detetados', () => {
  const store = storeWith(SHAPE);
  mountDrawPanel(root, store, catalog);
  const r = store.result();
  expect(txt('#dw-tt')).toBe('76');
  expect(txt('#dw-screens')).toBe('2 ecrã(s)');
  expect(txt('#dw-kg')).toBe('684 kg');
  expect(r.weightKg).toBe(684);
  expect(txt('#dw-kw')).toMatch(/^\d+,\d kW$/);
  expect(txt('#dw-phase')).toMatch(/^\d+,\d A$/);
  // Rótulo curto da controladora (catálogo `short`), como no artboard.
  expect(txt('#dw-ctrl-lbl')).toBe('MCTRL 4K');
  expect(txt('#dw-ctrl')).toBe(`${r.controller.unitsNeeded}×`);
  expect(txt('#dw-plug-main')).toBe(r.plug.label);
  expect(txt('#dw-plug-sub')).toBe(r.plug.sub);
  expect(txt('#dw-stock')).toBe('stock 440 ✓');
  expect(q('#dw-plug').classList.contains('box--ok')).toBe(true);

  expect(txt('#dw-canvas')).toBe('2688 × 1728 px');
  expect([...root.querySelectorAll('.dw-pm__row')].map((n) => n.textContent)).toEqual([
    'E1 · 60 tilesx 0 · y 0 · 2304 × 1728 px',
    'E2 · 16 tilesx 2304 · y 0 · 384 × 1536 px',
  ]);
  // Pré-visualização: 2 ecrãs com a forma real (60 e 16 quadrados acesos).
  const scr = [...root.querySelectorAll<HTMLElement>('.pm__scr')];
  expect(scr.length).toBe(2);
  expect(scr[0]!.querySelectorAll('.pm__q').length).toBe(12 * 9);
  expect(scr[0]!.querySelectorAll('.pm__q.is-on.c-0').length).toBe(60);
  expect(scr[1]!.querySelectorAll('.pm__q.is-on.c-1').length).toBe(16);
  expect(scr[0]!.querySelector('.pm__lbl')!.textContent).toBe('E1');
  expect(scr[1]!.style.getPropertyValue('--l')).toBe(`${(12 / 14) * 100}%`);
  expect(scr[0]!.style.getPropertyValue('--cols')).toBe('12');
  expect(q('.pm').style.getPropertyValue('--ar')).toBe('14 / 9');
  expect(txt('.dw-pm__note')).toBe(
    'Os ecrãs ficam encostados no canvas (sem o espaço físico da mesa), cada um com a sua forma real, tile a tile.',
  );

  expect([...root.querySelectorAll('.dw-scr__row')].map((n) => n.textContent)).toEqual([
    // `fmt(x, 1)` como no artboard e na Calculator.
    'E160 tiles · 5 circ. · 6,0 × 4,5 m',
    'E216 tiles · 1 circ. · 1,0 × 4,0 m',
  ]);
  expect(root.querySelectorAll('.dw-scr__sw')[0]!.classList.contains('c-0')).toBe(true);
  expect(root.querySelectorAll('.dw-scr__sw')[1]!.classList.contains('c-1')).toBe(true);
  expect(root.querySelector('.dw-scr__empty')).toBeNull();
});

test('copiar escreve o texto exato do pixel map e avisa', async () => {
  const store = storeWith(SHAPE);
  mountDrawPanel(root, store, catalog);
  const btn = q<HTMLButtonElement>('#dw-copy');
  expect(btn.textContent).toBe('Copiar para Resolume / Pixera');
  expect(btn.disabled).toBe(false);
  btn.click();
  await vi.waitFor(() => expect(document.querySelector('.toast__msg')?.textContent).toBe('Pixel map copiado'));
  expect(writeText).toHaveBeenCalledWith(pixelMapText(pixelMap(store.result(), 'h', 192)));
});

test('copiar sem permissão: "Não foi possível copiar"', async () => {
  writeText.mockImplementation(() => Promise.reject(new Error('negado')));
  mountDrawPanel(root, storeWith(SHAPE), catalog);
  q<HTMLButtonElement>('#dw-copy').click();
  await vi.waitFor(() => expect(document.querySelector('.toast__msg')?.textContent).toBe('Não foi possível copiar'));
});

test('Vertical grava layout.pack e muda o canvas', () => {
  const store = storeWith(SHAPE);
  mountDrawPanel(root, store, catalog);
  expect(q('[data-pack="h"]').getAttribute('aria-pressed')).toBe('true');
  q<HTMLButtonElement>('[data-pack="v"]').click();
  expect(store.get().layout.pack).toBe('v');
  expect(q('[data-pack="v"]').getAttribute('aria-pressed')).toBe('true');
  expect(txt('#dw-canvas')).toBe('2304 × 3264 px');
  expect(root.querySelectorAll('.dw-pm__row')[1]!.textContent).toBe('E2 · 16 tilesx 0 · y 1728 · 384 × 1536 px');
  expect(q('.pm').style.getPropertyValue('--ar')).toBe('12 / 17');
});

test('stock 70 (catálogo falso): faltam 6, caixa a vermelho', () => {
  const fake: Catalog = { ...catalog, brands: catalog.brands.map((b) => (b.id === 'reto' ? { ...b, stock: 70 } : b)) };
  const store = storeWith(SHAPE, fake);
  mountDrawPanel(root, store, fake);
  expect(txt('#dw-stock')).toBe('faltam 6');
  expect(q('#dw-plug').classList.contains('box--err')).toBe(true);
  expect(q('#dw-plug').classList.contains('box--ok')).toBe(false);
});

test('mesa cheia com Unillumin (stock 80): faltam 208 (Review Focus 5)', () => {
  const store = storeWith(rect(0, 12, 0, 24));
  store.setBrand('uni');
  mountDrawPanel(root, store, catalog);
  expect(txt('#dw-tt')).toBe('288');
  expect(txt('#dw-stock')).toBe('faltam 208');
  expect(q('#dw-plug').classList.contains('box--err')).toBe(true);
  expect(txt('#dw-plug-sub')).toBe(store.result().plug.sub);
});

test('mesa vazia: zeros, ficha neutra, cópia desativada, frase de começo', () => {
  mountDrawPanel(root, storeWith([]), catalog);
  expect(txt('#dw-tt')).toBe('0');
  expect(txt('#dw-screens')).toBe('0 ecrã(s)');
  expect(txt('#dw-kg')).toBe('0 kg');
  expect(txt('#dw-plug-main')).toBe('—');
  expect(txt('#dw-plug-sub')).toBe('sem tiles');
  expect(txt('#dw-stock')).toBe('');
  expect(q('#dw-plug').classList.contains('box--ok')).toBe(false);
  expect(q('#dw-plug').classList.contains('box--err')).toBe(false);
  expect(txt('#dw-canvas')).toBe('—');
  expect(root.querySelectorAll('.pm__scr').length).toBe(0);
  expect(q<HTMLButtonElement>('#dw-copy').disabled).toBe(true);
  expect(txt('.dw-scr__empty')).toBe('Pinta tiles na mesa para começar.');
});

test('retângulo 5 × 3 pintado = Calculator 2,5 × 1,5 m (ficha, stock, fases, peso)', () => {
  const store = storeWith(rect(4, 7, 3, 8));
  mountDrawPanel(root, store, catalog);
  const d = store.result();
  const c = computeScreen(2.5, 1.5, 'reto', catalog);
  expect(d.tt).toBe(c.tt);
  expect(d.plug).toEqual(c.plug);
  expect(d.stock).toEqual(c.stock);
  expect(d.electrical.maxPhaseA).toBe(c.electrical.maxPhaseA);
  expect(d.electrical.totalA).toBe(c.electrical.totalA);
  expect(d.circuits).toEqual(c.circuits);
  expect(txt('#dw-plug-main')).toBe(c.plug.label);
  expect(txt('#dw-plug-sub')).toBe(c.plug.sub);
  expect(txt('#dw-phase')).toBe(`${c.electrical.maxPhaseA.toFixed(1).replace('.', ',')} A`);
});

test('mountDraw monta o painel no aside e o CSP fica limpo', () => {
  const store = storeWith(SHAPE);
  mountDraw(root, { catalog, store });
  expect(root.querySelector('aside.dw-panel #dw-canvas')!.textContent).toBe('2688 × 1728 px');
  for (const n of root.querySelectorAll('[style]')) expect(n.getAttribute('style')).toMatch(/^(\s*--[\w-]+:\s*[^;]+;?)*\s*$/);
  expect(root.innerHTML).not.toMatch(/ on\w+=/);
  // Pintar mais um tile atualiza o painel.
  store.paint(0, true);
  expect(txt('#dw-tt')).toBe('77');
  expect(txt('#dw-screens')).toBe('3 ecrã(s)');
});

test('destroy tira a subscrição', () => {
  const store = storeWith(SHAPE);
  const p = mountDrawPanel(root, store, catalog);
  p.destroy();
  store.paint(0, true);
  expect(txt('#dw-tt')).toBe('76');
});

test('sem navigator.clipboard: "Não foi possível copiar" (sem rebentar)', async () => {
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  mountDrawPanel(root, storeWith(SHAPE), catalog);
  q<HTMLButtonElement>('#dw-copy').click();
  await vi.waitFor(() => expect(document.querySelector('.toast__msg')?.textContent).toBe('Não foi possível copiar'));
  expect(writeText).not.toHaveBeenCalled();
});

test('ligações manuais: a linha do ecrã mostra os tiles por ligar e o painel só conta os circuitos ligados', () => {
  const store = storeWith([0, 1, 24, 25]);
  store.set({ layout: { ...store.get().layout, manual: [[0, 1]] } });
  mountDrawPanel(root, store, catalog);
  expect(txt('#dw-tt')).toBe('4');
  expect(root.querySelector('.dw-scr__txt')!.textContent).toBe('4 tiles · 1 circ. · 1,0 × 1,0 m · 2 por ligar');
  store.resetManual();
  expect(root.querySelector('.dw-scr__txt')!.textContent).not.toContain('por ligar');
});
