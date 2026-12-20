import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { normalizeLayout } from '../src/core/layout';
import type { Catalog, Layout } from '../src/core/types';
import { getCatalog } from '../src/data/catalog';
import { createDrawStore, DRAW_KEY } from '../src/ui/draw/store';

/** Storage falso em memória (o mesmo objeto simula "recarregar a página"). */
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

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('defeitos: mesa vazia 24 × 12, 16 por porta, primeira marca, Pintar, vista Sinal', () => {
  const s = createDrawStore({}, null);
  const st = s.get();
  expect(st.layout).toEqual({ cols: 24, rows: 12, cells: [], maxPort: 16, pack: 'h', redundancy: 'ports' });
  expect(st.brandId).toBe('reto');
  expect(st.tool).toBe('paint');
  expect(st.view).toBe('sinal');
  expect(st.name).toBe('');
  expect(s.result().tt).toBe(0);
});

test('paint e clear; notifica os subscritores e ignora pinturas sem mudança', () => {
  const s = createDrawStore({}, null);
  const fn = vi.fn();
  s.subscribe(fn);
  s.paint(5, true);
  s.paint(3, true);
  expect(s.get().layout.cells).toEqual([3, 5]);
  expect(fn).toHaveBeenCalledTimes(2);
  const before = s.get().layout;
  s.paint(3, true);
  expect(s.get().layout).toBe(before);
  expect(fn).toHaveBeenCalledTimes(2);
  s.paint(3, false);
  expect(s.get().layout.cells).toEqual([5]);
  s.clear();
  expect(s.get().layout.cells).toEqual([]);
  expect(fn).toHaveBeenCalledTimes(4);
});

test('result() memoizado por layout + marca', () => {
  const s = createDrawStore({}, null);
  s.paint(0, true);
  const r1 = s.result();
  expect(r1.tt).toBe(1);
  expect(s.result()).toBe(r1);
  s.set({ view: 'power', tool: 'erase', name: 'X' });
  expect(s.result()).toBe(r1);
  s.setBrand('uni');
  const r2 = s.result();
  expect(r2).not.toBe(r1);
  expect(r2.stock.brand.id).toBe('uni');
  s.paint(1, true);
  expect(s.result()).not.toBe(r2);
  expect(s.result().tt).toBe(2);
});

test('maxPort limitado a 4–16; pack h/v', () => {
  const s = createDrawStore({}, null);
  s.setMaxPort(2);
  expect(s.get().layout.maxPort).toBe(4);
  s.setMaxPort(99);
  expect(s.get().layout.maxPort).toBe(16);
  s.setMaxPort(9.6);
  expect(s.get().layout.maxPort).toBe(10);
  s.setPack('v');
  expect(s.get().layout.pack).toBe('v');
  // Marca desconhecida é ignorada.
  s.setBrand('nada');
  expect(s.get().brandId).toBe('reto');
});

test('rascunho: grava (debounce 150 ms) e relê do mesmo Storage', () => {
  const storage = memStorage();
  const a = createDrawStore({}, storage);
  a.paint(30, true);
  a.paint(31, true);
  a.setMaxPort(8);
  a.setPack('v');
  a.setBrand('omega');
  a.set({ view: 'plano', tool: 'erase', name: 'IAPMEI Batalha 2026' });
  expect(storage.getItem(DRAW_KEY)).toBeNull();
  vi.advanceTimersByTime(150);
  expect(storage.getItem(DRAW_KEY)).not.toBeNull();
  const b = createDrawStore({}, storage);
  expect(b.get()).toEqual(a.get());
  expect(b.result().tt).toBe(2);
});

test('ferramenta Mover fica no rascunho', () => {
  const storage = memStorage();
  const a = createDrawStore({}, storage);
  a.setTool('move');
  a.flush();
  expect(createDrawStore({}, storage).get().tool).toBe('move');
});

test('flush grava logo', () => {
  const storage = memStorage();
  const a = createDrawStore({}, storage);
  a.paint(7, true);
  a.flush();
  expect(JSON.parse(storage.getItem(DRAW_KEY) as string).layout.cells).toEqual([7]);
});

test('rascunho inválido é ignorado', () => {
  const storage = memStorage();
  storage.setItem(DRAW_KEY, '{nada');
  expect(createDrawStore({}, storage).get().layout.cells).toEqual([]);
  storage.setItem(DRAW_KEY, JSON.stringify({ layout: { cols: 10, rows: 12, cells: [1], maxPort: 16, pack: 'h' }, brandId: 'uni' }));
  const s = createDrawStore({}, storage);
  expect(s.get().layout.cells).toEqual([]);
  expect(s.get().brandId).toBe('reto');
  storage.setItem(DRAW_KEY, JSON.stringify({ layout: { cols: 24, rows: 12, cells: [400], maxPort: 16, pack: 'h' } }));
  expect(createDrawStore({}, storage).get().layout.cells).toEqual([]);
  // Campos soltos inválidos caem para o defeito sem perder a mesa.
  storage.setItem(
    DRAW_KEY,
    JSON.stringify({ layout: { cols: 24, rows: 12, cells: [2, 1], maxPort: 6, pack: 'v' }, brandId: 'nada', tool: 'x', view: 'y', name: 4 }),
  );
  const t = createDrawStore({}, storage).get();
  expect(t.layout).toEqual({ cols: 24, rows: 12, cells: [1, 2], maxPort: 6, pack: 'v', redundancy: 'ports' });
  expect(t.brandId).toBe('reto');
  expect(t.tool).toBe('paint');
  expect(t.view).toBe('sinal');
  expect(t.name).toBe('');
});

test('Storage que falha não rebenta', () => {
  const bad = memStorage();
  bad.getItem = () => {
    throw new Error('x');
  };
  bad.setItem = () => {
    throw new Error('quota');
  };
  const s = createDrawStore({}, bad);
  s.paint(1, true);
  expect(() => s.flush()).not.toThrow();
});

test('contexto de edição: persiste no rascunho e volta ao recarregar; Limpar e discardDraft apagam-no', () => {
  const storage = memStorage();
  const s = createDrawStore({}, storage);
  expect(s.get().editing).toBeNull();
  s.paint(5, true);
  s.setEditing({ id: 'p-1', name: 'Feira' });
  vi.runAllTimers();
  expect(JSON.parse(storage.getItem(DRAW_KEY)!).editing).toEqual({ id: 'p-1', name: 'Feira' });
  // Recarregar: o mesmo storage devolve a mesa e o projeto em edição.
  const again = createDrawStore({}, storage);
  expect(again.get().editing).toEqual({ id: 'p-1', name: 'Feira' });
  again.clear();
  expect(again.get().editing).toBeNull();
  again.paint(1, true);
  again.setEditing({ id: 'p-2', name: 'Outra' });
  again.discardDraft();
  expect(again.get().editing).toBeNull();
});

test('contexto de edição inválido no rascunho é ignorado (fica a mesa)', () => {
  const storage = memStorage();
  for (const editing of [{ id: 3, name: 'x' }, 'p-1', { id: '', name: 'x' }, { id: 'p-1' }]) {
    storage.setItem(DRAW_KEY, JSON.stringify({ layout: { cols: 24, rows: 12, cells: [1], maxPort: 16, pack: 'h' }, editing }));
    const s = createDrawStore({}, storage);
    expect(s.get().layout.cells).toEqual([1]);
    expect(s.get().editing).toBeNull();
  }
});

test('brandId valida-se contra o catálogo passado, não o global', () => {
  const g = getCatalog();
  const base = g.brands[0]!;
  // Catálogo próprio: nenhuma das marcas do global (`reto`…), só estas duas.
  const own: Catalog = { ...g, brands: [{ ...base, id: 'so-aqui' }, { ...base, id: 'tambem-aqui' }] };

  // Defeito: a primeira marca do catálogo passado.
  expect(createDrawStore({}, null, own).get().brandId).toBe('so-aqui');
  // Inicial: uma marca do global que o catálogo passado não tem cai para a primeira; uma do passado vale.
  expect(createDrawStore({ brandId: 'reto' }, null, own).get().brandId).toBe('so-aqui');
  expect(createDrawStore({ brandId: 'tambem-aqui' }, null, own).get().brandId).toBe('tambem-aqui');
  // set / setBrand: ignoram a marca do global.
  const s = createDrawStore({ brandId: 'tambem-aqui' }, null, own);
  s.setBrand('reto');
  expect(s.get().brandId).toBe('tambem-aqui');
  s.set({ brandId: 'reto' });
  expect(s.get().brandId).toBe('tambem-aqui');
  s.setBrand('so-aqui');
  expect(s.get().brandId).toBe('so-aqui');

  // Rascunho gravado com a marca de outro catálogo: ignorada; a de este, aceite.
  const st = memStorage();
  const layout = { cols: 24, rows: 12, cells: [], maxPort: 16, pack: 'h' };
  st.setItem(DRAW_KEY, JSON.stringify({ layout, brandId: 'reto' }));
  expect(createDrawStore({}, st, own).get().brandId).toBe('so-aqui');
  st.setItem(DRAW_KEY, JSON.stringify({ layout, brandId: 'tambem-aqui' }));
  expect(createDrawStore({}, st, own).get().brandId).toBe('tambem-aqui');
  // E o mesmo rascunho com o catálogo global: `tambem-aqui` não existe lá.
  expect(createDrawStore({}, st, g).get().brandId).toBe(g.brands[0]!.id);
});

// ---- Ferramenta Ligar
const lineLayout = (cells: number[], maxPort = 16, manual?: number[][]) => ({
  cols: 24, rows: 12, cells, maxPort, pack: 'h' as const, ...(manual ? { manual } : {}),
});

test('link: máquina de estados (cap, não pintado, cortar, recomeçar, salto)', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2, 3, 28], 3) }, null);
  expect(s.link(0)).toBe('started');
  expect(s.lastReason).toBeNull();
  expect(s.link(1)).toBe('added');
  expect(s.link(2)).toBe('added');
  expect(s.link(3)).toBe('started');
  expect(s.lastReason).toBe('cap');
  expect(s.get().layout.manual).toEqual([[0, 1, 2], [3]]);
  expect(s.link(24)).toBe('closed');
  expect(s.get().layout.manual).toEqual([[0, 1, 2], [3]]);
  // 2.2 (fix 2): cortar mantém o tile tocado e o circuito continua aberto a partir dele.
  expect(s.link(1)).toBe('cut');
  expect(s.get().layout.manual).toEqual([[0, 1], [3]]);
  expect(s.link(2)).toBe('added');
  expect(s.lastReason).toBeNull();
  expect(s.get().layout.manual).toEqual([[0, 1, 2], [3]]);
  expect(s.link(28)).toBe('started');
  expect(s.lastReason).toBe('jump');
  expect(s.get().layout.manual).toEqual([[0, 1, 2], [3], [28]]);
});

test('link: cortar no primeiro tile deixa [tile] aberto (nunca apaga); linkEnd fecha', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2]) }, null);
  s.link(0);
  s.link(1);
  s.linkEnd();
  expect(s.link(2)).toBe('started');
  expect(s.get().layout.manual).toEqual([[0, 1], [2]]);
  expect(s.link(0)).toBe('cut');
  expect(s.get().layout.manual).toEqual([[0], [2]]);
  // Fica aberto no tile tocado: o vizinho volta a acrescentar.
  expect(s.link(1)).toBe('added');
  expect(s.get().layout.manual).toEqual([[0, 1], [2]]);
  // Um circuito de 1 tile tocado fica igual.
  expect(s.link(2)).toBe('cut');
  expect(s.get().layout.manual).toEqual([[0, 1], [2]]);
});

test('link: tile já ligado corta mesmo com circuito aberto e continua a partir dele', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2, 3]) }, null);
  s.link(0);
  s.link(1);
  s.link(2);
  expect(s.link(1)).toBe('cut');
  expect(s.get().layout.manual).toEqual([[0, 1]]);
  // Aberto em 1: o seguinte vizinho continua o mesmo circuito.
  expect(s.link(2)).toBe('added');
  expect(s.get().layout.manual).toEqual([[0, 1, 2]]);
});

test('paint/setMaxPort/clear passam pelo pruneManual; resetManual e setTool', () => {
  const a = createDrawStore({ layout: lineLayout([0, 1, 2, 3], 16, [[0, 1, 2, 3]]) }, null);
  a.paint(2, false);
  expect(a.get().layout.manual).toEqual([[0, 1], [3]]);
  a.paint(2, true);
  expect(a.get().layout.manual).toEqual([[0, 1], [3]]);

  const b = createDrawStore({ layout: lineLayout([0, 1, 2, 3, 4, 5], 16, [[0, 1, 2, 3, 4, 5]]) }, null);
  b.setMaxPort(4);
  expect(b.get().layout.manual).toEqual([[0, 1, 2, 3], [4, 5]]);
  b.resetManual();
  expect('manual' in b.get().layout).toBe(false);
  expect(b.get().layout.maxPort).toBe(4);

  const c = createDrawStore({ layout: lineLayout([0, 1], 16, [[0, 1]]) }, null);
  c.clear();
  expect('manual' in c.get().layout).toBe(false);

  const d = createDrawStore({ view: 'plano' }, null);
  d.setTool('link');
  expect(d.get().tool).toBe('link');
  expect(d.get().view).toBe('sinal');
  d.setView('power');
  d.setTool('paint');
  d.setTool('link');
  expect(d.get().view).toBe('power');
});

test('setTool fecha o circuito aberto', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2]) }, null);
  s.setTool('link');
  s.link(0);
  s.setTool('paint');
  s.setTool('link');
  expect(s.link(1)).toBe('started');
  expect(s.get().layout.manual).toEqual([[0], [1]]);
});

test('rascunho guarda e repõe manual; resultado usa-o', () => {
  const st = memStorage();
  const s = createDrawStore({ layout: lineLayout([0, 1, 24, 25]) }, st);
  s.setTool('link');
  s.link(0);
  s.link(1);
  s.flush();
  expect(JSON.parse(st.getItem(DRAW_KEY)!).layout.manual).toEqual([[0, 1]]);
  const again = createDrawStore({}, st);
  expect(again.get().layout.manual).toEqual([[0, 1]]);
  expect(again.get().tool).toBe('link');
  expect(again.result().unlinked).toBe(2);
  expect(again.result().circuits).toEqual([2]);
  // Rascunho com manual inválido (célula repetida): ignora a mesa toda.
  st.setItem(DRAW_KEY, JSON.stringify({ layout: lineLayout([0, 1], 16, [[0], [0]]) }));
  expect(createDrawStore({}, st).get().layout.cells).toEqual([]);
});

test('open não fica obsoleto: depois de paint ou setMaxPort o toque seguinte não acrescenta ao circuito errado', () => {
  const a = createDrawStore({ layout: lineLayout([0, 1, 2, 3]) }, null);
  a.link(0);
  a.link(1);
  a.paint(0, false);
  expect(a.get().layout.manual).toEqual([[1]]);
  expect(a.link(2)).toBe('started');
  expect(a.lastReason).toBeNull();
  expect(a.get().layout.manual).toEqual([[1], [2]]);

  const b = createDrawStore({ layout: lineLayout([0, 1, 2, 3, 4, 5]) }, null);
  for (const i of [0, 1, 2, 3, 4]) b.link(i);
  b.setMaxPort(4);
  expect(b.get().layout.manual).toEqual([[0, 1, 2, 3], [4]]);
  expect(b.link(5)).toBe('started');
  expect(b.get().layout.manual).toEqual([[0, 1, 2, 3], [4], [5]]);
});

test('dois ecrãs: cada circuito manual cai no seu ecrã e result() numera globalmente pela ordem dos ecrãs', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 10, 11]) }, null);
  expect(s.link(10)).toBe('started');
  expect(s.link(11)).toBe('added');
  expect(s.link(0)).toBe('started');
  expect(s.lastReason).toBe('jump');
  expect(s.link(1)).toBe('added');
  const r = s.result();
  expect(r.screens.map((x) => x.circuitSizes)).toEqual([[2], [2]]);
  expect(r.circuits).toEqual([2, 2]);
  expect(r.unlinked).toBe(0);
  expect(r.stockOrder).toEqual([[1, 2], [3, 4]]);
});

test('coarse: abre em Mover e ignora a ferramenta do rascunho (o resto do rascunho mantem-se)', () => {
  const st = memStorage();
  const a = createDrawStore({}, st);
  a.paint(4, true);
  a.setName('Sala');
  a.setTool('erase');
  a.flush();
  const fine = createDrawStore({}, st);
  expect(fine.get().tool).toBe('erase');
  const coarse = createDrawStore({}, st, getCatalog(), { coarse: true });
  expect(coarse.get().tool).toBe('move');
  expect(coarse.get().layout.cells).toEqual([4]);
  expect(coarse.get().name).toBe('Sala');
  expect(createDrawStore({}, null, getCatalog(), { coarse: true }).get().tool).toBe('move');
});

test('anular: um traco (begin + 3 paint + end) e 1 entrada', () => {
  const s = createDrawStore({}, null);
  expect(s.canUndo()).toBe(false);
  expect(s.undo()).toBe(false);
  s.beginStroke();
  s.paint(1, true);
  s.paint(2, true);
  s.paint(3, true);
  s.endStroke();
  expect(s.get().layout.cells).toEqual([1, 2, 3]);
  expect(s.canUndo()).toBe(true);
  expect(s.undo()).toBe(true);
  expect(s.get().layout.cells).toEqual([]);
  expect(s.canUndo()).toBe(false);
});

test('anular: fora de um traco cada paint e uma entrada; paint sem mudanca nao conta', () => {
  const s = createDrawStore({}, null);
  s.paint(1, true);
  s.paint(1, true);
  s.paint(2, true);
  s.setMaxPort(8);
  s.setMaxPort(8);
  expect(s.undo()).toBe(true);
  expect(s.get().layout.maxPort).toBe(16);
  expect(s.undo()).toBe(true);
  expect(s.get().layout.cells).toEqual([1]);
  expect(s.undo()).toBe(true);
  expect(s.get().layout.cells).toEqual([]);
  expect(s.undo()).toBe(false);
});

test('cancelStroke a meio reverte sem criar entrada', () => {
  const s = createDrawStore({}, null);
  s.paint(9, true);
  const before = s.canUndo();
  const layout = s.get().layout;
  s.beginStroke();
  s.paint(1, true);
  s.paint(2, true);
  s.cancelStroke();
  expect(s.get().layout).toBe(layout);
  expect(s.canUndo()).toBe(before);
  s.undo();
  expect(s.get().layout.cells).toEqual([]);
  expect(s.canUndo()).toBe(false);
  // Sem mudanca no traco: cancelar nao faz nada.
  s.beginStroke();
  s.cancelStroke();
  expect(s.canUndo()).toBe(false);
});

test('anular depois de resetManual repoe o manual; fecha o circuito aberto', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2]) }, null);
  s.link(0);
  s.link(1);
  s.link(2);
  const manual = s.get().layout.manual;
  expect(manual).toEqual([[0, 1, 2]]);
  s.resetManual();
  expect(s.get().layout.manual).toBeUndefined();
  expect(s.undo()).toBe(true);
  expect(s.get().layout.manual).toEqual([[0, 1, 2]]);
  // `open` foi limpo: o tile seguinte ja ligado corta em vez de continuar.
  expect(s.link(1)).toBe('cut');
});

test('anular depois de clear repoe os tiles e o manual; clear e anulavel', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2, 3]) }, null);
  s.link(0);
  s.link(1);
  const before = s.get().layout;
  s.clear();
  expect(s.get().layout.cells).toEqual([]);
  expect(s.undo()).toBe(true);
  expect(s.get().layout).toBe(before);
  expect(s.get().layout.manual).toEqual([[0, 1]]);
});

test('discardDraft nao limpa a pilha', () => {
  const s = createDrawStore({}, null);
  s.paint(1, true);
  s.discardDraft();
  expect(s.canUndo()).toBe(true);
});

test('pilha limitada a 50: 51 tracos = 50 undos e depois false', () => {
  const s = createDrawStore({}, null);
  for (let i = 0; i < 51; i++) {
    s.beginStroke();
    s.paint(i, true);
    s.endStroke();
  }
  let n = 0;
  while (s.undo()) n++;
  expect(n).toBe(50);
  expect(s.undo()).toBe(false);
  expect(s.get().layout.cells).toEqual([0]);
});

test('o historico nao vai para o rascunho', () => {
  const st = memStorage();
  const a = createDrawStore({}, st);
  a.paint(1, true);
  a.flush();
  expect(st.getItem(DRAW_KEY)).not.toContain('past');
  expect(createDrawStore({}, st).canUndo()).toBe(false);
});

test('anular um link: manual volta a [[0, 1]] (sem aliasing dos circuitos)', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2]) }, null);
  s.link(0);
  s.link(1);
  expect(s.get().layout.manual).toEqual([[0, 1]]);
  const snap = s.get().layout.manual;
  s.link(2);
  expect(s.get().layout.manual).toEqual([[0, 1, 2]]);
  expect(snap).toEqual([[0, 1]]);
  expect(s.undo()).toBe(true);
  expect(s.get().layout.manual).toEqual([[0, 1]]);
});

test('anular um traco de Ligar (begin + 3 link + end): manual desaparece', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2]) }, null);
  s.beginStroke();
  s.link(0);
  s.link(1);
  s.link(2);
  s.endStroke();
  expect(s.get().layout.manual).toEqual([[0, 1, 2]]);
  expect(s.undo()).toBe(true);
  expect(s.get().layout.manual).toBeUndefined();
  expect(s.canUndo()).toBe(false);
});

test('undo fecha o circuito aberto: o link seguinte comeca um circuito novo', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2]) }, null);
  s.link(0);
  s.link(1);
  s.undo();
  expect(s.get().layout.manual).toEqual([[0]]);
  expect(s.link(2)).toBe('started');
});

// ---- Task 2 (2.2): controladora, porta selecionada e cable() ----

const row = (n: number, start = 0): number[] => Array.from({ length: n }, (_, k) => start + k);
/** Mesa com circuitos manuais e as suas portas pedidas. */
const withPorts = (cells: number[], manual: number[][], ports: (number | null)[], maxPort = 16) => ({
  ...lineLayout(cells, maxPort, manual),
  manualPorts: ports,
});

test('defeitos: port null, unit 0; não vão para o rascunho', () => {
  const mem = memStorage();
  const s = createDrawStore({ layout: lineLayout([0, 1]) }, mem);
  expect(s.get().port).toBeNull();
  expect(s.get().unit).toBe(0);
  s.selectPort(3);
  s.setUnit(0);
  s.flush();
  const saved = JSON.parse(mem.getItem(DRAW_KEY) as string) as Record<string, unknown>;
  expect('port' in saved).toBe(false);
  expect('unit' in saved).toBe(false);
});

test('cable: o 1.º toque fixa todos os circuitos automáticos da mesa e corta no tile; depois acrescenta e salta', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2, 3, 30]) }, null);
  s.selectPort(0);
  expect(s.cable(0)).toBe('cut'); // 1.º tile do circuito da P1: fica só [0]; o ecrã B (P2) fica fixo
  expect(s.get().layout.manual).toEqual([[0], [30]]);
  expect(s.get().layout.manualPorts).toEqual([0, 1]);
  expect(s.cable(1)).toBe('added');
  const before = s.get().layout;
  expect(s.cable(3)).toBe('jump'); // 3 está por ligar mas o último é 1
  expect(s.lastReason).toBe('jump');
  expect(s.get().layout).toBe(before);
  // Já manual (fix 2): tocar no 1.º tile mantém-no (nunca apaga) e a porta dele passa a selecionada.
  expect(s.cable(30)).toBe('cut');
  expect(s.get().layout.manual).toEqual([[0, 1], [30]]);
  expect(s.get().layout.manualPorts).toEqual([0, 1]);
  expect(s.get().port).toBe(1);
});

test('cable: o 1.º toque não muda a imagem da mesa (22 circuitos em 2 ecrãs, 2 unidades), só corta o circuito tocado', () => {
  // ecrã A: 12 colunas x 4 linhas, ecrã B: 10 x 4, maxPort 4 -> um circuito por coluna: 12 + 10 = 22 automáticos
  const cells: number[] = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 12; c++) cells.push(r * 24 + c);
    for (let c = 14; c < 24; c++) cells.push(r * 24 + c);
  }
  cells.sort((a, b) => a - b);
  const key = (s: ReturnType<typeof createDrawStore>) => s.result().ports.map((p) => [p.unit, p.port, p.tiles, p.screen]);
  const s = createDrawStore({ layout: lineLayout(cells, 4) }, null);
  const before = key(s);
  expect(before).toHaveLength(22);
  expect(before.map((p) => p[0]).filter((u) => u === 1).length).toBeGreaterThan(0); // 2 unidades
  // 1.º toque no ecrã B (último circuito): o resto, incluindo o ecrã A intocado, mantém exatamente as portas
  const last = s.result().ports[21]!;
  const t0 = last.path![0]!;
  s.selectPort(last.unit * 16 + last.port);
  expect(s.cable(t0.row * 24 + t0.col + 14)).toBe('cut'); // o ecrã B começa na coluna 14
  expect(s.get().layout.manual).toHaveLength(22);
  const afterB = key(s);
  expect(afterB.slice(0, 21)).toEqual(before.slice(0, 21));
  expect(afterB[21]).toEqual([before[21]![0], before[21]![1], 1, before[21]![3]]); // só o tocado perdeu tiles (4 -> 1)
  // noutra mesa, tocar no ecrã A deixa o B igual
  const u = createDrawStore({ layout: lineLayout(cells, 4) }, null);
  const b0 = key(u);
  const first = u.result().ports[0]!.path![0]!;
  u.selectPort(0);
  expect(u.cable(first.row * 24 + first.col)).toBe('cut');
  const a0 = key(u);
  expect(a0.slice(1)).toEqual(b0.slice(1));
  expect(a0[0]).toEqual([0, 0, 1, b0[0]![3]]);
});

test('cable: a fotografia do ecrã é uma só entrada de histórico com o toque e não muda a imagem', () => {
  // 4 tiles com maxPort 3: automáticos [0,1,2] (P1) e [3] (P2)
  const s = createDrawStore({ layout: lineLayout([0, 1, 2, 3], 3) }, null);
  const before = s.result().ports.map((p) => [p.unit, p.port, p.tiles]);
  s.selectPort(1);
  expect(s.cable(3)).toBe('cut'); // 1.º (e único) tile de P2
  expect(s.get().layout.manual).toEqual([[0, 1, 2], [3]]); // P1 intacta (fotografada), P2 = [3]
  expect(s.get().layout.manualPorts).toEqual([0, 1]);
  expect(s.result().ports.map((p) => [p.unit, p.port, p.tiles])).toEqual(before);
  expect(s.undo()).toBe(true);
  expect(s.get().layout.manual).toBeUndefined();
  expect(s.get().layout.manualPorts).toBeUndefined();
  expect(s.canUndo()).toBe(false);
});

test('cable: tocar a meio de um circuito mantém o tile tocado e tira só a cauda; o seguinte continua daí', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2, 3], 3) }, null);
  s.selectPort(1);
  expect(s.cable(1)).toBe('cut'); // 2.º tile de P1 [0,1,2] -> [0,1]; P2 [3] fica
  expect(s.get().layout.manual).toEqual([[0, 1], [3]]);
  expect(s.get().layout.manualPorts).toEqual([0, 1]);
  expect(s.get().port).toBe(0); // a porta do circuito tocado passa a selecionada
  expect(s.cable(2)).toBe('added'); // 2 por ligar, vizinho do novo fim (1)
  expect(s.get().layout.manual).toEqual([[0, 1, 2], [3]]);
});

test('cable: pegar na P1, tocar no primeiro tile e arrastar (ecrã 2x2 automático)', () => {
  // serpentina 2x2: 24, 0, 1, 25
  const s = createDrawStore({ layout: lineLayout([0, 1, 24, 25]) }, null);
  s.beginStroke();
  s.selectPort(0);
  expect(s.cable(24)).toBe('cut');
  expect(s.get().layout.manual).toEqual([[24]]);
  expect(s.get().layout.manualPorts).toEqual([0]);
  expect(s.cable(0)).toBe('added');
  expect(s.cable(1)).toBe('added');
  expect(s.cable(25)).toBe('added');
  s.endStroke();
  expect(s.get().layout.manual).toEqual([[24, 0, 1, 25]]);
  expect(s.undo()).toBe(true);
  expect(s.get().layout.manual).toBeUndefined();
  expect(s.canUndo()).toBe(false);
});

test('cable: sem porta selecionada o 1.º toque adota a porta do circuito tocado', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 5]) }, null);
  expect(s.cable(0)).toBe('cut');
  expect(s.get().layout.manual).toEqual([[0], [5]]);
  expect(s.get().layout.manualPorts).toEqual([0, 1]);
  expect(s.get().port).toBe(0);
  expect(s.cable(1)).toBe('added'); // continua na mesma porta
  expect(s.get().layout.manual).toEqual([[0, 1], [5]]);
});

test('cable: tile por ligar numa porta livre começa um circuito', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2, 3]) }, null);
  s.selectPort(0);
  s.cable(0);
  s.selectPort(5);
  expect(s.cable(3)).toBe('started');
  expect(s.get().layout.manual).toEqual([[0], [3]]);
  expect(s.get().layout.manualPorts).toEqual([0, 5]);
});

test('cable: 16 tiles enchem a porta, o 17.º devolve full (cap) e nada muda', () => {
  const s = createDrawStore({ layout: withPorts(row(17), [[0]], [0]) }, null);
  s.selectPort(0);
  for (let i = 1; i < 16; i++) expect(s.cable(i)).toBe('added');
  const before = s.get().layout;
  expect(s.cable(16)).toBe('full');
  expect(s.lastReason).toBe('cap');
  expect(s.get().layout).toBe(before);
});

test('cable: tile já ligado corta aí e a porta fica com o troço anterior; vazio ou fora da mesa é ignorado', () => {
  const s = createDrawStore({ layout: withPorts([0, 1, 2], [[0, 1, 2]], [2]) }, null);
  s.selectPort(2);
  expect(s.cable(1)).toBe('cut');
  expect(s.get().layout.manual).toEqual([[0, 1]]);
  expect(s.get().layout.manualPorts).toEqual([2]);
  expect(s.cable(50)).toBe('ignored');
  expect(s.cable(-1)).toBe('ignored');
  expect(s.cable(0)).toBe('cut'); // 1.º tile de um circuito já manual: fica [0] na mesma porta (nunca apaga)
  expect(s.get().layout.manual).toEqual([[0]]);
  expect(s.get().layout.manualPorts).toEqual([2]);
});

test('cable sem porta: a unidade visível decide (Ctrl 2 -> porta 16) e a porta passa a selecionada', () => {
  const s = createDrawStore({}, null);
  s.setUnit(1);
  expect(s.get().unit).toBe(0); // mesa vazia: só a unidade 0
  const t = createDrawStore({ layout: lineLayout([0, 1, 2]) }, null);
  t.selectPort(0);
  t.cable(0);
  t.setUnit(1);
  expect(t.get().unit).toBe(1);
  t.selectPort(null);
  expect(t.cable(2)).toBe('started');
  expect(t.get().layout.manualPorts).toEqual([0, 16]);
  expect(t.get().port).toBe(16);
});

test('cable: circuito manual sem porta pedida (null) fica com a porta que lhe coube ao ser editado', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2], 16, [[0, 1]]) }, null);
  s.selectPort(0);
  expect(s.cable(2)).toBe('added');
  expect(s.get().layout.manual).toEqual([[0, 1, 2]]);
  expect(s.get().layout.manualPorts).toEqual([0]);
});

test('setController: grava, mantém o número global da porta e recalcula unidade/porta; id desconhecido ignorado', () => {
  const s = createDrawStore({ layout: withPorts([0, 1], [[0]], [12]) }, null);
  s.selectPort(12);
  s.cable(1);
  expect(s.result().ports[0]).toMatchObject({ unit: 0, port: 12 });
  s.setController('r5'); // 8 portas: 12 = (1, 4)
  expect(s.get().layout.controllerId).toBe('r5');
  expect(s.get().layout.manualPorts).toEqual([12]);
  expect(s.result().controllerId).toBe('r5');
  expect(s.portsView().ports.find((p) => p.manual)).toMatchObject({ unit: 1, port: 4 });
  s.setController('nao-existe');
  expect(s.get().layout.controllerId).toBe('r5');
  expect(s.undo()).toBe(true);
  expect(s.get().layout.controllerId).toBeUndefined();
  expect(s.result().controllerId).toBe('mctrl4k');
});

test('undo repõe manualPorts depois de cable, resetManual, setRedundancy', () => {
  const s = createDrawStore({ layout: withPorts([0, 1], [[0]], [4]) }, null);
  s.selectPort(4);
  s.cable(1);
  expect(s.get().layout.manual).toEqual([[0, 1]]);
  s.undo();
  expect(s.get().layout.manual).toEqual([[0]]);
  expect(s.get().layout.manualPorts).toEqual([4]);
  s.cable(1);
  s.resetManual();
  expect(s.get().layout.manual).toBeUndefined();
  expect(s.get().layout.manualPorts).toBeUndefined();
  expect(s.undo()).toBe(true);
  expect(s.get().layout.manual).toEqual([[0, 1]]);
  expect(s.get().layout.manualPorts).toEqual([4]);
  s.setRedundancy('ports');
  expect(s.get().layout.redundancy).toBe('ports');
  expect(s.result().ports.some((p) => p.backupOf !== undefined)).toBe(true);
  s.undo();
  expect(s.get().layout.redundancy).toBeUndefined();
});

test('um traço de cable (begin + vários cable + end) = 1 entrada no histórico', () => {
  const s = createDrawStore({ layout: withPorts([0, 1, 2], [[0]], [3]) }, null);
  s.selectPort(3);
  s.beginStroke();
  s.cable(1);
  s.cable(2);
  s.endStroke();
  expect(s.get().layout.manual).toEqual([[0, 1, 2]]);
  expect(s.undo()).toBe(true);
  expect(s.get().layout.manual).toEqual([[0]]);
  expect(s.get().layout.manualPorts).toEqual([3]);
  expect(s.canUndo()).toBe(false);
});

test('rascunho: controllerId, redundancy e manualPorts persistem; port e unit voltam ao defeito', () => {
  const mem = memStorage();
  const a = createDrawStore({ layout: withPorts([0, 1], [[0]], [5]) }, mem);
  a.setController('mx40pro');
  a.setRedundancy('unit');
  a.selectPort(5);
  a.cable(1);
  a.flush();
  const b = createDrawStore({}, mem);
  expect(b.get().layout.controllerId).toBe('mx40pro');
  expect(b.get().layout.redundancy).toBe('unit');
  expect(b.get().layout.manual).toEqual([[0, 1]]);
  expect(b.get().layout.manualPorts).toEqual([5]);
  expect(b.get().port).toBeNull();
  expect(b.get().unit).toBe(0);
});

test('compatibilidade: link() com manualPorts mantém o alinhamento; pintar/apagar também', () => {
  const s = createDrawStore({ layout: withPorts([0, 1, 5, 6], [[0], [5]], [7, null]) }, null);
  s.selectPort(7);
  s.cable(1);
  expect(s.link(6)).toBe('started');
  expect(s.get().layout.manualPorts).toEqual([7, null, null]);
  s.linkEnd();
  s.paint(1, false); // o circuito [0,1] perde o 1
  expect(s.get().layout.manual).toEqual([[0], [5], [6]]);
  expect(s.get().layout.manualPorts).toEqual([7, null, null]);
  s.paint(0, false); // [0] desaparece com a sua porta
  expect(s.get().layout.manual).toEqual([[5], [6]]);
  expect(s.get().layout.manualPorts).toEqual([null, null]);
});

test('selectPort/setUnit validam; portsView devolve unidades, cargas e portas', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2]) }, null);
  s.selectPort(2);
  expect(s.get().port).toBe(2);
  s.selectPort(-3);
  s.selectPort(1.5);
  expect(s.get().port).toBe(2);
  s.selectPort(null);
  expect(s.get().port).toBeNull();
  s.setUnit(-1);
  s.setUnit(0.5);
  expect(s.get().unit).toBe(0);
  const v = s.portsView();
  expect(v.unitsMain).toBe(1);
  expect(v.units).toEqual([{ tiles: 3, ports: 1 }]);
  expect(v.ports).toHaveLength(1);
  expect(createDrawStore({}, null).portsView()).toEqual({ unitsMain: 0, units: [], ports: [] });
});

test('selectPort ignora portas backup (redundância "Portas") com lastReason backup', () => {
  const s = createDrawStore({ layout: lineLayout([0, 1, 2, 3]) }, null);
  s.setRedundancy('ports');
  // MCTRL 4K: a backup da P1 fica fixa em P9 (metade superior), não na primeira porta livre
  expect(s.result().ports.map((p) => [p.unit, p.port, p.backupOf])).toEqual([[0, 0, undefined], [0, 8, 0]]);
  s.selectPort(0);
  s.selectPort(8); // a backup ocupada
  expect(s.get().port).toBe(0);
  expect(s.lastReason).toBe('backup');
  s.selectPort(12); // toda a metade superior é lugar de backup, mesmo sem backup atribuída
  expect(s.get().port).toBe(0);
  expect(s.lastReason).toBe('backup');
  s.selectPort(1); // P2 está na metade inferior: livre e aceite, e o motivo anterior limpa-se
  expect(s.get().port).toBe(1);
  expect(s.lastReason).toBeNull();
  s.selectPort(2);
  expect(s.get().port).toBe(2);
  s.setRedundancy('none');
  s.selectPort(8);
  expect(s.get().port).toBe(8);
});

test('selectPort (4K, Portas): P9 recusada com 7 main, aceite com 8; a 9.ª cadeia em P9 passa a pedir backup unit', () => {
  const loose = (n: number) => Array.from({ length: n }, (_, k) => 2 * k);
  const s7 = createDrawStore({ layout: lineLayout(loose(7)) }, null);
  s7.setRedundancy('ports');
  expect(s7.result().ports.filter((p) => p.backupOf !== undefined).length).toBe(7);
  s7.selectPort(8);
  expect(s7.get().port).toBeNull();
  expect(s7.lastReason).toBe('backup');
  const s8 = createDrawStore({ layout: lineLayout(loose(8)) }, null);
  s8.setRedundancy('ports');
  expect(s8.result().ports.filter((p) => p.backupOf !== undefined).map((p) => p.port)).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
  s8.selectPort(8);
  expect(s8.get().port).toBe(8);
  expect(s8.lastReason).toBeNull();
  // 9.ª cadeia na P9: 9 main, sem backups em-unidade, 1 unidade backup + splitter
  const s = createDrawStore({ layout: { ...withPorts(loose(9), loose(9).map((i) => [i]), [0, 1, 2, 3, 4, 5, 6, 7, 8]), redundancy: 'ports' } }, null);
  s.selectPort(8);
  expect(s.get().port).toBe(8);
  expect(s.result().ports.filter((p) => p.backupOf === undefined).some((p) => p.port === 8)).toBe(true);
  expect(s.result().backupUnits).toBe(1);
  expect(s.result().ports.some((p) => p.backupOf !== undefined)).toBe(false);
});

test('selectPort: unidade com mais de metade das portas em main (backup unit) deixa escolher a metade superior', () => {
  const cells = Array.from({ length: 9 }, (_, k) => 2 * k); // 9 tiles soltos = 9 cadeias
  const s = createDrawStore({ layout: lineLayout(cells, 16) }, null);
  s.setRedundancy('ports');
  expect(s.result().backupUnits).toBe(1);
  s.selectPort(12);
  expect(s.get().port).toBe(12);
  expect(s.lastReason).toBeNull();
});

// ---- Task 3, fix 1: tocar no início de uma cadeia com outra porta livre selecionada muda a cadeia para essa porta

/** Ecrã de 8 tiles em linha com 4 por porta: cadeias automáticas na P1 e na P2. Devolve as células de cada cadeia. */
function twoChains() {
  const s = createDrawStore({ layout: lineLayout(row(8), 4) }, null);
  const chain = (port: number) => s.result().ports.find((p) => p.port === port)!.path!.map((t) => t.row * 24 + t.col);
  return { s, p1: chain(0), p2: chain(1) };
}

test('cable: P5 selecionada + toque no início da cadeia da P2 → a cadeia recomeça na P5 (P2 livre); o arrasto acrescenta à P5', () => {
  const { s, p1, p2 } = twoChains();
  s.selectPort(4);
  expect(s.cable(p2[0]!)).toBe('cut');
  const l = s.get().layout;
  const k = l.manualPorts!.indexOf(4);
  expect(k).toBeGreaterThanOrEqual(0);
  expect(l.manual![k]).toEqual([p2[0]]);
  expect(l.manualPorts).not.toContain(1);
  expect(l.manual![l.manualPorts!.indexOf(0)]).toEqual(p1);
  expect(s.cable(p2[1]!)).toBe('added');
  expect(s.get().layout.manual![k]).toEqual([p2[0], p2[1]]);
  const ports = s.result().ports.map((p) => [p.port, p.tiles]);
  expect(ports).toEqual([
    [0, 4],
    [4, 2],
  ]);
  // Uma só entrada de histórico por toque: anular duas vezes volta ao automático.
  s.undo();
  s.undo();
  expect(s.get().layout.manual).toBeUndefined();
});

test('cable: porta selecionada ocupada → o início da cadeia fica na porta dela (como antes)', () => {
  const { s, p2 } = twoChains();
  s.selectPort(0);
  expect(s.cable(p2[0]!)).toBe('cut');
  const l = s.get().layout;
  expect(l.manualPorts).toEqual([0, 1]);
  expect(l.manual![1]).toEqual([p2[0]]);
});

test('cable: cadeia já manual — início tocado com porta livre selecionada muda de porta; com a própria porta fica [início]', () => {
  const s = createDrawStore({ layout: withPorts(row(4), [[0, 1, 2, 3]], [1]) }, null);
  s.selectPort(6);
  expect(s.cable(0)).toBe('cut');
  expect(s.get().layout.manual).toEqual([[0]]);
  expect(s.get().layout.manualPorts).toEqual([6]);
  expect(s.cable(1)).toBe('added');
  // A porta selecionada é agora a da própria cadeia (ocupada): tocar no início deixa [0] (nunca apaga).
  expect(s.cable(0)).toBe('cut');
  expect(s.get().layout.manual).toEqual([[0]]);
  expect(s.get().layout.manualPorts).toEqual([6]);
});

test('cable: porta backup selecionada não recebe a cadeia', () => {
  const s = createDrawStore({ layout: { ...withPorts(row(4), [[0, 1, 2, 3]], [0]), redundancy: 'ports' } }, null);
  // P9 é a backup da P1: selectPort recusa-a; mesmo forçada, o início fica na P1 e a P1 passa a selecionada.
  s.selectPort(8);
  expect(s.get().port).toBeNull();
  s.set({ port: 8 });
  expect(s.cable(0)).toBe('cut');
  expect(s.get().layout.manual).toEqual([[0]]);
  expect(s.get().layout.manualPorts).toEqual([0]);
  expect(s.get().port).toBe(0);
});

test('cable: um toque que só seleciona a porta (a mesa não muda) não deixa entrada vazia no histórico', () => {
  const s = createDrawStore({ layout: withPorts([0, 1, 2, 5, 6], [[0, 1, 2], [5, 6]], [0, 1]) }, null);
  expect(s.canUndo()).toBe(false);
  const before = s.get().layout;
  s.beginStroke();
  expect(s.cable(2)).toBe('cut'); // fim da cadeia da P1: fica igual, só a porta 1 passa a selecionada
  s.endStroke();
  expect(s.get().port).toBe(0);
  expect(s.get().layout).toEqual(before);
  expect(s.canUndo()).toBe(false);
  s.beginStroke();
  expect(s.cable(6)).toBe('cut'); // idem na P2
  s.endStroke();
  expect(s.get().port).toBe(1);
  expect(s.canUndo()).toBe(false);
  expect(s.undo()).toBe(false);
});

// ---- Fix wave 2.2: rascunhos 2.1.x e manualPorts sem repetidos ----

/** Forma de um rascunho gravado pela 2.1.2: sem `redundancy`, `controllerId` nem `manualPorts`. */
const draft212 = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    layout: { cols: 24, rows: 12, cells: [0, 1, 2], maxPort: 16, pack: 'h' },
    brandId: 'reto',
    tool: 'link',
    view: 'sinal',
    name: 'Velho',
    editing: null,
    ...extra,
  });

test('rascunho 2.1.2 sem redundancy numa mesa livre restaura com Portas', () => {
  const mem = memStorage();
  mem.setItem(DRAW_KEY, draft212());
  const s = createDrawStore({}, mem);
  expect(s.get().layout.redundancy).toBe('ports');
  expect(s.get().layout.cells).toEqual([0, 1, 2]);
  expect(s.get().tool).toBe('link');
});

test('rascunho 2.1.2 de um projeto em edição: redundancy fica ausente (cai para a do projeto)', () => {
  const mem = memStorage();
  mem.setItem(DRAW_KEY, draft212({ editing: { id: 'p1', name: 'Proj' } }));
  const s = createDrawStore({}, mem);
  expect(s.get().layout.redundancy).toBeUndefined();
});

test('clear() volta à redundância e controladora por defeito e deita fora o desenho manual', () => {
  const s = createDrawStore({ layout: { ...withPorts([0, 1, 2], [[0, 1, 2]], [2]), redundancy: 'unit', controllerId: 'r5' } }, null);
  s.clear();
  const l = s.get().layout;
  expect(l.cells).toEqual([]);
  expect(l.redundancy).toBe('ports');
  expect(l.controllerId).toBeUndefined();
  expect(l.manual).toBeUndefined();
  expect(l.manualPorts).toBeUndefined();
});

test('clear() numa mesa vazia mas com redundância alterada repõe o defeito', () => {
  const s = createDrawStore({}, null);
  s.setRedundancy('none');
  s.clear();
  expect(s.get().layout.redundancy).toBe('ports');
});

/** Layout depois de uma ida e volta por JSON (como o rascunho): `normalizeLayout` aceita-o tal e qual, sem portas repetidas. */
function expectRoundTrips(l: Layout): void {
  const given = (l.manualPorts ?? []).filter((g): g is number => g !== null);
  expect(new Set(given).size).toBe(given.length);
  const back = normalizeLayout(JSON.parse(JSON.stringify(l)));
  expect(back).toEqual(JSON.parse(JSON.stringify(l)));
}

test('cabo na P10 com "Sem" e depois "Portas": o pedido desclassificado volta a null (sem repetidos)', () => {
  const s = createDrawStore({ layout: { ...lineLayout([0, 1, 2]), redundancy: 'none' } }, null);
  s.selectPort(9);
  expect(s.cable(0)).toBe('cut'); // 1.º tile de um ecrã automático: fotografa e muda a cadeia para a P10
  expect(s.get().layout.manualPorts).toEqual([9]);
  s.setRedundancy('ports');
  expect(s.get().layout.manualPorts).toEqual([null]);
  expectRoundTrips(s.get().layout);
  // Outra cadeia pedida na mesma P10 e a seguir a cabeça da 1.ª mudada para lá: nunca fica 9 duas vezes.
  s.selectPort(9);
  s.cable(2);
  s.cable(0);
  expectRoundTrips(s.get().layout);
});

test('9 cadeias com a 9.ª na P9, apagar uma e mover cabeças para P9/P10: sem repetidos e o layout fica válido', () => {
  const heads = [0, 2, 4, 6, 8, 10, 12, 14, 16];
  const s = createDrawStore({ layout: { ...withPorts(heads, heads.map((h) => [h]), [0, 1, 2, 3, 4, 5, 6, 7, 8]), redundancy: 'ports' } }, null);
  expectRoundTrips(s.get().layout);
  s.paint(0, false); // 8 cadeias: o pedido P9 (>= metade) deixa de ser honrado
  expect(s.get().layout.manualPorts?.every((g) => g === null || g < 8)).toBe(true);
  expectRoundTrips(s.get().layout);
  for (const sel of [8, 9, 8, 10]) {
    for (const h of heads.slice(1)) {
      s.set({ port: sel });
      s.cable(h);
      expectRoundTrips(s.get().layout);
    }
  }
});
