import { computeLayout } from '../../core/layout-compute';
import { detectScreens, normalizeLayout, pruneManualPorts } from '../../core/layout';
import { isBackupSlot } from '../../core/ports';
import type { PortInfo, UnitLoad } from '../../core/ports';
import { LAYOUT_COLS, LAYOUT_ROWS, MAX_PORT_INDEX, MAX_PORT_MAX, MAX_PORT_MIN } from '../../core/types';
import type { Catalog, Layout, Pack, ProjectResult, Redundancy } from '../../core/types';
import { controllerById, defaultController, getCatalog } from '../../data/catalog';

/** `move`: a mesa só desliza (toque), não pinta. `link`: Cablagem (porta + cabo tile a tile; o id mantém-se por compatibilidade). */
export type DrawTool = 'paint' | 'erase' | 'link' | 'move';
/** Resultado de `link(i)`: tile acrescentado, circuito novo, circuito cortado, circuito fechado, nada feito. */
export type LinkResult = 'added' | 'started' | 'cut' | 'closed' | 'ignored';
/** Resultado de `cable(i)`: tile acrescentado, circuito novo na porta, cortado, ignorado, porta cheia, salto não adjacente. */
export type CableResult = 'added' | 'started' | 'cut' | 'ignored' | 'full' | 'jump';
export type DrawView = 'plano' | 'sinal' | 'power';
/** Projeto do Setup que esta mesa edita (`#draw/<id>` ou depois de "Atualizar no Setup"). */
export type DrawEditing = { id: string; name: string };
/**
 * `port`: porta global selecionada na Cablagem (`unit * ctrl.ports + port`, 0-based) e `unit`: separador de unidade
 * visível. Nenhum dos dois vai para o rascunho.
 */
export type DrawState = {
  layout: Layout;
  brandId: string;
  tool: DrawTool;
  view: DrawView;
  name: string;
  editing: DrawEditing | null;
  port: number | null;
  unit: number;
};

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
const REDUNDANCIES: Redundancy[] = ['none', 'ports', 'unit'];

function emptyLayout(): Layout {
  return { cols: LAYOUT_COLS, rows: LAYOUT_ROWS, cells: [], maxPort: MAX_PORT_MAX, pack: 'h', redundancy: 'ports' };
}

/** Layout com `manual`/`manualPorts` saneados por `pruneManualPorts`; sem circuitos as chaves desaparecem (nunca `manual: []`). */
function pruned(l: Layout): Layout {
  const pr = pruneManualPorts(l);
  const out: Layout = { ...l };
  delete out.manual;
  delete out.manualPorts;
  if (pr.manual) out.manual = pr.manual;
  if (pr.manualPorts) out.manualPorts = pr.manualPorts;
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

/** Lê o rascunho; com a mesa inválida ignora-o todo, campos soltos inválidos caem para o defeito. `port`/`unit` não se leem. */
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
  // Rascunho 2.1.x (sem `redundancy`) numa mesa livre: a predefinição passou a "Portas"; num projeto em edição fica ausente
  // (cai para a redundância do projeto).
  if (draft.layout && draft.layout.redundancy === undefined && !draft.editing) draft.layout = { ...draft.layout, redundancy: 'ports' };
  const firstBrand = catalog.brands[0]?.id ?? '';
  let state: DrawState = {
    layout: emptyLayout(),
    brandId: firstBrand,
    tool: 'paint',
    view: 'sinal',
    name: '',
    editing: null,
    port: null,
    unit: 0,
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
  let lastReason: 'cap' | 'jump' | 'backup' | null = null;
  /** Historico para anular: mesas anteriores (imutaveis), so em memoria, no maximo HISTORY_MAX. */
  let past: Layout[] = [];
  /** Traco em curso: `base` = mesa antes do traco; `pushed` = ja entrou na pilha. */
  let stroke: { base: Layout; pushed: boolean } | null = null;

  const sameLayout = (a: Layout, b: Layout): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

  /** Resultado do core para uma mesa; só recalcula quando a mesa ou a marca mudam. */
  function resultOf(layout: Layout, brandId: string): ProjectResult {
    if (memo && memo.layout === layout && memo.brandId === brandId) return memo.r;
    const r = computeLayout(
      {
        brandId,
        controllerId: defaultController(catalog).id,
        mount: 'chao',
        redundancy: 'none',
        gapM: 0,
        screens: [],
        layout,
      },
      catalog,
    );
    memo = { layout, brandId, r };
    return r;
  }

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

  /**
   * Alinha `manualPorts` com o que o core realmente colocou: um pedido que o core desclassificou (p. ex. porta ≥ metade com
   * "Portas" e poucas cadeias) passa a `null`, para nunca haver portas repetidas nem pedidos fantasma.
   */
  function reconcile(l: Layout, brandId: string): Layout {
    let cur = l;
    for (let n = 0; n < 4; n++) {
      const req = cur.manualPorts;
      const manual = cur.manual;
      if (!req || !manual || !req.some((g) => g !== null)) break;
      const r = resultOf(cur, brandId);
      const P = Math.max(1, controllerById(catalog, r.controllerId).ports);
      const screens = detectScreens(cur);
      const placed = new Map<number, number>();
      for (const p of r.ports) {
        const box = screens[p.screen];
        const t = p.path?.[0];
        if (p.backupOf !== undefined || !p.manual || !box || !t) continue;
        placed.set((box.minRow + t.row) * cur.cols + box.minCol + t.col, p.unit * P + p.port);
      }
      let changed = false;
      const next = req.map((g, k) => {
        if (g === null) return null;
        const head = manual[k]?.[0];
        if (head !== undefined && placed.get(head) === g) return g;
        changed = true;
        return null;
      });
      if (!changed) break;
      cur = { ...cur, manualPorts: next };
    }
    return cur;
  }

  /** `set` de uma mudanca de mesa anulavel: so entra no historico se a mesa mudou de facto. */
  function setRecorded(p0: Partial<DrawState>): void {
    const p = p0.layout ? { ...p0, layout: reconcile(p0.layout, p0.brandId ?? state.brandId) } : p0;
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
      // `port` e `unit` são só da sessão: ficam de fora do rascunho.
      storage.setItem(DRAW_KEY, JSON.stringify({ ...state, port: undefined, unit: undefined }));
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
    if (next.port !== null && !(Number.isInteger(next.port) && next.port >= 0 && next.port < MAX_PORT_INDEX)) next.port = state.port;
    if (!Number.isInteger(next.unit) || next.unit < 0) next.unit = state.unit;
    // O separador visível nunca passa da unidade seguinte à última com circuitos (a "nova" unidade).
    if (p.layout !== undefined && next.unit > 0) next.unit = Math.min(next.unit, resultOf(next.layout, next.brandId).unitLoad.length);
    next.name = String(next.name).slice(0, NAME_MAX);
    const same = (Object.keys(next) as (keyof DrawState)[]).every((k) => next[k] === state[k]);
    if (!same) commit(next);
  }

  const setLayout = (patch: Partial<Layout>): void => setRecorded({ layout: pruned({ ...state.layout, ...patch }) });

  /**
   * Grava `manual` e as portas pedidas (paralelas; sem `ports` e sem `manualPorts` anteriores não cria portas),
   * deitando fora os circuitos vazios com a sua porta. Sem circuitos as chaves desaparecem. `extra` entra na mesma mudança.
   */
  const setCircuits = (manual: number[][], ports?: (number | null)[], extra: Partial<DrawState> = {}): void => {
    const l: Layout = { ...state.layout };
    delete l.manual;
    delete l.manualPorts;
    const keep = manual.map((c) => c.length > 0);
    const m = manual.filter((_, k) => keep[k]);
    if (m.length) {
      l.manual = m;
      if (ports) l.manualPorts = ports.filter((_, k) => keep[k]);
    }
    setRecorded({ ...extra, layout: l });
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
      const l = state.layout;
      if (l.cells.length || state.editing || l.redundancy !== 'ports' || l.controllerId !== undefined) {
        // Mesa nova: sem tiles, desenho manual, controladora própria; redundância volta à predefinição.
        const fresh: Layout = { ...emptyLayout(), maxPort: l.maxPort, pack: l.pack };
        setRecorded({ layout: fresh, editing: null });
      }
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
    /** Controladora do layout (id do catálogo; desconhecido é ignorado). As portas globais mantêm o número. */
    setController(id: string): void {
      if (!catalog.controllers.some((c) => c.id === id)) return;
      if (state.layout.controllerId !== id) setLayout({ controllerId: id });
    },
    /** Redundância do layout (a mesma do projeto no Setup). */
    setRedundancy(r: Redundancy): void {
      if (REDUNDANCIES.includes(r) && state.layout.redundancy !== r) setLayout({ redundancy: r });
    },
    /**
     * Porta global selecionada na Cablagem (`unit * ctrl.ports + port`), ou `null`. Inválido é ignorado; uma porta backup
     * (redundância "Portas", com menos de metade das portas da unidade em main: ver `isBackupSlot`) também: nada
     * muda e `lastReason` fica `'backup'`.
     */
    selectPort(g: number | null): void {
      lastReason = null;
      if (g !== null && !(Number.isInteger(g) && g >= 0 && g < MAX_PORT_INDEX)) return;
      if (g !== null) {
        const r = resultOf(state.layout, state.brandId);
        const P = Math.max(1, controllerById(catalog, r.controllerId).ports);
        if (isBackupSlot(r.ports, g, P, state.layout.redundancy)) {
          lastReason = 'backup';
          return;
        }
      }
      set({ port: g });
    },

    /** Separador de unidade visível (0-based, até à unidade seguinte à última com circuitos). */
    setUnit(u: number): void {
      if (!Number.isInteger(u) || u < 0) return;
      set({ unit: Math.min(u, resultOf(state.layout, state.brandId).unitLoad.length) });
    },
    /** Mudar de ferramenta fecha o circuito aberto; Cablagem não se vê no Plano, por isso passa para Sinal. */
    setTool(tool: DrawTool): void {
      open = null;
      set(tool === 'link' && state.view === 'plano' ? { tool, view: 'sinal' } : { tool });
    },
    get lastReason(): 'cap' | 'jump' | 'backup' | null {
      return lastReason;
    },
    /**
     * Ligar (2.1.1, mantido por compatibilidade): toque (ou passo de um arrasto) no tile `i`.
     * `closed` tile vazio fecha o circuito aberto; `cut` tile já ligado: o circuito fica até ele, inclusive, e continua
     * aberto a partir dele (mesma regra da Cablagem; nunca apaga um circuito);
     * `added` continua o circuito aberto (tile 4-adjacente ao último e abaixo do limite por porta);
     * `started` começa um circuito novo (`lastReason`: `cap` limite por porta, `jump` não adjacente, `null` sem circuito aberto).
     * Com `manualPorts` no layout o circuito novo fica sem porta pedida (`null`).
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
      const ports = l.manualPorts ? [...l.manualPorts] : undefined;
      const ci = manual.findIndex((c) => c.includes(i));
      if (ci >= 0) {
        const c = manual[ci] as number[];
        manual[ci] = c.slice(0, c.indexOf(i) + 1);
        setCircuits(manual, ports);
        open = ci;
        return 'cut';
      }
      const cur = open !== null ? manual[open] : undefined;
      const last = cur?.[cur.length - 1];
      if (cur && last !== undefined && adjacent(last, i)) {
        if (cur.length < l.maxPort) {
          cur.push(i);
          const keep = open;
          setCircuits(manual, ports);
          open = keep;
          return 'added';
        }
        lastReason = 'cap';
      } else if (cur && last !== undefined) lastReason = 'jump';
      manual.push([i]);
      ports?.push(null);
      setCircuits(manual, ports);
      open = manual.length - 1;
      return 'started';
    },
    /** Fecha o circuito em construção (o toque seguinte começa outro). */
    linkEnd(): void {
      open = null;
    },
    /**
     * Cablagem: toque (ou passo de um arrasto) no tile `i` com a porta selecionada `state.port`.
     * `ignored` tile fora da mesa ou vazio. O 1.º toque com circuitos automáticos na mesa passa TODOS (todos os ecrãs) a manual,
     * cada um na sua porta atual (uma só entrada no histórico, com o toque); se o tile era de um ecrã automático conta como já ligado.
     * `cut` tile já ligado: a cadeia fica até ele, inclusive (o tile tocado passa a ser o fim; a cauda sai) e a porta dela
     * passa a selecionada, para o arrasto seguinte continuar a partir dele; nunca se apaga uma cadeia com um toque. Toque
     * no 1.º tile com outra porta selecionada livre (sem circuito, não backup): a cadeia fica `[i]` já nessa porta (a antiga
     * fica livre), para o arrasto a refazer lá; com a porta selecionada ocupada fica na porta dela.
     * Tile por ligar, na porta `g` (a selecionada, ou a primeira livre da unidade visível, que passa a selecionada):
     * circuito dessa porta e último tile vizinho de `i` -> `added`; porta cheia (`maxPort`) -> `full` (`lastReason` `cap`);
     * não vizinho -> `jump` (`lastReason` `jump`, nada muda); porta livre -> `started`.
     */
    cable(i: number): CableResult {
      lastReason = null;
      const l = state.layout;
      if (!Number.isInteger(i) || i < 0 || i >= LAYOUT_COLS * LAYOUT_ROWS || !l.cells.includes(i)) return 'ignored';
      const manual = (l.manual ?? []).map((c) => [...c]);
      const ports: (number | null)[] = manual.map((_, k) => l.manualPorts?.[k] ?? null);
      const r = resultOf(l, state.brandId);
      const P = Math.max(1, controllerById(catalog, r.controllerId).ports);
      const mains = r.ports.filter((p) => p.backupOf === undefined);
      // Porta selecionada para onde se pode mudar uma cadeia: sem circuito (logo diferente da atual) e não backup.
      const sel = state.port;
      const movable =
        sel !== null &&
        !mains.some((p) => p.unit * P + p.port === sel) &&
        !ports.includes(sel) &&
        !isBackupSlot(r.ports, sel, P, l.redundancy);

      const screens = detectScreens(l);
      const cellsOf = (p: PortInfo): number[] => {
        const box = screens[p.screen];
        return box ? (p.path ?? []).map((t) => (box.minRow + t.row) * l.cols + box.minCol + t.col) : [];
      };
      /** Porta global da cadeia `ci`: a pedida ou, num circuito manual sem porta, a que o core lhe deu. */
      const portOf = (ci: number): number | null => {
        const q = ports[ci];
        if (q !== null && q !== undefined) return q;
        const head = manual[ci]?.[0];
        const m = mains.find((p) => p.manual && cellsOf(p)[0] === head);
        return m ? m.unit * P + m.port : null;
      };
      /**
       * Corte que mantém o tile tocado: fica `[início … i]` (i passa a ser o fim da cadeia) e a cauda sai. No 1.º tile com
       * outra porta livre selecionada a cadeia passa para essa porta. A porta da cadeia fica a selecionada, para o arrasto
       * continuar a partir de `i`. Nunca apaga uma cadeia (isso é Apagar ou Repor automático).
       */
      const keepTo = (ci: number): 'cut' => {
        const c = manual[ci] as number[];
        const at = c.indexOf(i);
        let g = portOf(ci);
        manual[ci] = c.slice(0, at + 1);
        if (at === 0 && movable && sel !== null) {
          ports[ci] = sel;
          g = sel;
        }
        setCircuits(manual, ports, g !== null && g !== state.port ? { port: g } : {});
        return 'cut';
      };

      const hit = manual.findIndex((c) => c.includes(i));
      if (hit >= 0) return keepTo(hit);
      // O 1.º toque que encontra circuitos automáticos fotografa TODOS os da mesa (todos os ecrãs) como manuais, cada um
      // na sua porta global atual: a imagem nunca muda no 1.º toque (o core podia reequilibrar as unidades). Se o tile
      // tocado era de um ecrã automático já está ligado e a regra é a do corte (`keepTo`: fica até ao tile tocado).
      const si = screens.findIndex((s) => s.cells.includes(i));
      const autos = mains.filter((p) => !p.manual);
      const touched = autos.some((p) => p.screen === si);
      for (const p of autos) {
        manual.push(cellsOf(p));
        ports.push(p.unit * P + p.port);
      }
      if (touched) {
        const ci = manual.findIndex((c) => c.includes(i));
        if (ci >= 0) return keepTo(ci);
      }
      let g = state.port;
      let adopt = false;
      if (g === null) {
        const used = new Set(mains.map((p) => p.unit * P + p.port));
        for (const q of ports) if (q !== null) used.add(q);
        for (let q = 0; q < P && g === null; q++) if (!used.has(state.unit * P + q)) g = state.unit * P + q;
        if (g === null || g >= MAX_PORT_INDEX) {
          lastReason = 'cap';
          return 'full';
        }
        adopt = true;
      }
      const extra: Partial<DrawState> = adopt ? { port: g } : {};

      let k = ports.indexOf(g);
      if (k < 0) {
        // Circuito manual sem porta pedida que ocupa a `g`: passa a tê-la.
        const entry = mains.find((p) => p.manual && p.unit * P + p.port === g);
        if (entry) {
          const first = cellsOf(entry)[0];
          k = manual.findIndex((c) => c[0] === first);
          if (k >= 0) ports[k] = g;
        }
      }
      if (k >= 0) {
        const c = manual[k] as number[];
        const last = c[c.length - 1];
        if (c.length >= l.maxPort) {
          lastReason = 'cap';
          return 'full';
        }
        if (last !== undefined && !adjacent(last, i)) {
          lastReason = 'jump';
          return 'jump';
        }
        c.push(i);
        setCircuits(manual, ports, extra);
        return 'added';
      }
      manual.push([i]);
      ports.push(g);
      setCircuits(manual, ports, extra);
      return 'started';
    },
    /** Volta à serpentina automática: apaga o desenho manual (e as portas pedidas). */
    resetManual(): void {
      open = null;
      if (state.layout.manual || state.layout.manualPorts) setCircuits([]);
    },
    /** Abre um traco: varias mudancas seguidas (paint/link/cable) ate `endStroke` = 1 entrada no historico. */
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
    /** Repoe a mesa anterior (incl. `manual`/`manualPorts`/controladora/redundancia); `false` se nao havia nada para anular. */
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
      return resultOf(state.layout, state.brandId);
    },
    /** Unidades main, carga por unidade e portas atribuídas (main e backup) da mesa atual. */
    portsView(): { unitsMain: number; units: UnitLoad[]; ports: PortInfo[] } {
      const r = resultOf(state.layout, state.brandId);
      return { unitsMain: r.unitLoad.length, units: r.unitLoad, ports: r.ports };
    },
    /** Grava já o rascunho (ex.: ao sair da página). */
    flush,
  };
}

export type DrawStore = ReturnType<typeof createDrawStore>;
