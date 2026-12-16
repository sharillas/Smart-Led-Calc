import { expect, test } from 'vitest';
import { computeScreen } from '../src/core/compute';
import { getCatalog } from '../src/data/catalog';
import { shareSummary, summaryText } from '../src/ui/calculator/share';

const catalog = getCatalog();

test('texto do resumo 5×3 reto', () => {
  expect(summaryText(computeScreen(5, 3, 'reto', catalog))).toBe([
    'Smart Led Calc — ecrã LED',
    'Medidas: 5,0 × 3,0 m (15,0 m²) · 16:9 exato',
    'Tiles: 60 (10 × 6) · Resolução: 1 920 × 1 152 px',
    'Marca: Traulux T-Rent Reto · stock 440 ✓',
    'Peso: 540 kg · Potência: 12,6 kW · 54,8 A total · 21,9 A por fase',
    'Energia: 1× ficha 32 A trifásica · 5 circuitos · 230 V',
    'Controladora: 1× NovaStar MCTRL 4K',
  ].join('\n'));
});

test('custom e falta', () => {
  expect(summaryText(computeScreen(9, 3, 'uni', catalog))).toContain('mais perto de 16:9 (5,5 × 3,0 m)');
  expect(summaryText(computeScreen(9, 3, 'uni', catalog))).toContain('faltam 28 tiles');
});

test('share → shared; sem share → copied; ambos falham → failed', async () => {
  expect(await shareSummary('x', { share: async () => {}, clipboard: { writeText: async () => {} } as any })).toBe('shared');
  expect(await shareSummary('x', { share: undefined as any, clipboard: { writeText: async () => {} } as any })).toBe('copied');
  expect(await shareSummary('x', { share: async () => { throw new Error('AbortError'); }, clipboard: { writeText: async () => { throw new Error(); } } as any })).toBe('failed');
});

test('controladora no resumo usa portas E tiles: 10×5 → 2×', () => {
  expect(summaryText(computeScreen(10, 5, 'reto', catalog)).split('\n')[6]).toBe('Controladora: 2× NovaStar MCTRL 4K');
});

test('441 tiles: "faltam 1 tile" no singular', () => {
  expect(summaryText(computeScreen(24.5, 4.5, 'reto', catalog))).toContain('Traulux T-Rent Reto · faltam 1 tile\n');
});

test('partilha cancelada (AbortError) → cancelled, sem cair para a área de transferência', async () => {
  let copied = false;
  const abort = Object.assign(new Error('Share canceled'), { name: 'AbortError' });
  const res = await shareSummary('x', {
    share: async () => { throw abort; },
    clipboard: { writeText: async () => { copied = true; } } as any,
  });
  expect(res).toBe('cancelled');
  expect(copied).toBe(false);
});

test('falha genérica do share (não AbortError) → cai para a área de transferência', async () => {
  const res = await shareSummary('x', {
    share: async () => { throw new TypeError('not allowed'); },
    clipboard: { writeText: async () => {} } as any,
  });
  expect(res).toBe('copied');
});
