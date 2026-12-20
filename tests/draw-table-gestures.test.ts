import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getCatalog } from '../src/data/catalog';
import { createDrawStore } from '../src/ui/draw/store';
import { createTable } from '../src/ui/draw/table';
import { mountDraw } from '../src/ui/draw/view';
import { cellAt, fitAll, S_MAX } from '../src/ui/draw/viewport';

const catalog = getCatalog();
const CELL = 18;
const VW = 390;
const VH = 195;

function mockRect(node: HTMLElement): void {
  node.getBoundingClientRect = () => ({ left: 0, top: 0, right: VW, bottom: VH, width: VW, height: VH, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
}

function memStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

let table: ReturnType<typeof createTable>;
let store: ReturnType<typeof createDrawStore>;

function setup(opts: { coarse?: boolean; tool?: 'paint' | 'erase' | 'link' | 'move' } = {}): void {
  store = createDrawStore({}, null, catalog, { coarse: opts.coarse });
  if (opts.tool) store.setTool(opts.tool);
  table = createTable(store, { coarse: opts.coarse });
  document.body.append(table.node);
  mockRect(table.node);
  table.fit();
  table.setTool(store.get().tool);
}

/** Centro da célula `i` (px do viewport) com a vista atual, mais um desvio em frações de célula. */
function pos(i: number, dx = 0, dy = 0): { clientX: number; clientY: number } {
  const v = table.getView();
  const c = i % 24;
  const r = Math.floor(i / 24);
  return { clientX: v.x + (c + 0.5 + dx) * CELL * v.s, clientY: v.y + (r + 0.5 + dy) * CELL * v.s };
}

function ptr(type: string, id: number, at: { clientX: number; clientY: number }, extra: PointerEventInit = {}): void {
  table.node.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: 'touch', button: 0, ...at, ...extra }));
}

const painted = (): number[] => [...store.get().layout.cells].sort((a, b) => a - b);

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  table?.destroy();
  document.body.replaceChildren();
  document.body.className = '';
  vi.useRealTimers();
});

test('1 ponteiro pinta (50 e 51), um traço = 1 passo de anular', () => {
  setup();
  expect(store.canUndo()).toBe(false);
  ptr('pointerdown', 1, pos(50));
  ptr('pointermove', 1, pos(51));
  ptr('pointerup', 1, pos(51));
  expect(painted()).toEqual([50, 51]);
  expect(store.canUndo()).toBe(true);
  expect(store.undo()).toBe(true);
  expect(painted()).toEqual([]);
});

test('Review Focus 1: 2.º dedo a meio do traço reverte tudo; pinch sobe s; o dedo que fica é inerte', () => {
  setup();
  ptr('pointerdown', 1, pos(50));
  ptr('pointermove', 1, pos(51));
  expect(painted()).toEqual([50, 51]);
  expect(document.body.classList.contains('is-drawing')).toBe(true);
  const a0 = pos(51);
  const b0 = pos(53);
  ptr('pointerdown', 2, b0);
  expect(painted()).toEqual([]);
  expect(store.canUndo()).toBe(false);
  expect(document.body.classList.contains('is-drawing')).toBe(false);
  const s0 = table.getView().s;
  // Os dois afastam-se: zoom.
  ptr('pointermove', 1, { clientX: a0.clientX - 20, clientY: a0.clientY });
  ptr('pointermove', 2, { clientX: b0.clientX + 20, clientY: b0.clientY });
  expect(table.getView().s).toBeGreaterThan(s0);
  // Larga o 2.º: o 1.º continua sem pintar até ao pointerup.
  ptr('pointerup', 2, b0);
  ptr('pointermove', 1, pos(60));
  ptr('pointermove', 1, pos(61));
  ptr('pointerup', 1, pos(61));
  expect(painted()).toEqual([]);
  expect(store.canUndo()).toBe(false);
  // Passado o gesto, volta a pintar.
  ptr('pointerdown', 3, pos(70));
  ptr('pointerup', 3, pos(70));
  expect(painted()).toEqual([70]);
});

test('Review Focus 2: pinch a fechar nunca desce de fit.s e pan para fora fica preso', () => {
  setup();
  const fit = fitAll(VW, VH, CELL);
  expect(table.getView().s).toBeCloseTo(fit.s, 6);
  ptr('pointerdown', 1, { clientX: 100, clientY: 100 });
  ptr('pointerdown', 2, { clientX: 300, clientY: 100 });
  ptr('pointermove', 1, { clientX: 190, clientY: 100 });
  ptr('pointermove', 2, { clientX: 210, clientY: 100 });
  expect(table.getView().s).toBe(fit.s);
  ptr('pointerup', 2, { clientX: 210, clientY: 100 });
  ptr('pointerup', 1, { clientX: 190, clientY: 100 });
  // Zoom máximo e pan para muito longe: a mesa continua a cobrir o viewport.
  table.zoom(100);
  const z = table.getView();
  expect(z.s).toBe(S_MAX);
  ptr('pointerdown', 1, { clientX: 100, clientY: 100 });
  ptr('pointerdown', 2, { clientX: 200, clientY: 100 });
  ptr('pointermove', 1, { clientX: 100 + 5000, clientY: 100 + 5000 });
  ptr('pointermove', 2, { clientX: 200 + 5000, clientY: 100 + 5000 });
  const v = table.getView();
  expect(v.x).toBeLessThanOrEqual(0);
  expect(v.y).toBeLessThanOrEqual(0);
  expect(v.x + 24 * CELL * v.s).toBeGreaterThanOrEqual(VW);
  expect(v.y + 12 * CELL * v.s).toBeGreaterThanOrEqual(VH);
  ptr('pointerup', 2, { clientX: 200, clientY: 100 });
  ptr('pointerup', 1, { clientX: 100, clientY: 100 });
});

test('Mover em toque: ajustada, 1 dedo captura mas não mexe a vista; com zoom desliza', () => {
  setup({ coarse: true });
  expect(store.get().tool).toBe('move');
  const cap = vi.fn();
  table.node.setPointerCapture = cap;
  // Ajustada (mesa toda): nada para deslizar (e o dedo é sempre da mesa: touch-action none).
  const v0 = table.getView();
  ptr('pointerdown', 1, { clientX: 200, clientY: 100 });
  ptr('pointermove', 1, { clientX: 150, clientY: 90 });
  ptr('pointerup', 1, { clientX: 150, clientY: 90 });
  expect(cap).toHaveBeenCalled();
  expect(table.getView()).toEqual(v0);
  cap.mockClear();
  // Com zoom: um dedo desliza.
  table.zoom(2);
  const v1 = table.getView();
  expect(v1.s).toBeGreaterThan(v0.s);
  ptr('pointerdown', 1, { clientX: 200, clientY: 100 });
  ptr('pointermove', 1, { clientX: 150, clientY: 80 });
  ptr('pointerup', 1, { clientX: 150, clientY: 80 });
  expect(cap).toHaveBeenCalled();
  const v2 = table.getView();
  expect(v2.s).toBe(v1.s);
  expect(v2.x).toBeLessThan(v1.x);
  expect(v2.y).toBeLessThan(v1.y);
  expect(painted()).toEqual([]);
});

test('dois dedos em Mover ajustado (toque): pinch faz zoom e pan desliza', () => {
  setup({ coarse: true });
  expect(table.node.classList.contains('is-fit')).toBe(true);
  const s0 = table.getView().s;
  ptr('pointerdown', 1, { clientX: 150, clientY: 100 });
  ptr('pointerdown', 2, { clientX: 240, clientY: 100 });
  ptr('pointermove', 1, { clientX: 100, clientY: 100 });
  ptr('pointermove', 2, { clientX: 290, clientY: 100 });
  const v1 = table.getView();
  expect(v1.s).toBeGreaterThan(s0 * 1.5);
  // Os dois a deslizar na vertical, com zoom: a vista mexe.
  ptr('pointerup', 2, { clientX: 290, clientY: 100 });
  ptr('pointerup', 1, { clientX: 100, clientY: 100 });
  ptr('pointerdown', 1, { clientX: 150, clientY: 150 });
  ptr('pointerdown', 2, { clientX: 250, clientY: 150 });
  ptr('pointermove', 1, { clientX: 150, clientY: 100 });
  ptr('pointermove', 2, { clientX: 250, clientY: 100 });
  expect(table.getView().y).toBeLessThan(v1.y);
  expect(painted()).toEqual([]);
});

test('is-fit também com a mesa toda à vista (zoom mínimo), mesmo com enquadramento nas células', () => {
  setup({ coarse: true });
  store.paint(50, true);
  store.paint(51, true);
  table.fit();
  const fitted = table.getView().s;
  expect(fitted).toBeGreaterThan(fitAll(VW, VH, CELL).s);
  table.zoom(2);
  expect(table.node.classList.contains('is-fit')).toBe(false);
  table.zoom(1 / 100);
  expect(table.getView().s).toBe(fitAll(VW, VH, CELL).s);
  expect(table.node.classList.contains('is-fit')).toBe(true);
});

test('redimensionar a meio de um gesto adia o reajuste para depois de levantar os dedos', () => {
  let cb: (() => void) | null = null;
  const OrigRO = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(f: () => void) {
      cb = f;
    }
    observe(): void {}
    disconnect(): void {}
    unobserve(): void {}
  } as unknown as typeof ResizeObserver;
  try {
    setup({ coarse: true });
    const w0 = table.getView();
    // Novo tamanho do viewport (metade da largura) a meio de um pinch: a vista não muda.
    ptr('pointerdown', 1, { clientX: 150, clientY: 100 });
    ptr('pointerdown', 2, { clientX: 240, clientY: 100 });
    table.node.getBoundingClientRect = () => ({ left: 0, top: 0, right: 195, bottom: 98, width: 195, height: 98, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    const before = table.getView();
    cb!();
    expect(table.getView()).toEqual(before);
    ptr('pointerup', 2, { clientX: 240, clientY: 100 });
    // O dedo que fica é inerte mas o gesto acabou: reajusta ao novo tamanho (estava ajustada).
    expect(table.getView().s).toBeCloseTo(fitAll(195, 98, CELL).s, 6);
    expect(table.getView().s).not.toBeCloseTo(w0.s, 3);
  } finally {
    globalThis.ResizeObserver = OrigRO;
  }
});

test('viewport 0×0: fit(), zoom() e pan não rebentam nem escrevem NaN nas variáveis', () => {
  store = createDrawStore({}, null, catalog);
  table = createTable(store);
  document.body.append(table.node);
  table.node.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  const grid = table.node.querySelector<HTMLElement>('.dw-table')!;
  const before = ['--dw-s', '--dw-x', '--dw-y'].map((k) => grid.style.getPropertyValue(k));
  expect(() => {
    table.fit();
    table.zoom(2);
    table.zoom(0.5);
  }).not.toThrow();
  const after = ['--dw-s', '--dw-x', '--dw-y'].map((k) => grid.style.getPropertyValue(k));
  expect(after).toEqual(before);
  expect(after.join('')).not.toContain('NaN');
  // O 1.º tamanho real ajusta.
  mockRect(table.node);
  table.fit();
  expect(table.getView().s).toBeCloseTo(fitAll(VW, VH, CELL).s, 6);
});

test('Mover com rato desliza mesmo ajustado (sem toque não há página a puxar)', () => {
  setup({ tool: 'move' });
  table.zoom(2);
  const v1 = table.getView();
  ptr('pointerdown', 1, { clientX: 200, clientY: 100 }, { pointerType: 'mouse' });
  ptr('pointermove', 1, { clientX: 180, clientY: 100 }, { pointerType: 'mouse' });
  ptr('pointerup', 1, { clientX: 180, clientY: 100 }, { pointerType: 'mouse' });
  expect(table.getView().x).toBeLessThan(v1.x);
});

test('Cablagem com histerese: 10 % na célula vizinha não liga, 40 % liga', () => {
  setup({ tool: 'link' });
  store.paint(50, true);
  store.paint(51, true);
  store.paint(52, true);
  const base = store.get().layout.manual?.flat().length ?? 0;
  expect(base).toBe(0);
  ptr('pointerdown', 1, pos(50));
  expect(store.get().layout.manual?.flat()).toEqual([50]);
  // Centro de 50 desviado para a direita: fronteira com 51 a +0.5; +0.6 = 10 % dentro de 51.
  ptr('pointermove', 1, pos(50, 0.6));
  expect(store.get().layout.manual?.flat()).toEqual([50]);
  // +0.9 = 40 % dentro de 51.
  ptr('pointermove', 1, pos(50, 0.9));
  expect(store.get().layout.manual?.flat()).toEqual([50, 51]);
  ptr('pointerup', 1, pos(51));
});

test('roda: Ctrl faz zoom no cursor (mesma célula sob o cursor); sem Ctrl não faz nada', () => {
  setup();
  const v0 = table.getView();
  const at = { clientX: 250, clientY: 120 };
  const before = cellAt(v0, at.clientX, at.clientY, CELL);
  // happy-dom não copia teclas modificadoras nem coordenadas para o WheelEvent: definem-se à mão.
  const wheel = (deltaY: number, mods: { ctrlKey?: boolean; metaKey?: boolean }): WheelEvent => {
    const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY });
    for (const [k, v] of Object.entries({ ctrlKey: false, metaKey: false, ...mods, ...at })) Object.defineProperty(e, k, { value: v });
    return e;
  };
  const plain = wheel(-100, {});
  table.node.dispatchEvent(plain);
  expect(plain.defaultPrevented).toBe(false);
  expect(table.getView()).toEqual(v0);
  const ev = wheel(-100, { ctrlKey: true });
  table.node.dispatchEvent(ev);
  expect(ev.defaultPrevented).toBe(true);
  const v1 = table.getView();
  expect(v1.s).toBeGreaterThan(v0.s);
  expect(cellAt(v1, at.clientX, at.clientY, CELL)).toBe(before);
  table.node.dispatchEvent(wheel(100, { metaKey: true }));
  expect(table.getView().s).toBeLessThan(v1.s);
});

test('callback view: avisa de cada mudança de vista; fit() volta ao enquadramento', () => {
  const seen: number[] = [];
  store = createDrawStore({}, null, catalog);
  table = createTable(store, { view: (v) => seen.push(v.s) });
  document.body.append(table.node);
  mockRect(table.node);
  table.fit();
  table.zoom(2);
  expect(seen.length).toBeGreaterThanOrEqual(2);
  expect(seen[seen.length - 1]).toBeGreaterThan(fitAll(VW, VH, CELL).s);
  table.fit();
  expect(table.getView().s).toBeCloseTo(fitAll(VW, VH, CELL).s, 6);
  expect(table.node.classList.contains('is-fit')).toBe(true);
});

test('ctrl+Z com foco na mesa anula', () => {
  setup();
  ptr('pointerdown', 1, pos(50));
  ptr('pointerup', 1, pos(50));
  expect(painted()).toEqual([50]);
  const btn = table.node.querySelector<HTMLButtonElement>('.dw-cell[data-i="50"]')!;
  const ev = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
  btn.dispatchEvent(ev);
  expect(ev.defaultPrevented).toBe(true);
  expect(painted()).toEqual([]);
});

let root: HTMLElement;
function mount(deps: Parameters<typeof mountDraw>[1]) {
  root = document.createElement('div');
  document.body.append(root);
  return mountDraw(root, deps);
}

test('cabeçalho: #dw-zoom-in/out/fit e #dw-undo (desativado → ativado após traço)', () => {
  const st = createDrawStore({}, null, catalog);
  mount({ catalog, store: st });
  const vp = root.querySelector<HTMLElement>('.dw-viewport')!;
  mockRect(vp);
  const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  expect(q('#dw-zoom-out').getAttribute('aria-label')).toBe('Reduzir');
  expect(q('#dw-fit').getAttribute('aria-label')).toBe('Ajustar à mesa');
  expect(q('#dw-zoom-in').getAttribute('aria-label')).toBe('Ampliar');
  expect(q<HTMLButtonElement>('#dw-undo').disabled).toBe(true);
  q('#dw-fit').click();
  const s0 = Number(getComputedStyle(root.querySelector('.dw-table')!).getPropertyValue('--dw-s'));
  q('#dw-zoom-in').click();
  const s1 = Number(getComputedStyle(root.querySelector('.dw-table')!).getPropertyValue('--dw-s'));
  expect(s1).toBeGreaterThan(s0);
  q('#dw-zoom-out').click();
  expect(Number(getComputedStyle(root.querySelector('.dw-table')!).getPropertyValue('--dw-s'))).toBeCloseTo(s0, 6);
  st.beginStroke();
  st.paint(50, true);
  st.endStroke();
  expect(q<HTMLButtonElement>('#dw-undo').disabled).toBe(false);
  q('#dw-undo').click();
  expect(st.get().layout.cells).toEqual([]);
  expect(q<HTMLButtonElement>('#dw-undo').disabled).toBe(true);
});

test('coarse: viewport is-coarse, ferramenta inicial Mover; a 1.ª escolha de Criar mostra a dica uma vez', () => {
  vi.useFakeTimers();
  const st = createDrawStore({}, memStorage(), catalog, { coarse: true });
  mount({ catalog, store: st, coarse: true });
  const vp = root.querySelector<HTMLElement>('.dw-viewport')!;
  expect(vp.classList.contains('is-coarse')).toBe(true);
  expect(vp.classList.contains('is-move')).toBe(true);
  expect(st.get().tool).toBe('move');
  expect(localStorage.getItem('slc.draw.hint')).toBeNull();
  const toastText = () => document.querySelector('.toast.toast--on .toast__msg')?.textContent ?? '';
  root.querySelector<HTMLButtonElement>('[data-tool="paint"]')!.click();
  expect(toastText()).toContain('Um dedo pinta · dois dedos deslizam e fazem zoom');
  expect(localStorage.getItem('slc.draw.hint')).toBe('1');
  document.querySelectorAll('.toast').forEach((n) => n.classList.remove('toast--on'));
  root.querySelector<HTMLButtonElement>('[data-tool="move"]')!.click();
  root.querySelector<HTMLButtonElement>('[data-tool="erase"]')!.click();
  expect(toastText()).toBe('');
});

test('dica da mesa vazia: "toca" em toque, "clica" com rato', () => {
  mount({ catalog, store: createDrawStore({}, null, catalog), coarse: true });
  expect(root.querySelector('.dw-hint')!.textContent).toBe('Mesa vazia — escolhe Criar e toca nos quadrados.');
  root.remove();
  mount({ catalog, store: createDrawStore({}, null, catalog), coarse: false });
  expect(root.querySelector('.dw-hint')!.textContent).toBe('Mesa vazia — escolhe Criar e clica nos quadrados.');
});

test('sem coarse: sem is-coarse e sem dica', () => {
  const st = createDrawStore({}, null, catalog);
  mount({ catalog, store: st, coarse: false });
  expect(root.querySelector('.dw-viewport')!.classList.contains('is-coarse')).toBe(false);
  root.querySelector<HTMLButtonElement>('[data-tool="erase"]')!.click();
  expect(localStorage.getItem('slc.draw.hint')).toBeNull();
});

// ---- 2.2: Cablagem (cable) com o dedo

/** Tabela com a mesa `layout` (Cablagem) e o viewport medido. */
function setupLayout(layout: Record<string, unknown>): void {
  store = createDrawStore({ layout: { cols: 24, rows: 12, maxPort: 16, pack: 'h', ...layout } as never, tool: 'link' }, null, catalog);
  table = createTable(store);
  document.body.append(table.node);
  mockRect(table.node);
  table.fit();
  table.setTool('link');
}
const drawStroke = (cells: number[]): void => {
  const [first, ...rest] = cells;
  ptr('pointerdown', 1, pos(first!));
  for (const i of rest) ptr('pointermove', 1, pos(i));
  ptr('pointerup', 1, pos(cells[cells.length - 1]!));
};

test('Cablagem: pointerdown + move com a porta 3 selecionada liga os tiles por ligar à porta 3', () => {
  setupLayout({ cells: [50, 51, 52, 53], manual: [[50]], manualPorts: [0] });
  store.selectPort(3);
  drawStroke([51, 52, 53]);
  expect(store.get().layout.manual).toEqual([[50], [51, 52, 53]]);
  expect(store.get().layout.manualPorts).toEqual([0, 3]);
  // Um traço = um passo de anular.
  store.undo();
  expect(store.get().layout.manual).toEqual([[50]]);
});

test('Cablagem: P5 selecionada, traço a partir do início da cadeia manual da P2 → a cadeia passa toda para a P5', () => {
  setupLayout({ cells: [48, 49, 50, 51, 52, 53, 54, 55], manual: [[48, 49], [52, 53, 54, 55]], manualPorts: [0, 1] });
  store.selectPort(4);
  drawStroke([52, 53, 54, 55]);
  expect(store.get().layout.manual).toEqual([[48, 49], [52, 53, 54, 55]]);
  expect(store.get().layout.manualPorts).toEqual([0, 4]);
  expect(store.result().ports.map((p) => p.port)).toEqual([0, 4]); // P2 livre
});

test('Cablagem: traço a começar a meio da cadeia (com a porta dela) re-roteia a partir desse tile', () => {
  // 4 × 2: cadeia em U 50 → 51 → 52 → 53 → 77 → 76 → 75 → 74 na P1.
  setupLayout({ cells: [50, 51, 52, 53, 74, 75, 76, 77], manual: [[50, 51, 52, 53, 77, 76, 75, 74]], manualPorts: [0] });
  store.selectPort(0);
  drawStroke([51, 75, 76]);
  expect(store.get().layout.manual).toEqual([[50, 51, 75, 76]]);
  expect(store.get().layout.manualPorts).toEqual([0]);
});

test('Cablagem: porta cheia a meio do traço avisa uma só vez por traço (onCable full)', () => {
  const seen: string[] = [];
  store = createDrawStore(
    { layout: { cols: 24, rows: 12, cells: [50, 51, 52, 53, 54, 55, 56], maxPort: 4, pack: 'h', manual: [[50, 51]], manualPorts: [0] }, tool: 'link' },
    null,
    catalog,
  );
  table = createTable(store, { onCable: (res) => seen.push(res) });
  document.body.append(table.node);
  mockRect(table.node);
  table.fit();
  table.setTool('link');
  store.selectPort(0);
  ptr('pointerdown', 1, pos(52));
  for (const i of [53, 54, 55, 56]) ptr('pointermove', 1, pos(i));
  ptr('pointerup', 1, pos(56));
  expect(store.get().layout.manual).toEqual([[50, 51, 52, 53]]);
  expect(seen.filter((s) => s === 'full')).toEqual(['full']);
  // Traço seguinte: volta a avisar.
  ptr('pointerdown', 2, pos(54));
  ptr('pointerup', 2, pos(54));
  expect(seen.filter((s) => s === 'full').length).toBe(2);
});
