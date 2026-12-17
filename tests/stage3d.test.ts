import { afterEach, expect, test, vi } from 'vitest';
import { mountStage, tweenNumber } from '../src/ui/calculator/stage3d';

const STYLE_ONLY_VARS = /^(\s*--[\w-]+:\s*[^;]+;?)*\s*$/;

function expectCleanStyles(root: HTMLElement): void {
  expect(root.innerHTML).not.toMatch(/ on\w+=/);
  for (const n of root.querySelectorAll('[style]')) expect(n.getAttribute('style')).toMatch(STYLE_ONLY_VARS);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test('cria tw×th tiles, nenhum a vermelho com stock suficiente', () => {
  const root = document.createElement('div');
  const stage = mountStage(root);
  stage.update(10, 6, 60);
  expect(root.querySelectorAll('.tile').length).toBe(60);
  expect(root.querySelectorAll('.tile--over').length).toBe(0);
  expectCleanStyles(root);
});

test('tiles acima do stock levam tile--over e são os últimos', () => {
  const root = document.createElement('div');
  const stage = mountStage(root);
  stage.update(10, 6, 58);
  const tiles = [...root.querySelectorAll('.tile')];
  const over = [...root.querySelectorAll('.tile--over')];
  expect(over.length).toBe(2);
  expect(over).toEqual(tiles.slice(58));
  stage.update(10, 6, 60);
  expect(root.querySelectorAll('.tile--over').length).toBe(0);
});

test('encolher remove nós (não esconde)', () => {
  const root = document.createElement('div');
  const stage = mountStage(root);
  stage.update(10, 6, 60);
  stage.update(4, 2, 8);
  expect(root.querySelectorAll('.tile').length).toBe(8);
  expect(root.querySelectorAll('.tile--over').length).toBe(0);
  expectCleanStyles(root);
});

test('geometria só por variáveis CSS e stagger limitado a 280ms', () => {
  const root = document.createElement('div');
  const stage = mountStage(root);
  stage.update(60, 30, 80);
  expectCleanStyles(root);
  const vars = root.querySelector('.stage__view') as HTMLElement;
  expect(vars.style.getPropertyValue('--tw')).toBe('60');
  expect(vars.style.getPropertyValue('--th')).toBe('30');
  expect(Number(vars.style.getPropertyValue('--scale'))).toBeGreaterThan(0);
  const delays = [...root.querySelectorAll<HTMLElement>('.tile')].map((t) => parseInt(t.style.getPropertyValue('--d'), 10));
  expect(Math.max(...delays)).toBe(280);
  expect(delays[0]).toBe(0);
  expect(delays[1]).toBe(6);
  expect(root.querySelectorAll('.tile--over').length).toBe(1800 - 80);
});

test('escala cabe na caixa (300 × 110 incluindo gaps e moldura)', () => {
  const root = document.createElement('div');
  const stage = mountStage(root);
  for (const [tw, th] of [[1, 1], [10, 6], [60, 30], [60, 1], [1, 30]] as const) {
    stage.update(tw, th, tw * th);
    const s = Number((root.querySelector('.stage__view') as HTMLElement).style.getPropertyValue('--scale'));
    expect(s).toBeLessThanOrEqual(42);
    expect(tw * s + (tw - 1) + 6).toBeLessThanOrEqual(300);
    expect(th * s + (th - 1) + 6).toBeLessThanOrEqual(110);
  }
});

test('destroy limpa o palco', () => {
  const root = document.createElement('div');
  const stage = mountStage(root);
  stage.update(10, 6, 60);
  stage.destroy();
  expect(root.querySelectorAll('.tile').length).toBe(0);
});

test('tweenNumber com reduced motion salta para o valor final', () => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q }));
  const raf = vi.fn();
  vi.stubGlobal('requestAnimationFrame', raf);
  const span = document.createElement('span');
  span.textContent = '60';
  tweenNumber(span, 60, 84);
  expect(span.textContent).toBe('84');
  expect(raf).not.toHaveBeenCalled();
});

test('tweenNumber anima até ao valor final e cancela tweens anteriores', () => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q }));
  let queue: FrameRequestCallback[] = [];
  let now = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    queue.push(cb);
    return queue.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  const flush = (dt: number) => {
    now += dt;
    const q = queue;
    queue = [];
    for (const cb of q) cb(now);
  };
  const span = document.createElement('span');
  span.textContent = '60';
  tweenNumber(span, 60, 84, 300);
  flush(16);
  flush(100);
  const mid = Number(span.textContent);
  expect(mid).toBeGreaterThan(60);
  expect(mid).toBeLessThan(84);
  tweenNumber(span, mid, 10, 300);
  for (let i = 0; i < 30; i++) flush(16);
  expect(span.textContent).toBe('10');
  expect(queue.length).toBe(0);
});
