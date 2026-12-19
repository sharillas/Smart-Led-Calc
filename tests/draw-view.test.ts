import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as layoutMod from '../src/core/layout';
import { getCatalog } from '../src/data/catalog';
import { createDrawStore } from '../src/ui/draw/store';
import { cellsOnLine } from '../src/ui/draw/table';
import { createToolbar } from '../src/ui/draw/toolbar';
import { mountDraw } from '../src/ui/draw/view';

const catalog = getCatalog();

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

const cell = (root: HTMLElement, i: number) => root.querySelector<HTMLButtonElement>(`.dw-cell[data-i="${i}"]`)!;
const on = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('.dw-cell.is-on')].map((b) => Number(b.dataset.i));

function pointer(type: string, target: EventTarget, extra: PointerEventInit = {}): void {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, pointerType: 'mouse', ...extra }));
}

/** Arrasto simulado: `pointerdown` na primeira célula, `pointermove` sobre as seguintes (via elementFromPoint), `pointerup`. */
function drag(root: HTMLElement, cells: number[]): void {
  const table = root.querySelector<HTMLElement>('.dw-table')!;
  const [first, ...rest] = cells;
  pointer('pointerdown', cell(root, first!));
  for (const i of rest) {
    const spy = vi.spyOn(document, 'elementFromPoint').mockReturnValue(cell(root, i));
    pointer('pointermove', table, { clientX: i, clientY: 1 });
    spy.mockRestore();
  }
  pointer('pointerup', table);
}

let root: HTMLElement;
beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
});
afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

test('mesa: 12 linhas × 24 células, aria-label "Vazio · coluna C linha R"', () => {
  mountDraw(root, { catalog, store: createDrawStore({}, null) });
  const table = root.querySelector('.dw-table')!;
  expect(table.getAttribute('role')).toBe('grid');
  expect(table.getAttribute('aria-label')).toBe('Mesa 24 × 12 m');
  expect(root.querySelectorAll('.dw-table [role="row"]').length).toBe(12);
  expect(root.querySelectorAll('.dw-cell').length).toBe(288);
  expect(cell(root, 26).getAttribute('aria-label')).toBe('Vazio · coluna 3 linha 2');
  expect(root.querySelectorAll('.dw-cell[tabindex="0"]').length).toBe(1);
  expect(root.querySelector('.dw-hint')!.textContent).toBe('Mesa vazia — escolhe Pintar e clica nos quadrados.');
  expect(root.querySelector<HTMLButtonElement>('#dw-send')!.disabled).toBe(true);
  expect(root.querySelector('#dw-name')!.getAttribute('placeholder')).toBe('ex.: IAPMEI Batalha 2026');
  expect(root.querySelector('label[for="dw-name"]')!.textContent).toBe('Projeto');
});

test('ferramenta Mover: pointerdown/move não pintam; a mesa ganha .is-move (e perde-a ao voltar a Pintar)', () => {
  const store = createDrawStore({}, null);
  mountDraw(root, { catalog, store });
  const table = root.querySelector<HTMLElement>('.dw-table')!;
  expect(table.classList.contains('is-move')).toBe(false);
  const mover = root.querySelector<HTMLButtonElement>('[data-tool="move"]')!;
  expect(mover.textContent).toBe('Mover');
  expect(mover.querySelector('svg')).not.toBeNull();
  mover.click();
  expect(store.get().tool).toBe('move');
  expect(mover.getAttribute('aria-pressed')).toBe('true');
  expect(table.classList.contains('is-move')).toBe(true);
  drag(root, [50, 51, 52]);
  pointer('pointerdown', cell(root, 60), { pointerType: 'touch' });
  pointer('pointerup', table, { pointerType: 'touch' });
  expect(on(root)).toEqual([]);
  expect(store.get().layout.cells).toEqual([]);
  root.querySelector<HTMLButtonElement>('[data-tool="paint"]')!.click();
  expect(table.classList.contains('is-move')).toBe(false);
  drag(root, [50, 51]);
  expect(on(root)).toEqual([50, 51]);
});

test('arrastar pinta 3 células, uma vez cada; Sinal: c-0 e número 1 no início do circuito', () => {
  const store = createDrawStore({}, null);
  const fn = vi.fn();
  store.subscribe(fn);
  mountDraw(root, { catalog, store });
  const cells0 = [...root.querySelectorAll('.dw-cell')];
  drag(root, [50, 51, 51, 52]);
  expect(on(root)).toEqual([50, 51, 52]);
  expect(fn).toHaveBeenCalledTimes(3);
  expect(cell(root, 51).getAttribute('aria-label')).toBe('Tile pintado · coluna 4 linha 3 · circuito 1');
  // Sinal (defeito): ecrã 3 × 1, coluna par de baixo para cima → início na primeira coluna.
  expect(cell(root, 50).classList.contains('c-0')).toBe(true);
  expect(cell(root, 50).textContent).toBe('1');
  // Como no artboard: o número em todos os tiles do circuito.
  expect(cell(root, 51).textContent).toBe('1');
  expect(cell(root, 52).textContent).toBe('1');
  expect(root.querySelector('.dw-hint')!.textContent).toBe(
    '1 ecrã · 1 circuito · 1× NovaStar MCTRL 4K · cada ecrã é um conjunto de tiles ligados entre si',
  );
  expect(root.querySelector<HTMLButtonElement>('#dw-send')!.disabled).toBe(false);
  // Os 288 botões são os mesmos (não se recria a mesa).
  expect([...root.querySelectorAll('.dw-cell')].every((b, i) => b === cells0[i])).toBe(true);
  // Mover sem botão premido não pinta.
  const spy = vi.spyOn(document, 'elementFromPoint').mockReturnValue(cell(root, 60));
  pointer('pointermove', root.querySelector('.dw-table')!);
  spy.mockRestore();
  expect(cell(root, 60).classList.contains('is-on')).toBe(false);
});

test('vistas: Power mostra L1, Plano marca acima do stock; legenda muda', () => {
  const store = createDrawStore({}, null);
  mountDraw(root, { catalog, store });
  drag(root, [50, 51, 52]);
  (root.querySelector('[data-view="power"]') as HTMLButtonElement).click();
  expect(store.get().view).toBe('power');
  expect(root.querySelector('[data-view="power"]')!.getAttribute('aria-pressed')).toBe('true');
  expect(cell(root, 51).classList.contains('ph-0')).toBe(true);
  expect(cell(root, 51).textContent).toBe('L1');
  expect(root.querySelector('.dw-legend')!.textContent).toBe('L1 âmbar · L2 azul · L3 verde · CE1+2 = L1, CE3+4 = L2, CE5+6 = L3');
  (root.querySelector('[data-view="plano"]') as HTMLButtonElement).click();
  expect(cell(root, 51).textContent).toBe('');
  expect(root.querySelector('.dw-legend')!.textContent).toBe('branco = tile em stock · vermelho = acima do stock');
  expect(root.querySelectorAll('.is-over').length).toBe(0);
  // Unillumin (stock 80) com 90 tiles: 10 a vermelho.
  for (let i = 100; i < 190; i++) store.paint(i, true);
  for (const i of [50, 51, 52]) store.paint(i, false);
  (root.querySelector('[data-brand="uni"]') as HTMLButtonElement).click();
  expect(root.querySelectorAll('.dw-cell.is-on').length).toBe(90);
  expect(root.querySelectorAll('.dw-cell.is-over').length).toBe(10);
  (root.querySelector('[data-view="sinal"]') as HTMLButtonElement).click();
  expect(root.querySelector('.dw-legend')!.textContent).toBe('cor + número = circuito de sinal · coluna a coluna, serpentina');
  expect(root.querySelectorAll('.is-over').length).toBe(0);
});

test('Apagar remove por arrasto', () => {
  const store = createDrawStore({}, null);
  mountDraw(root, { catalog, store });
  drag(root, [50, 51, 52]);
  (root.querySelector('[data-tool="erase"]') as HTMLButtonElement).click();
  expect(store.get().tool).toBe('erase');
  drag(root, [51, 52]);
  expect(on(root)).toEqual([50]);
  expect(cell(root, 51).getAttribute('aria-label')).toBe('Vazio · coluna 4 linha 3');
});

test('teclado: setas movem o foco (roving tabindex), Espaço e Enter alternam', () => {
  mountDraw(root, { catalog, store: createDrawStore({}, null) });
  const first = cell(root, 0);
  expect(first.tabIndex).toBe(0);
  first.focus();
  first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(document.activeElement).toBe(cell(root, 1));
  expect(cell(root, 1).tabIndex).toBe(0);
  expect(first.tabIndex).toBe(-1);
  cell(root, 1).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  expect(document.activeElement).toBe(cell(root, 25));
  cell(root, 25).dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  expect(on(root)).toEqual([25]);
  cell(root, 25).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(on(root)).toEqual([]);
  // Nas margens não sai da mesa.
  cell(root, 25).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  cell(root, 24).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  expect(document.activeElement).toBe(cell(root, 24));
});

test('tiles por porta: − / + entre 4 e 16', () => {
  const store = createDrawStore({}, null);
  mountDraw(root, { catalog, store });
  const less = root.querySelector<HTMLButtonElement>('[data-step="max-"]')!;
  const more = root.querySelector<HTMLButtonElement>('[data-step="max+"]')!;
  expect(root.querySelector('#dw-maxport')!.textContent).toBe('16');
  expect(more.disabled).toBe(true);
  less.click();
  expect(root.querySelector('#dw-maxport')!.textContent).toBe('15');
  for (let k = 0; k < 20; k++) less.click();
  expect(store.get().layout.maxPort).toBe(4);
  expect(less.disabled).toBe(true);
});

test('nome do projeto vai para o store', () => {
  const store = createDrawStore({}, null);
  mountDraw(root, { catalog, store });
  const inp = root.querySelector<HTMLInputElement>('#dw-name')!;
  inp.value = 'Batalha';
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  expect(store.get().name).toBe('Batalha');
});

test('Limpar mesa: sem folha com a mesa vazia; com tiles pede confirmação e, confirmada, zera', async () => {
  const store = createDrawStore({}, null);
  mountDraw(root, { catalog, store });
  const clear = root.querySelector<HTMLButtonElement>('#dw-clear')!;
  expect(clear.disabled).toBe(true);
  clear.click();
  expect(document.querySelector('.sheet')).toBeNull();
  drag(root, [50, 51]);
  expect(clear.disabled).toBe(false);
  clear.click();
  expect(document.querySelector('.sheet__title')!.textContent).toBe('Limpar a mesa?');
  expect(document.querySelector('.sheet__text')!.textContent).toBe('Os 2 tiles pintados são apagados.');
  (document.querySelector('#dw-clear-cancel') as HTMLButtonElement).click();
  expect(store.get().layout.cells).toEqual([50, 51]);
  clear.click();
  (document.querySelector('#dw-clear-go') as HTMLButtonElement).click();
  expect(store.get().layout.cells).toEqual([]);
  expect(on(root)).toEqual([]);
});

test('recarregar: mountDraw novo com o mesmo Storage devolve a mesa igual (Review Focus 3)', () => {
  vi.useFakeTimers();
  const storage = memStorage();
  const a = mountDraw(root, { catalog, store: createDrawStore({}, storage) });
  drag(root, [50, 51, 52]);
  (root.querySelector('[data-view="power"]') as HTMLButtonElement).click();
  (root.querySelector('[data-brand="omega"]') as HTMLButtonElement).click();
  root.querySelector<HTMLButtonElement>('[data-step="max-"]')!.click();
  vi.advanceTimersByTime(200);
  a.destroy();
  const root2 = document.createElement('div');
  document.body.append(root2);
  mountDraw(root2, { catalog, store: createDrawStore({}, storage) });
  expect(on(root2)).toEqual([50, 51, 52]);
  expect(root2.querySelector('[data-view="power"]')!.getAttribute('aria-pressed')).toBe('true');
  expect(root2.querySelector('[data-brand="omega"]')!.getAttribute('aria-pressed')).toBe('true');
  expect(root2.querySelector('#dw-maxport')!.textContent).toBe('15');
  expect(cell(root2, 50).textContent).toBe('L1');
});

test('dois ecrãs e uma ponte → um ecrã (Review Focus 1)', () => {
  const store = createDrawStore({}, null);
  mountDraw(root, { catalog, store });
  drag(root, [50, 74]);
  drag(root, [52, 76]);
  expect(root.querySelector('.dw-hint')!.textContent).toMatch(/^2 ecrãs · 2 circuitos/);
  drag(root, [51]);
  // U invertido (3 × 2): a serpentina escolhe o sentido de cada coluna por adjacência e segue contínua — um só circuito.
  expect(root.querySelector('.dw-hint')!.textContent).toMatch(/^1 ecrã · 1 circuito ·/);
});

test('CSP: sem handlers inline nem style escrito', () => {
  const store = createDrawStore({}, null);
  mountDraw(root, { catalog, store });
  drag(root, [50, 51, 52]);
  expect(root.innerHTML).not.toMatch(/ on\w+=/);
  for (const n of root.querySelectorAll('[style]')) expect(n.getAttribute('style')).toMatch(/^(\s*--[\w-]+:\s*[^;]+;?)*\s*$/);
  expect(root.querySelector('aside.dw-panel')).not.toBeNull();
});

test('destroy tira as subscrições', () => {
  const store = createDrawStore({}, null);
  const m = mountDraw(root, { catalog, store });
  m.destroy();
  store.paint(0, true);
  expect(cell(root, 0)?.classList.contains('is-on') ?? false).toBe(false);
});

test('arrasto rápido: duas amostras a 6 colunas na mesma linha pintam as 7 células; diagonal (0,0)→(3,3) pinta 7 ligadas', () => {
  const store = createDrawStore({}, null);
  const fn = vi.fn();
  store.subscribe(fn);
  mountDraw(root, { catalog, store });
  drag(root, [50, 56]); // linha 2: colunas 2 → 8
  expect(on(root)).toEqual([50, 51, 52, 53, 54, 55, 56]);
  expect(fn).toHaveBeenCalledTimes(7);
  // Voltar atrás no mesmo traço não repinta nada (dedupe por traço).
  drag(root, [100, 104, 100]);
  expect(on(root).filter((i) => i >= 100)).toEqual([100, 101, 102, 103, 104]);
  expect(fn).toHaveBeenCalledTimes(12);
  // Apagar também preenche o caminho.
  root.querySelector<HTMLButtonElement>('[data-tool="erase"]')!.click();
  drag(root, [50, 56]);
  expect(on(root)).toEqual([100, 101, 102, 103, 104]);
  root.querySelector<HTMLButtonElement>('[data-tool="paint"]')!.click();
  drag(root, [0, 75]);
  // Diagonal: caminho 4-ligado (x e depois y), sem tiles só em contacto pelo canto.
  expect(on(root).filter((i) => i < 100)).toEqual([0, 1, 25, 26, 50, 51, 75]);
});

test('cellsOnLine: reta em coordenadas de célula, extremos incluídos', () => {
  expect(cellsOnLine(50, 56)).toEqual([50, 51, 52, 53, 54, 55, 56]);
  expect(cellsOnLine(56, 50)).toEqual([56, 55, 54, 53, 52, 51, 50]);
  // Diagonal: 4-ligada (Review Focus 2) — (0,0)→(3,3) são 7 células, cada passo muda coluna OU linha.
  expect(cellsOnLine(0, 75)).toEqual([0, 1, 25, 26, 50, 51, 75]);
  expect(cellsOnLine(75, 0)).toEqual([75, 74, 50, 49, 25, 24, 0]);
  expect(cellsOnLine(3, 24)).toHaveLength(5); // (0,3)→(1,0): 3 + 1 passos
  expect(cellsOnLine(2, 2 + 24 * 5)).toEqual([2, 26, 50, 74, 98, 122]);
  expect(cellsOnLine(7, 7)).toEqual([7]);
  // Declive 1:2 — 4-ligado: 4 + 2 passos, cada um muda só a coluna ou só a linha.
  const l = cellsOnLine(0, 2 * 24 + 4);
  expect(l).toHaveLength(7);
  expect(l[0]).toBe(0);
  expect(l[l.length - 1]).toBe(2 * 24 + 4);
  for (const path of [l, cellsOnLine(0, 75), cellsOnLine(60, 7 * 24 + 1), cellsOnLine(5 * 24 + 20, 24 + 2)]) {
    for (let k = 1; k < path.length; k++) {
      const dc = Math.abs((path[k]! % 24) - (path[k - 1]! % 24));
      const dr = Math.abs(Math.floor(path[k]! / 24) - Math.floor(path[k - 1]! / 24));
      expect(dc + dr).toBe(1);
    }
  }
});

test('arrastar na diagonal pinta um único ecrã ligado (nunca tiles só em contacto pelo canto)', () => {
  const store = createDrawStore({}, null);
  mountDraw(root, { catalog, store });
  drag(root, [0, 75]);
  expect(store.result().screens.length).toBe(1);
  expect(store.get().layout.cells).toEqual([0, 1, 25, 26, 50, 51, 75]);
});

test('aria-label inclui o circuito na vista Sinal e a fase (L1…) na Power; o Plano não leva sufixo', () => {
  const store = createDrawStore({}, null);
  mountDraw(root, { catalog, store });
  // Dois ecrãs de 3 × 1, um por circuito.
  drag(root, [50, 51, 52]);
  drag(root, [122, 123, 124]);
  const base = (i: number) => `Tile pintado · coluna ${(i % 24) + 1} linha ${Math.floor(i / 24) + 1}`;
  const numbers = [50, 51, 52, 122, 123, 124].map((i) => cell(root, i).textContent);
  expect(new Set(numbers)).toEqual(new Set(['1', '2']));
  for (const i of [50, 51, 52, 122, 123, 124]) {
    expect(cell(root, i).getAttribute('aria-label')).toBe(`${base(i)} · circuito ${cell(root, i).textContent}`);
  }
  // Células vazias: sem sufixo.
  expect(cell(root, 60).getAttribute('aria-label')).toBe('Vazio · coluna 13 linha 3');

  root.querySelector<HTMLButtonElement>('[data-view="power"]')!.click();
  for (const i of [50, 51, 52, 122, 123, 124]) {
    expect(cell(root, i).textContent).toMatch(/^L[123]$/);
    expect(cell(root, i).getAttribute('aria-label')).toBe(`${base(i)} · ${cell(root, i).textContent}`);
  }
  expect(cell(root, 60).getAttribute('aria-label')).toBe('Vazio · coluna 13 linha 3');

  root.querySelector<HTMLButtonElement>('[data-view="plano"]')!.click();
  expect(cell(root, 50).getAttribute('aria-label')).toBe(base(50));

  // Voltar ao Sinal repõe o circuito; apagar um tile tira-lhe o sufixo.
  root.querySelector<HTMLButtonElement>('[data-view="sinal"]')!.click();
  expect(cell(root, 50).getAttribute('aria-label')).toBe(`${base(50)} · circuito ${cell(root, 50).textContent}`);
  store.paint(50, false);
  expect(cell(root, 50).getAttribute('aria-label')).toBe('Vazio · coluna 3 linha 3');
});

test('re-render da mesa não corre quando só o nome (ou a ferramenta) muda', () => {
  const store = createDrawStore({}, null);
  mountDraw(root, { catalog, store });
  drag(root, [50, 51]);
  const spy = vi.spyOn(layoutMod, 'detectScreens');
  store.setName('Outro nome');
  store.setTool('erase');
  store.setTool('paint');
  expect(spy).not.toHaveBeenCalled();
  // Mudar a vista refaz a mesa.
  store.setView('power');
  expect(spy).toHaveBeenCalled();
  spy.mockRestore();
});
// ---- Ferramenta Ligar
const lineStore = (cells: number[], manual?: number[][], maxPort = 16) =>
  createDrawStore({ layout: { cols: 24, rows: 12, cells, maxPort, pack: 'h', ...(manual ? { manual } : {}) } }, null);
const pickLink = () => root.querySelector<HTMLButtonElement>('[data-tool="link"]')!.click();

test('barra: 4 ferramentas (Pintar, Apagar, Ligar, Mover); a linha Ligar só aparece com Ligar', () => {
  mountDraw(root, { catalog, store: createDrawStore({}, null) });
  const tools = [...root.querySelectorAll<HTMLButtonElement>('[data-tool]')];
  expect(tools.map((b) => b.dataset.tool)).toEqual(['paint', 'erase', 'link', 'move']);
  expect(tools.map((b) => b.textContent)).toEqual(['Pintar', 'Apagar', 'Ligar', 'Mover']);
  expect(tools[2]!.querySelector('svg')).not.toBeNull();
  const row = root.querySelector<HTMLElement>('.dw-bar__row--link')!;
  expect(row.hidden).toBe(true);
  pickLink();
  expect(row.hidden).toBe(false);
  expect(root.querySelector<HTMLButtonElement>('#dw-link-new')!.textContent).toBe('Novo circuito');
  expect(root.querySelector<HTMLButtonElement>('#dw-link-reset')!.textContent).toBe('Repor automático');
  expect(root.querySelector<HTMLButtonElement>('#dw-link-reset')!.disabled).toBe(true);
  expect(row.textContent).toContain('Toca nos tiles pela ordem do cabo · toca num tile já ligado para cortar aí · solta o dedo para fechar o circuito');
  root.querySelector<HTMLButtonElement>('[data-tool="paint"]')!.click();
  expect(row.hidden).toBe(true);
});

test('Ligar: toque cria circuito; tiles por ligar a cinzento; início e aria-label; Plano passa a Sinal', () => {
  const store = lineStore([50, 51, 52, 74]);
  store.setView('plano');
  mountDraw(root, { catalog, store });
  pickLink();
  expect(store.get().view).toBe('sinal');
  pointer('pointerdown', cell(root, 51));
  pointer('pointerup', root.querySelector('.dw-table')!);
  expect(store.get().layout.manual).toEqual([[51]]);
  expect(cell(root, 51).classList.contains('is-start')).toBe(true);
  expect(cell(root, 51).classList.contains('c-0')).toBe(true);
  expect(cell(root, 51).getAttribute('aria-label')).toBe('Tile pintado · coluna 4 linha 3 · circuito 1 · início');
  for (const i of [50, 52, 74]) {
    expect(cell(root, i).classList.contains('is-unlinked')).toBe(true);
    expect(cell(root, i).classList.contains('is-start')).toBe(false);
    expect(cell(root, i).textContent).toBe('');
    expect(cell(root, i).getAttribute('aria-label')!.endsWith(' · por ligar')).toBe(true);
  }
  // Um toque simples deixa o circuito aberto: o seguinte adjacente continua-o.
  pointer('pointerdown', cell(root, 52));
  pointer('pointerup', root.querySelector('.dw-table')!);
  expect(store.get().layout.manual).toEqual([[51, 52]]);
  expect(cell(root, 52).classList.contains('is-start')).toBe(false);
  expect(cell(root, 52).textContent).toBe('1');
  // Power: L1 e o tile por ligar continua cinzento.
  (root.querySelector('[data-view="power"]') as HTMLButtonElement).click();
  expect(cell(root, 51).textContent).toBe('L1');
  expect(cell(root, 50).classList.contains('is-unlinked')).toBe(true);
  expect(root.querySelector<HTMLButtonElement>('#dw-link-reset')!.disabled).toBe(false);
});

test('Ligar: arrasto por 3 células fecha o circuito ao largar; o toque seguinte começa outro', () => {
  const store = lineStore([50, 51, 52, 53]);
  mountDraw(root, { catalog, store });
  pickLink();
  drag(root, [50, 51, 52]);
  expect(store.get().layout.manual).toEqual([[50, 51, 52]]);
  pointer('pointerdown', cell(root, 53));
  pointer('pointerup', root.querySelector('.dw-table')!);
  expect(store.get().layout.manual).toEqual([[50, 51, 52], [53]]);
});

test('Ligar: toque noutro tile já ligado corta aí; teclado Espaço/Enter liga e Esc fecha', () => {
  const store = lineStore([50, 51, 52], [[50, 51, 52]]);
  mountDraw(root, { catalog, store });
  pickLink();
  pointer('pointerdown', cell(root, 51));
  pointer('pointerup', root.querySelector('.dw-table')!);
  expect(store.get().layout.manual).toEqual([[50]]);
  const key = (k: string, i: number) => cell(root, i).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  key(' ', 51);
  expect(store.get().layout.manual).toEqual([[50], [51]]);
  key('Enter', 52);
  expect(store.get().layout.manual).toEqual([[50], [51, 52]]);
  key('Escape', 52);
  key(' ', 50);
  expect(store.get().layout.manual).toEqual([[51, 52]]);
});

test('Ligar: avisos de limite por porta e de salto; Novo circuito fecha', () => {
  const store = lineStore([50, 51, 52, 53, 100], undefined, 2);
  mountDraw(root, { catalog, store });
  pickLink();
  const click = (i: number) => {
    pointer('pointerdown', cell(root, i));
    pointer('pointerup', root.querySelector('.dw-table')!);
  };
  click(50);
  click(51);
  click(52);
  expect(document.querySelector('.toast__msg')!.textContent).toBe('Limite de 2 tiles por porta — novo circuito');
  click(100);
  expect(document.querySelector('.toast__msg')!.textContent).toBe('Tile não adjacente — novo circuito');
  expect(store.get().layout.manual).toEqual([[50, 51], [52], [100]]);
  root.querySelector<HTMLButtonElement>('#dw-link-new')!.click();
  click(53);
  expect(store.get().layout.manual).toEqual([[50, 51], [52], [100], [53]]);
});

test('Repor automático: folha de confirmação; Repor apaga o manual e avisa', () => {
  const store = lineStore([50, 51], [[50, 51]]);
  mountDraw(root, { catalog, store });
  pickLink();
  const reset = root.querySelector<HTMLButtonElement>('#dw-link-reset')!;
  expect(reset.disabled).toBe(false);
  reset.click();
  expect(document.querySelector('.sheet__title')!.textContent).toBe('Repor as ligações automáticas?');
  expect(document.querySelector('.sheet__text')!.textContent).toBe('O desenho manual dos circuitos perde-se.');
  (document.querySelector('#dw-reset-cancel') as HTMLButtonElement).click();
  expect(store.get().layout.manual).toEqual([[50, 51]]);
  reset.click();
  (document.querySelector('#dw-reset-go') as HTMLButtonElement).click();
  expect('manual' in store.get().layout).toBe(false);
  expect(reset.disabled).toBe(true);
  expect(document.querySelector('.toast__msg')!.textContent).toBe('Ligações automáticas repostas');
  expect(cell(root, 50).classList.contains('is-unlinked')).toBe(false);
});

test('resumo: " · ligações manuais em E1" e " · 2 tiles por ligar" (is-warn); sem manual não aparecem', () => {
  const store = lineStore([50, 51, 52, 53]);
  mountDraw(root, { catalog, store });
  const hint = root.querySelector<HTMLElement>('.dw-hint')!;
  expect(hint.textContent).not.toContain('ligações manuais');
  expect(hint.querySelector('.is-warn')).toBeNull();
  store.link(50);
  store.link(51);
  expect(hint.textContent).toContain(' · ligações manuais em E1');
  expect(hint.textContent!.endsWith(' · 2 tiles por ligar')).toBe(true);
  expect(hint.querySelector('.is-warn')!.textContent).toBe(' · 2 tiles por ligar');
  expect(root.querySelector<HTMLButtonElement>('#dw-send')!.disabled).toBe(false);
  store.link(52);
  store.link(53);
  expect(hint.textContent!.endsWith(' · ligações manuais em E1')).toBe(true);
  expect(hint.querySelector('.is-warn')).toBeNull();
});

test('resumo: lista os ecrãs manuais (E2; depois E1, E2); o ecrã automático não conta por ligar', () => {
  const store = lineStore([50, 51, 60, 61]);
  mountDraw(root, { catalog, store });
  const hint = root.querySelector<HTMLElement>('.dw-hint')!;
  store.link(60);
  expect(hint.textContent).toContain(' · ligações manuais em E2');
  expect(hint.textContent).not.toContain('E1');
  expect(hint.textContent).toContain(' · 1 tile por ligar');
  store.link(61);
  store.link(50);
  store.link(51);
  expect(hint.textContent!.endsWith(' · ligações manuais em E1, E2')).toBe(true);
  expect(hint.querySelector('.is-warn')).toBeNull();
});

test('Ligar: pointercancel comporta-se como pointerup (arrasto fecha; toque simples deixa aberto)', () => {
  const store = lineStore([50, 51, 52, 53]);
  mountDraw(root, { catalog, store });
  pickLink();
  const table = root.querySelector<HTMLElement>('.dw-table')!;
  // Arrasto de 2 células interrompido: fecha o circuito, o toque seguinte (adjacente) começa outro.
  pointer('pointerdown', cell(root, 50));
  const spy = vi.spyOn(document, 'elementFromPoint').mockReturnValue(cell(root, 51));
  pointer('pointermove', table, { clientX: 1, clientY: 1 });
  spy.mockRestore();
  pointer('pointercancel', table);
  expect(store.get().layout.manual).toEqual([[50, 51]]);
  pointer('pointerdown', cell(root, 52));
  pointer('pointerup', table);
  expect(store.get().layout.manual).toEqual([[50, 51], [52]]);
  // Toque simples cancelado: o circuito continua aberto.
  pointer('pointerdown', cell(root, 53));
  pointer('pointercancel', table);
  expect(store.get().layout.manual).toEqual([[50, 51], [52, 53]]);
  // Depois do cancelamento não há traço pendente: um movimento solto não liga nada.
  const spy2 = vi.spyOn(document, 'elementFromPoint').mockReturnValue(cell(root, 50));
  pointer('pointermove', table, { clientX: 2, clientY: 2 });
  spy2.mockRestore();
  expect(store.get().layout.manual).toEqual([[50, 51], [52, 53]]);
});

test('Ligar: arrastar por cima de um tile já ligado fecha o circuito e termina o traço (não corta); um toque nele corta', () => {
  const store = lineStore([50, 51, 52, 53, 54], [[52, 53, 54]]);
  mountDraw(root, { catalog, store });
  pickLink();
  // 50 → 51 → 52 (já ligado) → 53: o circuito [50,51] fecha em 52, o resto do traço é ignorado.
  drag(root, [50, 51, 52, 53]);
  expect(store.get().layout.manual).toEqual([[52, 53, 54], [50, 51]]);
  // O circuito que continha 52 ficou intacto e nada continua aberto: o toque seguinte noutro tile livre começa outro.
  // Toque simples num tile ligado continua a cortar aí.
  pointer('pointerdown', cell(root, 53));
  pointer('pointerup', root.querySelector('.dw-table')!);
  expect(store.get().layout.manual).toEqual([[52], [50, 51]]);
});

test('Ligar: a primeira célula do traço ainda corta (arrasto a começar num tile ligado)', () => {
  const store = lineStore([50, 51, 52], [[50, 51, 52]]);
  mountDraw(root, { catalog, store });
  pickLink();
  drag(root, [51, 52]);
  // 51 corta o circuito antes de si (fica [50]); 52 já não está ligado e começa um circuito novo.
  expect(store.get().layout.manual).toEqual([[50], [52]]);
});

// ---- Ecrã estreito (Task 3b): marca, tiles por porta e vista vão para um <details> depois da mesa.

test('barra compacta: node só com ferramentas; more = details.dw-more fechado com os 3 segmentos', () => {
  localStorage.removeItem('slc.draw.more');
  const store = createDrawStore({}, null, catalog);
  const tb = createToolbar(store, catalog, { compact: true });
  expect(tb.node.querySelectorAll('[data-tool]').length).toBe(4);
  expect(tb.node.querySelector('[data-brand]')).toBeNull();
  expect(tb.node.querySelector('[data-view]')).toBeNull();
  expect(tb.node.querySelector('[data-step]')).toBeNull();
  expect(tb.node.querySelector('.dw-bar__row--link')).not.toBeNull();
  expect(tb.node.textContent).not.toContain('1 quadrado = 1 tile');
  const more = tb.more!;
  expect(more.tagName).toBe('DETAILS');
  expect(more.classList.contains('dw-more')).toBe(true);
  expect(more.open).toBe(false);
  expect(more.querySelector('summary')!.textContent).toBe('Marca, tiles por porta e vista');
  expect(more.querySelectorAll('[data-brand]').length).toBe(catalog.brands.length);
  expect(more.querySelectorAll('[data-view]').length).toBe(3);
  expect(more.querySelector('[data-step="max+"]')).not.toBeNull();
  expect(more.querySelector('#dw-maxport')).not.toBeNull();
});

test('barra compacta: abrir o details grava slc.draw.more; com 1 nasce aberto', () => {
  localStorage.removeItem('slc.draw.more');
  const store = createDrawStore({}, null, catalog);
  const tb = createToolbar(store, catalog, { compact: true });
  tb.more!.open = true;
  tb.more!.dispatchEvent(new Event('toggle'));
  expect(localStorage.getItem('slc.draw.more')).toBe('1');
  expect(createToolbar(store, catalog, { compact: true }).more!.open).toBe(true);
  tb.more!.open = false;
  tb.more!.dispatchEvent(new Event('toggle'));
  expect(localStorage.getItem('slc.draw.more')).not.toBe('1');
  expect(createToolbar(store, catalog, { compact: true }).more!.open).toBe(false);
});

test('barra compacta: update(s) reflete marca, vista e tiles por porta dentro de more', () => {
  const store = createDrawStore({}, null, catalog);
  const tb = createToolbar(store, catalog, { compact: true });
  const other = catalog.brands[1]!.id;
  store.setBrand(other);
  store.setView('power');
  store.setMaxPort(12);
  tb.update(store.get());
  expect(tb.more!.querySelector(`[data-brand="${other}"]`)!.getAttribute('aria-pressed')).toBe('true');
  expect(tb.more!.querySelector('[data-view="power"]')!.getAttribute('aria-pressed')).toBe('true');
  expect(tb.more!.querySelector('#dw-maxport')!.textContent).toBe('12');
});

test('barra larga: more é null e node tem tudo (como antes)', () => {
  const store = createDrawStore({}, null, catalog);
  const tb = createToolbar(store, catalog);
  expect(tb.more).toBeNull();
  expect(tb.node.querySelectorAll('[data-brand]').length).toBe(catalog.brands.length);
  expect(tb.node.querySelectorAll('[data-view]').length).toBe(3);
  expect(tb.node.querySelector('[data-step="max+"]')).not.toBeNull();
  expect(tb.node.textContent).toContain('1 quadrado = 1 tile');
});

function withMedia(narrow: boolean, fn: () => void): void {
  const orig = window.matchMedia;
  window.matchMedia = ((q: string) => ({ matches: narrow && q.includes('max-width'), media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
  try {
    fn();
  } finally {
    window.matchMedia = orig;
  }
}
const before = (a: Element, b: Element): boolean => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

test('vista estreita: cabeçalho, barra, mesa, details, painel; larga: ordem atual sem details', () => {
  withMedia(true, () => {
    mountDraw(root, { catalog, store: createDrawStore({}, null, catalog) });
    const head = root.querySelector('.dw-head')!;
    const bar = root.querySelector('.dw-bar')!;
    const board = root.querySelector('.dw-board')!;
    const more = root.querySelector('details.dw-more')!;
    const panel = root.querySelector('.dw-panel')!;
    expect(before(head, bar) && before(bar, board) && before(board, more) && before(more, panel)).toBe(true);
    // Mudar de vista dentro do details atualiza a mesa sem fechar o details.
    (more as HTMLDetailsElement).open = true;
    more.querySelector<HTMLButtonElement>('[data-view="power"]')!.click();
    expect((more as HTMLDetailsElement).open).toBe(true);
    expect(more.querySelector('[data-view="power"]')!.getAttribute('aria-pressed')).toBe('true');
  });
  root.replaceChildren();
  withMedia(false, () => {
    mountDraw(root, { catalog, store: createDrawStore({}, null, catalog) });
    expect(root.querySelector('details.dw-more')).toBeNull();
    expect(root.querySelector('.dw-bar [data-brand]')).not.toBeNull();
    expect(before(root.querySelector('.dw-bar')!, root.querySelector('.dw-board')!)).toBe(true);
  });
});
