import 'fake-indexeddb/auto';
import { expect, test, vi } from 'vitest';
import { getCatalog } from '../src/data/catalog';
import { listProjects } from '../src/storage/projects';
import { createCalcStore } from '../src/ui/calculator/store';
import { mountCalculator } from '../src/ui/calculator/view';

const catalog = getCatalog();

test('5×3 reto', () => {
  const root = document.createElement('div'); mountCalculator(root, { catalog });
  expect(root.querySelector('#calc-tiles')!.textContent).toBe('60');
  expect(root.querySelector('#calc-res')!.textContent).toBe('1 920 × 1 152 px');
  expect(root.querySelector('.ratio-chip[data-mode="169"]')!.classList.contains('ratio-chip--on')).toBe(true);
  expect(root.querySelector('#calc-ratio-hint')!.textContent).toBe('ratio 1,667 · 16:9 exato');
  expect(root.querySelector('.stat[data-k="a"] .stat__v')!.textContent).toBe('21,9 A');
  expect(root.querySelector('#calc-plug-main')!.textContent).toBe('1× ficha 32 A trifásica');
  expect(root.querySelector('#calc-plug')!.classList.contains('box--ok')).toBe(true);
  expect(root.querySelector('#calc-stock')!.textContent).toBe('stock 440 ✓');
  expect(root.querySelectorAll('.brand-btn').length).toBe(4);
  expect(root.querySelector('.brand-btn[data-brand="uni"] .brand-btn__stock')!.textContent).toBe('stock 80 ✓');
  expect(root.querySelector('#calc-brand-info')!.textContent).toBe('210 W/tile · 8 por caixa');
});
test('custom e falta de stock', () => {
  const store = createCalcStore({ wM: 9, hM: 3, brandId: 'uni' }); const root = document.createElement('div'); mountCalculator(root, { catalog, store });
  expect(root.querySelector('#calc-ratio-hint')!.textContent).toBe('ratio 3,000 · mais perto de 16:9 (5,5 × 3,0 m)');
  expect(root.querySelector('#calc-stock')!.textContent).toBe('faltam 28 tiles');
  expect(root.querySelector('#calc-plug')!.classList.contains('box--err')).toBe(true);
  expect(root.querySelector('#calc-brand-info')!.textContent).toBe('160 W/tile · 6 por caixa');
  store.set({ wM: 22, hM: 5, brandId: 'reto' }); expect(root.querySelector('#calc-stock')!.textContent).toBe('stock 440 ✓');
  store.set({ hM: 5.5 }); expect(root.querySelector('#calc-stock')!.textContent).toBe('faltam 44 tiles');
  store.set({ wM: 0.5, hM: 0.5, brandId: 'uni' }); expect(root.querySelector('#calc-plug-main')!.textContent).toBe('1× ficha 16 A monofásica');
  store.set({ wM: 30, hM: 15, brandId: 'uni' }); expect(root.querySelector('#calc-stock')!.textContent).toBe('faltam 1 720 tiles');
});
test('botões', () => {
  const root = document.createElement('div'); mountCalculator(root, { catalog });
  (root.querySelector('[data-step="w+"]') as HTMLButtonElement).click(); expect(root.querySelector('#calc-w')!.textContent).toBe('5,5');
  (root.querySelector('.brand-btn[data-brand="omega"]') as HTMLButtonElement).click(); expect(root.querySelector('.stat[data-k="kw"] .stat__v')!.textContent).toBe('10,6 kW');
  expect(root.innerHTML).not.toMatch(/ on\w+=/);
  for (const n of root.querySelectorAll('[style]')) expect(n.getAttribute('style')).toMatch(/^(\s*--[\w-]+:\s*[^;]+;?)*\s*$/);
  expect(root.querySelectorAll('#calc-stage .tile').length).toBe(66);
  const save = root.querySelector('#btn-save') as HTMLButtonElement;
  expect(save.disabled).toBe(false);
  expect(save.textContent).toBe('Guardar projeto');
});
test('controladora: unidades por portas E por tiles (10×5 → 2×)', () => {
  const store = createCalcStore({ wM: 10, hM: 5, brandId: 'reto' }); const root = document.createElement('div'); mountCalculator(root, { catalog, store });
  expect(root.querySelector('.stat[data-k="ctrl"] .stat__v')!.textContent).toBe('2×');
  store.set({ wM: 5, hM: 3 }); expect(root.querySelector('.stat[data-k="ctrl"] .stat__v')!.textContent).toBe('1×');
});
test('stock exatamente igual (22×5 reto, 440): caixa verde', () => {
  const store = createCalcStore({ wM: 22, hM: 5, brandId: 'reto' }); const root = document.createElement('div'); mountCalculator(root, { catalog, store });
  expect(root.querySelector('#calc-plug')!.classList.contains('box--ok')).toBe(true);
  expect(root.querySelector('#calc-plug')!.classList.contains('box--err')).toBe(false);
  expect(root.querySelector('#calc-stock')!.textContent).toBe('stock 440 ✓');
});
test('441 tiles (24,5×4,5 reto): "faltam 1 tile" no singular', () => {
  const store = createCalcStore({ wM: 24.5, hM: 4.5, brandId: 'reto' }); const root = document.createElement('div'); mountCalculator(root, { catalog, store });
  expect(root.querySelector('#calc-tiles')!.textContent).toBe('441');
  expect(root.querySelector('#calc-stock')!.textContent).toBe('faltam 1 tile');
  expect(root.querySelector('#calc-plug')!.classList.contains('box--err')).toBe(true);
});
test('duplo toque em "Guardar projeto": uma só folha e um só projeto gravado', async () => {
  const root = document.createElement('div');
  document.body.append(root);
  mountCalculator(root, { catalog });
  const btn = root.querySelector('#btn-save') as HTMLButtonElement;
  btn.click();
  btn.click();
  await vi.waitFor(() => expect(document.querySelectorAll('[role="dialog"]').length).toBeGreaterThan(0), { timeout: 3000 });
  await new Promise((r) => setTimeout(r, 100));
  btn.click(); // ainda com a folha aberta
  await new Promise((r) => setTimeout(r, 100));
  expect(document.querySelectorAll('[role="dialog"]').length).toBe(1);
  const name = document.getElementById('ss-name') as HTMLInputElement;
  name.value = 'Duplo';
  name.dispatchEvent(new Event('input', { bubbles: true }));
  (document.getElementById('ss-save') as HTMLButtonElement).click();
  await vi.waitFor(() => expect(window.location.hash).toMatch(/^#setup\//), { timeout: 3000 });
  expect((await listProjects()).filter((p) => p.name === 'Duplo').length).toBe(1);
  document.body.replaceChildren();
});
