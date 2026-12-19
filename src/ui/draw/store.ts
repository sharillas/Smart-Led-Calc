import { computeLayout } from '../../core/layout-compute';
import { normalizeLayout, pruneManual } from '../../core/layout';
import { LAYOUT_COLS, LAYOUT_ROWS, MAX_PORT_MAX, MAX_PORT_MIN } from '../../core/types';
import type { Catalog, Layout, Pack, ProjectResult } from '../../core/types';
import { defaultController, getCatalog } from '../../data/catalog';

/** `move`: a mesa só desliza (toque), não pinta. `link`: desenha os circuitos à mão (tile a tile). */
export type DrawTool = 'paint' | 'erase' | 'link' | 'move';
/** Resultado de `link(i)`: tile acrescentado, circuito novo, circuito cortado, circuito fechado, nada feito. */
export type LinkResult = 'added' | 'started' | 'cut' | 'closed' | 'ignored';
export type DrawView = 'plano' | 'sinal' | 'power';
/** Projeto do Setup que esta mesa edita (`#draw/<id>` ou depois de "Atualizar no Setup"). */
export type DrawEditing = { id: string; name: string };
export type DrawState = { layout: Layout; brandId: string; tool: DrawTool; view: DrawView; name: string; editing: DrawEditing | null };

function readEditing(v: unknown): DrawEditing | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id || typeof o.name !== 'string') return null;
  return { id: o.id, name: o.name.slice(0, NAME_MAX) };
}

/** Rascunho do Draw no `localStorage` (a mesa volta igual ao recarregar). */
export const DRAW_KEY = 'slc.draw';
const SAVE_MS = 150;
const NAME_MAX = 120;
const HISTORY_MAX = 50;
const TOOLS: DrawTool[] = ['paint', 'erase', 'link', 'move'];
const VIEWS: DrawView[] = ['plano', 'sinal', 'power'];

function emptyLayout(): Layout {
  return { cols: LAYOUT_COLS, rows: LAYOUT_ROWS, cells: [], maxPort: MAX_PORT_MAX, pack: 'h' };
}

/** Layout com `manual` saneado por `pruneManual`; sem circuitos a chave desaparece (nunca `manual: []`). */
function pruned(l: Layout): Layout {
  const m = pruneManual(l);
  const out: Layout = { ...l };
  delete out.manual;
  if (m) out.manual = m;
  return out;
}

const adjacent = (a: number, b: number): boolean =>
  Math.abs(Math.floor(a / LAYOUT_COLS) - Math.floor(b / LAYOUT_COLS)) + Math.abs((a % LAYOUT_COLS) - (b % LAYOUT_COLS)) === 1;

function clampPort(n: number): number {
  const r = Math.round(n);
  return Number.isFinite(r) ? Math.min(MAX_PORT_MAX, Math.max(MAX_PORT_MIN, r)) : MAX_PORT_MAX;
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const brandIn = (catalog: Catalog) => (id: unknown): id is string => typeof id === 'string' && catalog.brands.some((b) => b.id === id);

/** Lê o rascunho; com a mesa inválida ignora-o todo, campos soltos inválidos caem para o defeito. */
function readDraft(storage: Storage | null, hasBrand: (id: unknown) => id is string): Partial<DrawState> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(DRAW_KEY);
    if (!raw) return {};
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (typeof o !== 'object' || o === null) return {};
    const out: Partial<DrawState> = { layout: normalizeLayout(o.layout) };
    if (hasBrand(o.brandId)) out.brandId = o.brandId;
    if (TOOLS.includes(o.tool as DrawTool)) out.tool = o.tool as DrawTool;
    if (VIEWS.includes(o.view as DrawView)) out.view = o.view as DrawView;
    if (typeof o.name === 'string') out.name = o.name.slice(0, NAME_MAX);
    out.editing = readEditing(o.editing);
    return out;
  } catch {
    return {};
  }
}

/** `catalog`: o mesmo que a vista usa (marcas válidas, stock e cálculo). */
export function createDrawStore(
  initial: Partial<DrawState> = {},
  storage: Storage | null = defaultStorage(),
  catalog: Catalog = getCatalog(),
  opts?: { coarse?: boolean },
) {
  const hasBrand = brandIn(catalog);
  const draft = readDraft(storage, hasBrand);
  const firstBrand = catalog.brands[0]?.id ?? '';
  let state: DrawState = {
    layout: emptyLayout(),
    brandId: firstBrand,
    tool: 'paint',
    view: 'sinal',
    name: '',
    editing: null,
    ...draft,
    ...(opts?.coarse ? { tool: 'move' as const } : {}),
    ...initial,
  };
  if (!hasBrand(state.brandId)) state = { ...state, brandId: firstBrand };

  const subs = new Set<(s: DrawState) => void>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let memo: { layout: Layout; brandId: string; r: ProjectResult } | null = null;
  /** Índice (em `layout.manual`) do circuito em construção; só em memória, não vai para o rascunho. */
  let open: number | null = null;
  let lastReason: 'cap' | 'jump' | null = null;
  /** Historico para anular: mesas anteriores (imutaveis), so em memoria, no maximo HISTORY_MAX. */
  let past: Layout[] = [];
  /** Traco em curso: `base` = mesa antes do traco; `pushed` = ja entrou na pilha. */
  let stroke: { base: Layout; pushed: boolean } | null = null;

  const sameLayout = (a: Layout, b: Layout): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

  function pushPast(l: Layout): void {
    past.push(l);
    if (past.length > HISTORY_MAX) past = past.slice(past.length - HISTORY_MAX);
  }

  /** Grava a mesa atual como ponto de anulacao (1 por traco; fora de um traco, 1 por chamada). */
  function record(before: Layout): void {
    if (stroke) {
      if (stroke.pushed) return;
      stroke.pushed = true;
      pushPast(stroke.base);
      return;
    }
    pushPast(before);
  }

  /** `set` de uma mudanca de mesa anulavel: so entra no historico se a mesa mudou de facto. */
  function setRecorded(p: Partial<DrawState>): void {
    const before = state.layout;
    if (p.layout !== undefined && !sameLayout(before, p.layout)) record(before);
    set(p);
  }

  function flush(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (!storage) return;
    try {
      storage.setItem(DRAW_KEY, JSON.stringify(state));
    } catch {
      // Sem espaço / modo privado: o rascunho só vive nesta sessão.
    }
  }

  function commit(next: DrawState): void {
    state = next;
    if (storage) {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(flush, SAVE_MS);
    }
    subs.forEach((fn) => fn(state));
  }

  function set(p: Partial<DrawState>): void {
    const next: DrawState = { ...state, ...p };
    // Outra mesa (pintar, apagar, abrir projeto…): o circuito em construção deixa de existir.
    if (p.layout !== undefined && p.layout !== state.layout) open = null;
    if (!hasBrand(next.brandId)) next.brandId = state.brandId;
    if (!TOOLS.includes(next.tool)) next.tool = state.tool;
    if (!VIEWS.includes(next.view)) next.view = state.view;
    next.name = String(next.name).slice(0, NAME_MAX);
    const same = (Object.keys(next) as (keyof DrawState)[]).every((k) => next[k] === state[k]);
    if (!same) commit(next);
  }

  const setLayout = (patch: Partial<Layout>): void => setRecorded({ layout: pruned({ ...state.layout, ...patch }) });

  /** Grava `manual` (sem a chave quando não há circuitos) e notifica. */
  const setManual = (manual: number[][]): void => {
    const l: Layout = { ...state.layout };
    delete l.manual;
    if (manual.length) l.manual = manual;
    setRecorded({ layout: l });
  };

  return {
    get: (): DrawState => state,
    set,
    subscribe(fn: (s: DrawState) => void): () => void {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
    /** Pinta (`on`) ou apaga uma célula `row * 24 + col`; sem mudança não notifica. */
    paint(i: number, on: boolean): void {
      const max = LAYOUT_COLS * LAYOUT_ROWS;
      if (!Number.isInteger(i) || i < 0 || i >= max) return;
      const cells = state.layout.cells;
      if (cells.includes(i) === on) return;
      setLayout({ cells: on ? [...cells, i].sort((a, b) => a - b) : cells.filter((c) => c !== i) });
    },
    /** Limpar mesa: apaga os tiles e o projeto em edição (a mesa seguinte é um projeto novo). */
    clear(): void {
      if (state.layout.cells.length || state.editing) setRecorded({ layout: pruned({ ...state.layout, cells: [] }), editing: null });
    },
    /** Projeto do Setup que esta mesa edita; fica no rascunho (`#draw` volta a "a editar"). */
    setEditing(editing: DrawEditing | null): void {
      const e = editing ? readEditing(editing) : null;
      const cur = state.editing;
      if (e?.id === cur?.id && e?.name === cur?.name) return;
      set({ editing: e });
    },
    /** Depois de criar o projeto no Setup: mesa vazia, sem nome nem projeto em edição, e o rascunho apagado do `localStorage`. */
    discardDraft(): void {
      set({ layout: pruned({ ...state.layout, cells: [] }), name: '', editing: null });
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      try {
        storage?.removeItem(DRAW_KEY);
      } catch {
        // Sem acesso ao armazenamento: a mesa já está vazia nesta sessão.
      }
    },
    setMaxPort(n: number): void {
      const mp = clampPort(n);
      if (mp !== state.layout.maxPort) setLayout({ maxPort: mp });
    },
    setPack(p: Pack): void {
      if ((p === 'h' || p === 'v') && p !== state.layout.pack) setLayout({ pack: p });
    },
    /** Mudar de ferramenta fecha o circuito aberto; Ligar não se vê no Plano, por isso passa para Sinal. */
    setTool(tool: DrawTool): void {
      open = null;
      set(tool === 'link' && state.view === 'plano' ? { tool, view: 'sinal' } : { tool });
    },
    get lastReason(): 'cap' | 'jump' | null {
      return lastReason;
    },
    /**
     * Ligar: toque (ou passo de um arrasto) no tile `i`.
     * `closed` tile vazio fecha o circuito aberto; `cut` tile já ligado trunca o circuito antes dele (e fecha);
     * `added` continua o circuito aberto (tile 4-adjacente ao último e abaixo do limite por porta);
     * `started` começa um circuito novo (`lastReason`: `cap` limite por porta, `jump` não adjacente, `null` sem circuito aberto).
     */
    link(i: number): LinkResult {
      lastReason = null;
      if (!Number.isInteger(i) || i < 0 || i >= LAYOUT_COLS * LAYOUT_ROWS) return 'ignored';
      const l = state.layout;
      if (!l.cells.includes(i)) {
        open = null;
        return 'closed';
      }
      const manual = (l.manual ?? []).map((c) => [...c]);
      const ci = manual.findIndex((c) => c.includes(i));
      if (ci >= 0) {
        const c = manual[ci] as number[];
        manual[ci] = c.slice(0, c.indexOf(i));
        setManual(manual.filter((x) => x.length > 0));
        open = null;
        return 'cut';
      }
      const cur = open !== null ? manual[open] : undefined;
      const last = cur?.[cur.length - 1];
      if (cur && last !== undefined && adjacent(last, i)) {
        if (cur.length < l.maxPort) {
          cur.push(i);
          const keep = open;
          setManual(manual);
          open = keep;
          return 'added';
        }
        lastReason = 'cap';
      } else if (cur && last !== undefined) lastReason = 'jump';
      manual.push([i]);
      setManual(manual);
      open = manual.length - 1;
      return 'started';
    },
    /** Fecha o circuito em construção (o toque seguinte começa outro). */
    linkEnd(): void {
      open = null;
    },
    /** Volta à serpentina automática: apaga o desenho manual. */
    resetManual(): void {
      open = null;
      if (state.layout.manual) setManual([]);
    },
    /** Abre um traco: varias mudancas seguidas (paint/link) ate `endStroke` = 1 entrada no historico. */
    beginStroke(): void {
      stroke = { base: state.layout, pushed: false };
    },
    endStroke(): void {
      stroke = null;
    },
    /** Reverte o traco em curso (mesa antes do traco) sem deixar entrada no historico. */
    cancelStroke(): void {
      const s = stroke;
      stroke = null;
      if (!s || !s.pushed) return;
      past.pop();
      set({ layout: s.base });
    },
    /** Repoe a mesa anterior (incl. `manual`); `false` se nao havia nada para anular. */
    undo(): boolean {
      stroke = null;
      const prev = past.pop();
      if (!prev) return false;
      open = null;
      set({ layout: prev });
      return true;
    },
    canUndo: (): boolean => past.length > 0,
    setView: (view: DrawView): void => set({ view }),
    setBrand: (brandId: string): void => set({ brandId }),
    setName: (name: string): void => set({ name }),
    /** Resultado do core para a mesa atual; só recalcula quando a mesa ou a marca mudam. */
    result(): ProjectResult {
      if (memo && memo.layout === state.layout && memo.brandId === state.brandId) return memo.r;
      const r = computeLayout(
        {
          brandId: state.brandId,
          controllerId: defaultController(catalog).id,
          mount: 'chao',
          redundancy: 'none',
          gapM: 0,
          screens: [],
          layout: state.layout,
        },
        catalog,
      );
      memo = { layout: state.layout, brandId: state.brandId, r };
      return r;
    },
    /** Grava já o rascunho (ex.: ao sair da página). */
    flush,
  };
}

export type DrawStore = ReturnType<typeof createDrawStore>;
