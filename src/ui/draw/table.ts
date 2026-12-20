import { detectScreens } from '../../core/layout';
import { circuitGlobal, circuitOffsets, circuitPaths } from '../../core/plan-geometry';
import { coordLabel, tileLabel, type PortInfo } from '../../core/ports';
import { LAYOUT_COLS, LAYOUT_ROWS } from '../../core/types';
import type { ProjectResult } from '../../core/types';
import { cls, el } from '../shared/dom';
import type { CableResult, DrawState, DrawStore } from './store';
import { cellAt, clampView, fitAll, fitView, isFit, panBy, pinch, zoomAt, type Pt, type View } from './viewport';

const N = LAYOUT_COLS * LAYOUT_ROWS;
/** Cores de porta (`.c-0…c-7` em draw.css, iguais a `DIAG_PAL`). */
const PAL_N = 8;

/** `k`: posição do tile no circuito (0-based); `last`: último tile do circuito. */
type CellInfo = { circuit: number; start: boolean; phase: number; order: number; k: number; last: boolean };

/** Por célula da mesa: circuito global, se é o início (e o fim) do circuito, posição nele, fase e ordem global de cablagem. */
export function cellInfo(state: DrawState, r: ProjectResult): (CellInfo | undefined)[] {
  const out: (CellInfo | undefined)[] = new Array(N);
  const boxes = detectScreens(state.layout);
  const offs = circuitOffsets(r.screens);
  r.screens.forEach((s, si) => {
    const box = boxes[si];
    if (!box) return;
    const order = r.stockOrder?.[si];
    circuitPaths(s).forEach((path, ci) => {
      const g = circuitGlobal(r.screens, offs, si, ci);
      const phase = r.electrical.phases[g] ?? 0;
      path.forEach((t, k) => {
        const i = (box.minRow + t.row) * LAYOUT_COLS + box.minCol + t.col;
        out[i] = { circuit: g, start: k === 0, phase, order: order?.[t.row * s.tw + t.col] ?? 0, k, last: k === path.length - 1 };
      });
    });
  });
  return out;
}

/**
 * Células da mesa na reta de `a` a `b` (inclusive, por esta ordem), em coordenadas de célula: caminho 4-ligado (cada passo muda só a coluna ou só a linha; uma diagonal (0,0)→(3,3) dá 7 células). Serve para o arrasto rápido não deixar buracos entre
 * duas amostras do ponteiro.
 */
export function cellsOnLine(a: number, b: number): number[] {
  const r0 = Math.floor(a / LAYOUT_COLS);
  const c0 = a % LAYOUT_COLS;
  const dr = Math.floor(b / LAYOUT_COLS) - r0;
  const dc = (b % LAYOUT_COLS) - c0;
  // Caminho 4-ligado: cada passo muda só a coluna OU só a linha (nunca as duas), para um traço na diagonal
  // não deixar tiles só em contacto pelo canto (que não são o mesmo ecrã). Em cada passo avança-se no eixo
  // cujo meio-passo fica mais atrás na reta ideal; num empate, primeiro em x e depois em y.
  const nx = Math.abs(dc);
  const ny = Math.abs(dr);
  const sx = Math.sign(dc);
  const sy = Math.sign(dr);
  let r = r0;
  let c = c0;
  let ix = 0;
  let iy = 0;
  const out: number[] = [r * LAYOUT_COLS + c];
  while (ix < nx || iy < ny) {
    if (iy >= ny || (ix < nx && (1 + 2 * ix) * ny <= (1 + 2 * iy) * nx)) {
      c += sx;
      ix++;
    } else {
      r += sy;
      iy++;
    }
    out.push(r * LAYOUT_COLS + c);
  }
  return out;
}

/** `extra`: o circuito (vista Sinal: `circuito 3`) ou a fase (vista Power: `L2`) do tile, para quem não vê as cores. */
function label(i: number, on: boolean, extra = ''): string {
  return `${on ? 'Tile pintado' : 'Vazio'} · coluna ${(i % LAYOUT_COLS) + 1} linha ${Math.floor(i / LAYOUT_COLS) + 1}${extra ? ` · ${extra}` : ''}`;
}

/** Lado (px a `s = 1`) de uma célula: a mesa tem o tamanho natural `24 × CELL` por `12 × CELL` e o transform faz o resto. Igual a `--dw-cell` em draw.css (definido por JS abaixo). */
export const CELL = 18;
/** Histerese do Ligar com o dedo: o ponteiro tem de entrar este tanto (em células) na célula vizinha. */
const HYST = 0.3;
/** Fator de cada passo de zoom (botões e roda do rato). */
const STEP = 1.1;

type Mode = 'idle' | 'stroke' | 'pan' | 'pinch' | 'inert';
type Opts = {
  /** Ponteiro grosso: classe `is-coarse` (alvos de 44 px). */
  coarse?: boolean;
  /** Chamado em cada mudança de vista (botões, indicadores). */
  view?: (v: View) => void;
  /**
   * Cablagem: resultado de cada `store.cable(i)`. `full` e `jump` chegam no máximo uma vez por traço (um toque ou uma
   * tecla também é um traço), para o aviso não se repetir enquanto o dedo arrasta.
   */
  onCable?: (res: CableResult, reason: 'cap' | 'jump' | 'backup' | null) => void;
};

/** Porta main de cada circuito global e a backup (redundância "Portas") de cada main. */
function portMaps(r: ProjectResult): { main: Map<number, PortInfo>; backup: Map<PortInfo, PortInfo> } {
  const main = new Map<number, PortInfo>();
  const backup = new Map<PortInfo, PortInfo>();
  for (const p of r.ports) if (p.backupOf === undefined) main.set(p.circuit, p);
  for (const p of r.ports) {
    if (p.backupOf === undefined) continue;
    const m = r.ports[p.backupOf];
    if (m) backup.set(m, p);
  }
  return { main, backup };
}

/**
 * Mesa 24 × 12 dentro de um `.dw-viewport`: 288 `<button>` criados uma vez, num grid de tamanho natural
 * (`24 × CELL` por `12 × CELL`) que se enquadra com `transform: translate(x, y) scale(s)` (variáveis CSS
 * `--dw-x/y/s`; ver `viewport.ts`). Motor de gestos por pointer events (sem scroll nativo):
 *  - 1 ponteiro: a ferramenta (Criar/Apagar/Cablagem = traço; Mover = pan);
 *  - 2 ponteiros: pan + pinch, sempre, e revertem o traço em curso (`store.cancelStroke`);
 *  - ao largar um dos dois o gesto acaba e o dedo que fica é inerte até ser levantado.
 * Teclado com foco itinerante (setas), Espaço/Enter e Ctrl/Cmd+Z; roda do rato com Ctrl/Cmd faz zoom.
 * Etiquetas: vista Sinal `P1.1` (porta.ordem) pequeno no canto superior esquerdo e `← P9` no último tile com backup;
 * Power `L1…`; em Criar (fora da Power) a coordenada `A1…X12` dos tiles pintados e as réguas A–X / 1–12.
 */
export function createTable(store: DrawStore, opts: Opts = {}) {
  const cells: HTMLButtonElement[] = [];
  const nums: HTMLSpanElement[] = [];
  const bks: HTMLSpanElement[] = [];
  const us: HTMLSpanElement[] = [];
  // Chave "classes|aria" por célula; todas começam vazias.
  const cache: string[] = new Array<string>(N).fill('dw-cell|');
  // Chave da etiqueta (texto, pequena, backup, unidade) por célula.
  const labelCache: string[] = new Array<string>(N).fill('|||');
  /** Etiqueta da vista (Sinal/Power), backup e unidade de cada célula, da última `render`; e as células pintadas. */
  const viewText: string[] = new Array<string>(N).fill('');
  const viewSmall: boolean[] = new Array<boolean>(N).fill(false);
  const bkText: string[] = new Array<string>(N).fill('');
  const unitText: string[] = new Array<string>(N).fill('');
  let painted = new Set<number>();
  let curView: DrawState['view'] = store.get().view;
  const rows: HTMLElement[] = [];
  let focusI = 0;

  for (let r = 0; r < LAYOUT_ROWS; r++) {
    const row = el('div', { role: 'row', class: 'dw-row' });
    for (let c = 0; c < LAYOUT_COLS; c++) {
      const i = r * LAYOUT_COLS + c;
      const n = el('span', { class: 'dw-cell__n', 'aria-hidden': 'true' });
      const bk = el('span', { class: 'dw-cell__bk', 'aria-hidden': 'true' });
      const u = el('span', { class: 'dw-cell__u', 'aria-hidden': 'true' });
      const b = el('button', { type: 'button', role: 'gridcell', class: 'dw-cell', 'data-i': String(i), tabindex: i === 0 ? '0' : '-1', 'aria-label': label(i, false) }, n, bk, u);
      cells.push(b);
      nums.push(n);
      bks.push(bk);
      us.push(u);
      row.append(b);
    }
    rows.push(row);
  }
  const grid = el('div', { class: 'dw-table', role: 'grid', 'aria-label': `Mesa ${LAYOUT_COLS} × ${LAYOUT_ROWS} m` }, ...rows);
  grid.style.setProperty('--dw-cell', `${CELL}px`);
  // Réguas de Criar: presas ao topo e à esquerda do viewport, seguem o pan/zoom da mesa (as mesmas variáveis).
  const rulerTop = el(
    'div',
    { class: 'dw-ruler dw-ruler--top', 'aria-hidden': 'true' },
    ...Array.from({ length: LAYOUT_COLS }, (_, c) => el('span', { class: 'dw-ruler__k' }, String.fromCharCode(65 + c))),
  );
  const rulerLeft = el(
    'div',
    { class: 'dw-ruler dw-ruler--left', 'aria-hidden': 'true' },
    ...Array.from({ length: LAYOUT_ROWS }, (_, r) => el('span', { class: 'dw-ruler__k' }, String(r + 1))),
  );
  rulerTop.hidden = true;
  rulerLeft.hidden = true;
  const node = el('div', { class: 'dw-viewport' }, grid, rulerTop, rulerLeft);
  node.style.setProperty('--dw-cell', `${CELL}px`);
  cls(node, 'is-coarse', Boolean(opts.coarse));

  const indexOf = (t: EventTarget | null): number => {
    const b = t instanceof Element ? t.closest<HTMLElement>('.dw-cell') : null;
    if (!b || !grid.contains(b)) return -1;
    const i = Number(b.dataset.i);
    return Number.isInteger(i) ? i : -1;
  };

  // ---- Vista (pan/zoom). `fitRef` = o enquadramento da última chamada a `fit()`; `is-fit` = a escala é a dele.
  let view: View = { s: 1, x: 0, y: 0 };
  let fitRef: View = view;
  let lastW = 0;
  let animT: ReturnType<typeof setTimeout> | undefined;
  /** Tamanho e posição do viewport; medidos a cada uso (o layout pode ter mudado). */
  const measure = (): { w: number; h: number; left: number; top: number } => {
    const r = node.getBoundingClientRect();
    return { w: r.width, h: r.height, left: r.left, top: r.top };
  };
  const sMin = (m = measure()): number => fitAll(m.w, m.h, CELL).s;
  /** Animação do transform só em mudanças programáticas (ajustar, botões); nunca durante um gesto. */
  const animate = (on: boolean): void => {
    clearTimeout(animT);
    cls(node, 'is-anim', on);
    if (on) animT = setTimeout(() => cls(node, 'is-anim', false), 260);
  };
  function applyView(v: View, m = measure()): void {
    // Viewport sem tamanho (ainda fora do DOM, escondido): não escreve nada; o 1.º tamanho real ajusta (`refit`).
    if (!(m.w > 0 && m.h > 0) || !Number.isFinite(v.s) || !Number.isFinite(v.x) || !Number.isFinite(v.y)) {
      resizePending = true;
      return;
    }
    view = v;
    // Na grelha (transform) e no viewport (réguas herdam).
    for (const t of [grid, node]) {
      t.style.setProperty('--dw-s', String(v.s));
      t.style.setProperty('--dw-x', `${v.x}px`);
      t.style.setProperty('--dw-y', `${v.y}px`);
    }
    // Ajustada: no enquadramento ou com a mesa toda à vista (nada para deslizar).
    cls(node, 'is-fit', isFit(v, fitRef) || v.s <= sMin(m) + 1e-3);
    opts.view?.(v);
  }
  /** Enquadra as células pintadas (ou a mesa toda se vazia). */
  function fit(animated = true): void {
    const m = measure();
    if (!(m.w > 0 && m.h > 0)) {
      resizePending = true;
      return;
    }
    animate(animated);
    fitRef = fitView(store.get().layout.cells, m.w, m.h, CELL);
    applyView(fitRef, m);
  }
  /** Zoom por `factor` no centro do viewport. */
  function zoom(factor: number): void {
    const m = measure();
    animate(true);
    applyView(zoomAt(view, factor, m.w / 2, m.h / 2, m.w, m.h, CELL, sMin(m)), m);
  }
  /** Traz a célula `i` para dentro do viewport (foco por teclado). */
  function reveal(i: number): void {
    const m = measure();
    if (m.w <= 0) return;
    const x0 = view.x + (i % LAYOUT_COLS) * CELL * view.s;
    const y0 = view.y + Math.floor(i / LAYOUT_COLS) * CELL * view.s;
    const sz = CELL * view.s;
    const dx = x0 < 0 ? -x0 : x0 + sz > m.w ? m.w - x0 - sz : 0;
    const dy = y0 < 0 ? -y0 : y0 + sz > m.h ? m.h - y0 - sz : 0;
    if (dx === 0 && dy === 0) return;
    animate(true);
    applyView(panBy(view, dx, dy, m.w, m.h, CELL, sMin(m)), m);
  }

  function moveFocus(i: number, focus = true): void {
    if (i < 0 || i >= N) return;
    const prev = cells[focusI];
    if (prev && focusI !== i) prev.tabIndex = -1;
    focusI = i;
    const b = cells[i];
    if (!b) return;
    b.tabIndex = 0;
    if (focus) {
      // O viewport tem overflow hidden: o browser não deve deslocá-lo; é `reveal` que move a vista.
      b.focus({ preventScroll: true });
      reveal(i);
    }
  }

  // ---- Gestos
  const pointers = new Map<number, Pt>();
  let mode: Mode = 'idle';
  /** Pan com 1 ponteiro (Mover): último ponto. */
  let panLast: Pt = { x: 0, y: 0 };
  /** Pinch: os dois ponteiros, os pontos e a vista no início do gesto. */
  let pair: [number, number] = [-1, -1];
  let pinch0: { a: Pt; b: Pt; v: View } = { a: { x: 0, y: 0 }, b: { x: 0, y: 0 }, v: view };

  /** Ponto do evento em px do viewport. */
  const local = (e: PointerEvent | MouseEvent, m = measure()): Pt => ({ x: e.clientX - m.left, y: e.clientY - m.top });

  // ---- Traço: pinta (ou apaga) cada célula uma só vez. Entre duas amostras do ponteiro que caem em células
  // afastadas (arrasto rápido) pintam-se também as células da reta entre elas. Com Cablagem o traço liga cada
  // célula à porta selecionada (`store.cable`) em vez de pintar; `done.size` conta as células percorridas.
  // `ended`: um arrasto de Cablagem que passa num tile já ligado termina (não corta) e deixa de aplicar células até largar.
  // `warned`: avisos (`full`/`jump`) já dados neste traço.
  let stroke: { pointerId: number; on: boolean; link: boolean; done: Set<number>; last: number; ended: boolean; warned: Set<CableResult> } | null = null;
  const setDrawing = (on: boolean): void => {
    document.body.classList.toggle('is-drawing', on);
  };
  /** `store.cable(i)` + aviso; `warned` (o do traço, ou um novo num toque de teclado) deixa passar cada aviso uma vez. */
  const link = (i: number, warned: Set<CableResult> = new Set()): void => {
    const res = store.cable(i);
    if (res === 'full' || res === 'jump') {
      if (warned.has(res)) return;
      warned.add(res);
    }
    opts.onCable?.(res, store.lastReason);
  };
  const apply = (i: number): void => {
    if (!stroke || i < 0) return;
    const from = stroke.last;
    stroke.last = i;
    for (const j of from >= 0 && from !== i ? cellsOnLine(from, i) : [i]) {
      if (stroke.done.has(j)) continue;
      if (stroke.ended) break;
      const first = stroke.done.size === 0;
      stroke.done.add(j);
      if (!stroke.link) store.paint(j, stroke.on);
      // Só o primeiro tile do traço (toque) corta um circuito; arrastando, um tile já ligado fecha o circuito em
      // desenho e termina o traço (não se apagam circuitos por passar o dedo por cima).
      else if (!first && store.get().layout.manual?.some((c) => c.includes(j))) {
        store.linkEnd();
        stroke.ended = true;
      } else link(j, stroke.warned);
    }
  };
  /**
   * Célula sob o ponteiro. Com o viewport medido usa `cellAt` (coordenadas da vista); sem layout (tamanho 0,
   * ex. testes sem layout) cai para `elementFromPoint`/alvo do evento.
   */
  const hit = (e: PointerEvent, down: boolean): number => {
    const m = measure();
    if (m.w > 0 && m.h > 0) {
      const p = local(e, m);
      return cellAt(view, p.x, p.y, CELL);
    }
    return indexOf(down ? e.target : document.elementFromPoint(e.clientX, e.clientY));
  };
  /** Cablagem com o dedo: só passa para uma célula vizinha depois de entrar `HYST` nela (evita saltar na fronteira). */
  const passesHysteresis = (e: PointerEvent, j: number): boolean => {
    if (!stroke || !stroke.link || stroke.last < 0 || j < 0 || j === stroke.last) return true;
    const m = measure();
    if (m.w <= 0) return true;
    const dc = (j % LAYOUT_COLS) - (stroke.last % LAYOUT_COLS);
    const dr = Math.floor(j / LAYOUT_COLS) - Math.floor(stroke.last / LAYOUT_COLS);
    if (Math.abs(dc) > 1 || Math.abs(dr) > 1) return true;
    const p = local(e, m);
    const fx = (p.x - view.x) / view.s / CELL;
    const fy = (p.y - view.y) / view.s / CELL;
    const cj = j % LAYOUT_COLS;
    const rj = Math.floor(j / LAYOUT_COLS);
    if (dc !== 0 && (dc > 0 ? fx - cj : cj + 1 - fx) < HYST) return false;
    if (dr !== 0 && (dr > 0 ? fy - rj : rj + 1 - fy) < HYST) return false;
    return true;
  };
  /** Fim do traço: `cancel` reverte-o por completo (2.º dedo). */
  const endStroke = (cancel: boolean): void => {
    const s = stroke;
    stroke = null;
    setDrawing(false);
    if (!s) return;
    if (cancel) {
      store.cancelStroke();
      store.linkEnd();
      return;
    }
    // Ligar: largar o dedo depois de um arrasto (≥ 2 células) fecha o circuito; um toque simples deixa-o aberto.
    if (s.link && s.done.size >= 2) store.linkEnd();
    store.endStroke();
  };
  const capture = (id: number): void => {
    try {
      node.setPointerCapture(id);
    } catch {
      // Sem captura (ponteiro já solto, ambiente sem a API): o gesto acaba no pointerup.
    }
  };
  const startPinch = (): void => {
    const [ia, ib] = pair;
    const a = pointers.get(ia);
    const b = pointers.get(ib);
    if (!a || !b) return;
    pinch0 = { a: { ...a }, b: { ...b }, v: view };
    mode = 'pinch';
    capture(ia);
    capture(ib);
  };

  const onDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const tool = store.get().tool;
    animate(false);
    // 2.º ponteiro: o traço em curso é revertido (rejeição de palma) e passa-se a gesto.
    if (pointers.size === 1 && (mode === 'stroke' || mode === 'pan' || mode === 'inert')) {
      const [firstId] = [...pointers.keys()];
      if (mode === 'stroke') endStroke(true);
      pointers.set(e.pointerId, local(e));
      pair = [firstId as number, e.pointerId];
      capture(e.pointerId);
      e.preventDefault();
      startPinch();
      return;
    }
    if (pointers.size > 0) return; // 3.º ponteiro: ignorado
    if (tool === 'move') {
      // Em Mover um dedo desliza a mesa (sem efeito quando está ajustada); a página puxa-se fora da mesa.
      pointers.set(e.pointerId, local(e));
      panLast = local(e);
      mode = 'pan';
      capture(e.pointerId);
      e.preventDefault();
      return;
    }
    const i = hit(e, true);
    e.preventDefault();
    pointers.set(e.pointerId, local(e));
    mode = 'stroke';
    stroke = { pointerId: e.pointerId, on: tool === 'paint', link: tool === 'link', done: new Set(), last: -1, ended: false, warned: new Set() };
    setDrawing(true);
    store.beginStroke();
    capture(e.pointerId);
    if (i >= 0) {
      moveFocus(i, false);
      cells[i]?.focus({ preventScroll: true });
      apply(i);
    }
  };
  const onMove = (e: PointerEvent): void => {
    if (!pointers.has(e.pointerId)) return;
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (mode === 'stroke') {
      if (!stroke || e.pointerId !== stroke.pointerId) return;
      const j = hit(e, false);
      if (passesHysteresis(e, j)) apply(j);
    } else if (mode === 'pan') {
      const m = measure();
      applyView(panBy(view, p.x - panLast.x, p.y - panLast.y, m.w, m.h, CELL, sMin(m)), m);
      panLast = p;
    } else if (mode === 'pinch') {
      const a = pointers.get(pair[0]);
      const b = pointers.get(pair[1]);
      if (!a || !b) return;
      const m = measure();
      applyView(pinch(pinch0.v, pinch0.a, pinch0.b, a, b, m.w, m.h, CELL, sMin(m)), m);
    }
  };
  const onEnd = (e: PointerEvent): void => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    // pointercancel acaba o traço como pointerup (2.1.1); só o 2.º dedo o reverte.
    if (mode === 'stroke') endStroke(false);
    else if (mode === 'pinch') mode = 'inert'; // o dedo que fica não pinta nem desliza até ser levantado
    if (pointers.size === 0) mode = 'idle';
    else if (mode !== 'inert') mode = 'idle';
    // Acabado o gesto (idle ou o dedo inerte que fica), aplica o redimensionamento que ficou pendente.
    if (resizePending) refit();
  };
  node.addEventListener('pointerdown', onDown);
  node.addEventListener('pointermove', onMove);
  node.addEventListener('pointerup', onEnd);
  node.addEventListener('pointercancel', onEnd);
  node.addEventListener('lostpointercapture', onEnd);

  // ---- Roda do rato: Ctrl/Cmd = zoom no cursor; sem Ctrl a roda é da página.
  node.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      animate(false);
      const m = measure();
      const p = local(e, m);
      applyView(zoomAt(view, e.deltaY < 0 ? STEP : 1 / STEP, p.x, p.y, m.w, m.h, CELL, sMin(m)), m);
    },
    { passive: false },
  );

  // O browser pode deslocar um contentor `overflow: hidden` ao dar foco por Tab: repõe e traz a célula à vista.
  node.addEventListener('scroll', () => {
    node.scrollLeft = 0;
    node.scrollTop = 0;
  });
  node.addEventListener('focusin', (e) => {
    const i = indexOf(e.target);
    if (i >= 0 && mode === 'idle') reveal(i);
  });

  // ---- Teclado
  node.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      store.undo();
      return;
    }
    const i = indexOf(e.target);
    if (i < 0) return;
    const c = i % LAYOUT_COLS;
    const r = Math.floor(i / LAYOUT_COLS);
    let next = -1;
    if (e.key === 'ArrowRight' && c < LAYOUT_COLS - 1) next = i + 1;
    else if (e.key === 'ArrowLeft' && c > 0) next = i - 1;
    else if (e.key === 'ArrowDown' && r < LAYOUT_ROWS - 1) next = i + LAYOUT_COLS;
    else if (e.key === 'ArrowUp' && r > 0) next = i - LAYOUT_COLS;
    else if (e.key === 'Home') next = r * LAYOUT_COLS;
    else if (e.key === 'End') next = r * LAYOUT_COLS + LAYOUT_COLS - 1;
    else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (store.get().tool === 'link') link(i);
      else store.paint(i, !store.get().layout.cells.includes(i));
      return;
    } else if (e.key === 'Escape' && store.get().tool === 'link') {
      store.linkEnd();
      return;
    } else if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      return;
    } else return;
    e.preventDefault();
    moveFocus(next);
  });

  // ---- Redimensionamento do viewport: mantém o enquadramento se estava ajustada (e ajusta na 1.ª medida).
  let resizePending = false;
  /** Novo tamanho: volta ao enquadramento se estava ajustada (ou é a 1.ª medida), senão só prende a vista. */
  function refit(): void {
    resizePending = false;
    const m = measure();
    if (m.w <= 0 || m.h <= 0) return;
    const first = lastW <= 0;
    const wasFit = isFit(view, fitRef);
    lastW = m.w;
    if (first || wasFit) fit(false);
    else applyView(clampView(view, m.w, m.h, CELL, sMin(m)), m);
  }
  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      // A meio de um gesto não se mexe na vista (o pinch parte de `pinch0`): fica pendente até largarem os dedos.
      if (mode === 'pinch' || mode === 'pan') {
        resizePending = true;
        return;
      }
      refit();
    });
    ro.observe(node);
  }

  /** Atualiza só as células cujo estado (classe/etiqueta) mudou. */
  function render(state: DrawState, r: ProjectResult, stock: number): void {
    const info = cellInfo(state, r);
    // Com ligações manuais há tiles pintados sem circuito ("por ligar").
    const manual = Boolean(state.layout.manual);
    const cellsOn = new Set(state.layout.cells);
    painted = cellsOn;
    curView = state.view;
    const P = Math.max(1, r.controller.ctrl.ports);
    const unitsMain = r.unitLoad.length;
    const ports = state.view === 'sinal' ? portMaps(r) : null;
    for (let i = 0; i < N; i++) {
      const x = info[i];
      let klass = 'dw-cell';
      let n = '';
      let small = false;
      let bk = '';
      let unit = '';
      let extra = '';
      if (x) {
        klass += ' is-on';
        if (state.view === 'plano') {
          if (x.order > stock) klass += ' is-over';
        } else if (state.view === 'sinal') {
          // Cor e etiqueta da porta: no tile só `P1.3` (cabe na célula); com várias unidades o `C2` vai num selo à parte
          // no 1.º tile da cadeia e o rótulo completo (`C2·P1.3`) fica no aria-label. Sem porta cai para o circuito.
          const p = ports?.main.get(x.circuit);
          klass += ` c-${(p ? p.unit * P + p.port : x.circuit) % PAL_N}`;
          n = p ? `P${p.port + 1}.${x.k + 1}` : String(x.circuit + 1);
          small = true;
          if (p && x.start && unitsMain > 1) unit = `C${p.unit + 1}`;
          // A backup é sempre da mesma unidade: `← P9` basta.
          const b = p && x.last ? ports?.backup.get(p) : undefined;
          if (b) bk = `← P${b.port + 1}`;
          // Cadeia de 1 tile com selo e backup: não cabem os dois em baixo; fica o da backup (o aria-label leva ambos).
          if (bk) unit = '';
          extra = `circuito ${x.circuit + 1}${p ? ` · ${tileLabel(p, x.k + 1, unitsMain)}` : ''}${bk ? ` · ${bk}` : ''}`;
        } else {
          klass += ` ph-${x.phase}`;
          n = `L${x.phase + 1}`;
          extra = n;
        }
        // Anel onde entra o cabo da porta: sempre no Sinal; na Power só com ligações manuais (como na 2.1).
        if (x.start && (state.view === 'sinal' || (manual && state.view === 'power'))) {
          klass += ' is-start';
          extra += ' · início';
        }
      } else if (manual && cellsOn.has(i)) {
        klass += state.view === 'plano' ? ' is-on' : ' is-on is-unlinked';
        extra = 'por ligar';
      }
      viewText[i] = n;
      viewSmall[i] = small;
      bkText[i] = bk;
      unitText[i] = unit;
      const key = `${klass}|${extra}`;
      if (cache[i] === key) continue;
      const b = cells[i];
      if (!b) continue;
      cache[i] = key;
      b.className = klass;
      b.setAttribute('aria-label', label(i, Boolean(x) || (manual && cellsOn.has(i)), extra));
    }
    labels();
  }

  /** Em Criar (fora da Power) os tiles pintados mostram a coordenada; nas outras ferramentas a etiqueta da vista. */
  const creating = (): boolean => curTool === 'paint' && curView !== 'power';
  function labels(): void {
    const create = creating();
    for (let i = 0; i < N; i++) {
      const coord = create && painted.has(i);
      const n = coord ? coordLabel(i) : (viewText[i] ?? '');
      const small = coord || (viewSmall[i] ?? false);
      const bk = coord ? '' : (bkText[i] ?? '');
      const unit = coord ? '' : (unitText[i] ?? '');
      const key = `${n}|${small ? 1 : 0}|${bk}|${unit}`;
      if (labelCache[i] === key) continue;
      const span = nums[i];
      const bkSpan = bks[i];
      const uSpan = us[i];
      if (!span || !bkSpan || !uSpan) continue;
      labelCache[i] = key;
      span.textContent = n;
      // Rótulos de 4+ carateres (`P1.2`, `P1.12`, `P16.16`) estreitam-se na horizontal para caberem na célula (CSS).
      const narrow = n.length >= 6 ? ' is-l6' : n.length === 5 ? ' is-l5' : n.length === 4 ? ' is-l4' : '';
      span.className = small ? `dw-cell__n dw-cell__n--small${narrow}` : 'dw-cell__n';
      bkSpan.textContent = bk;
      uSpan.textContent = unit;
    }
    cls(node, 'is-create', create);
    rulerTop.hidden = !create;
    rulerLeft.hidden = !create;
  }

  /** Ferramenta ativa: com Mover um dedo desliza a mesa (classes, sem estilo inline). Mudar de ferramenta a meio de um traço fecha-o. */
  let curTool: DrawState['tool'] | null = null;
  function setTool(tool: DrawState['tool']): void {
    cls(grid, 'is-move', tool === 'move');
    cls(node, 'is-move', tool === 'move');
    if (curTool !== null && tool !== curTool && mode === 'stroke') {
      endStroke(false);
      pointers.clear();
      mode = 'idle';
    }
    const was = curTool;
    curTool = tool;
    // Criar mostra coordenadas e réguas: só as etiquetas mudam (a mesa não se recalcula).
    if (was !== tool) labels();
  }

  /** Camada por cima das células, dentro da grelha (mesmo transform): as setas da vista Sinal. */
  function addLayer(layer: Element): void {
    grid.append(layer);
  }

  function destroy(): void {
    ro?.disconnect();
    if (stroke) endStroke(true);
    pointers.clear();
    mode = 'idle';
    clearTimeout(animT);
    setDrawing(false);
  }

  return { node, render, setTool, addLayer, fit: (animated = true) => fit(animated), zoom, getView: (): View => view, destroy };
}
