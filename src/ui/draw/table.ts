import { detectScreens } from '../../core/layout';
import { circuitOffsets, circuitPaths } from '../../core/plan-geometry';
import { LAYOUT_COLS, LAYOUT_ROWS } from '../../core/types';
import type { ProjectResult } from '../../core/types';
import { cls, el } from '../shared/dom';
import type { DrawState, DrawStore, LinkResult } from './store';

const N = LAYOUT_COLS * LAYOUT_ROWS;
/** Cores de circuito (`.c-0…c-7` em draw.css, iguais a `DIAG_PAL`). */
const PAL_N = 8;

type CellInfo = { circuit: number; start: boolean; phase: number; order: number };

/** Por célula da mesa: circuito global, se é o início do circuito, fase e ordem global de cablagem. */
export function cellInfo(state: DrawState, r: ProjectResult): (CellInfo | undefined)[] {
  const out: (CellInfo | undefined)[] = new Array(N);
  const boxes = detectScreens(state.layout);
  const offs = circuitOffsets(r.screens);
  r.screens.forEach((s, si) => {
    const box = boxes[si];
    if (!box) return;
    const order = r.stockOrder?.[si];
    circuitPaths(s).forEach((path, ci) => {
      const g = (offs[si] ?? 0) + ci;
      const phase = r.electrical.phases[g] ?? 0;
      path.forEach((t, k) => {
        const i = (box.minRow + t.row) * LAYOUT_COLS + box.minCol + t.col;
        out[i] = { circuit: g, start: k === 0, phase, order: order?.[t.row * s.tw + t.col] ?? 0 };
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

/**
 * Mesa 24 × 12: 288 `<button>` criados uma vez. Pinta por `pointerdown` + arrasto (`pointermove` com
 * captura e `elementFromPoint`, funciona com toque); teclado com foco itinerante (setas) e Espaço/Enter.
 */
export function createTable(store: DrawStore, opts: { onLink?: (res: LinkResult, reason: 'cap' | 'jump' | null) => void } = {}) {
  const cells: HTMLButtonElement[] = [];
  const nums: HTMLSpanElement[] = [];
  // Chave "classes|número" por célula; todas começam vazias.
  const cache: string[] = new Array<string>(N).fill('dw-cell||');
  const rows: HTMLElement[] = [];
  let focusI = 0;

  for (let r = 0; r < LAYOUT_ROWS; r++) {
    const row = el('div', { role: 'row', class: 'dw-row' });
    for (let c = 0; c < LAYOUT_COLS; c++) {
      const i = r * LAYOUT_COLS + c;
      const n = el('span', { class: 'dw-cell__n', 'aria-hidden': 'true' });
      const b = el('button', { type: 'button', role: 'gridcell', class: 'dw-cell', 'data-i': String(i), tabindex: i === 0 ? '0' : '-1', 'aria-label': label(i, false) }, n);
      cells.push(b);
      nums.push(n);
      row.append(b);
    }
    rows.push(row);
  }
  const node = el('div', { class: 'dw-table', role: 'grid', 'aria-label': `Mesa ${LAYOUT_COLS} × ${LAYOUT_ROWS} m` }, ...rows);

  const indexOf = (t: EventTarget | null): number => {
    const b = t instanceof Element ? t.closest<HTMLElement>('.dw-cell') : null;
    if (!b || !node.contains(b)) return -1;
    const i = Number(b.dataset.i);
    return Number.isInteger(i) ? i : -1;
  };

  function moveFocus(i: number, focus = true): void {
    if (i < 0 || i >= N) return;
    const prev = cells[focusI];
    if (prev && focusI !== i) prev.tabIndex = -1;
    focusI = i;
    const b = cells[i];
    if (!b) return;
    b.tabIndex = 0;
    if (focus) b.focus({ preventScroll: false });
  }

  // ---- Ponteiro: um traço pinta (ou apaga) cada célula uma só vez. Entre duas amostras do ponteiro
  // que caem em células afastadas (arrasto rápido) pintam-se também as células da reta entre elas.
  // Com Ligar o traço liga cada célula (`store.link`) em vez de pintar; `done.size` conta as células percorridas.
  // `ended`: um arrasto de Ligar que toca num tile já ligado fecha o circuito e deixa de aplicar células até largar.
  let stroke: { pointerId: number; on: boolean; link: boolean; done: Set<number>; last: number; ended: boolean } | null = null;
  const link = (i: number): void => {
    const res = store.link(i);
    opts.onLink?.(res, store.lastReason);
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
      } else link(j);
    }
  };
  const onDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Mover: o toque desliza a mesa (`touch-action: pan-x pan-y` em `.is-move`), nada é pintado.
    if (store.get().tool === 'move') return;
    const i = indexOf(e.target);
    if (i < 0) return;
    e.preventDefault();
    const tool = store.get().tool;
    stroke = { pointerId: e.pointerId, on: tool === 'paint', link: tool === 'link', done: new Set(), last: -1, ended: false };
    try {
      node.setPointerCapture(e.pointerId);
    } catch {
      // Sem captura (ponteiro já solto): o traço acaba no pointerup.
    }
    moveFocus(i);
    apply(i);
  };
  const onMove = (e: PointerEvent): void => {
    if (!stroke || e.pointerId !== stroke.pointerId) return;
    apply(indexOf(document.elementFromPoint(e.clientX, e.clientY)));
  };
  const onEnd = (e: PointerEvent): void => {
    if (!stroke || e.pointerId !== stroke.pointerId) return;
    // Ligar: largar o dedo depois de um arrasto (≥ 2 células) fecha o circuito; um toque simples deixa-o aberto.
    const closes = stroke.link && stroke.done.size >= 2;
    stroke = null;
    if (closes) store.linkEnd();
  };
  node.addEventListener('pointerdown', onDown);
  node.addEventListener('pointermove', onMove);
  node.addEventListener('pointerup', onEnd);
  node.addEventListener('pointercancel', onEnd);
  node.addEventListener('lostpointercapture', onEnd);

  // ---- Teclado
  node.addEventListener('keydown', (e) => {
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

  /** Atualiza só as células cujo estado (classe/número) mudou. */
  function render(state: DrawState, r: ProjectResult, stock: number): void {
    const info = cellInfo(state, r);
    // Com ligações manuais há tiles pintados sem circuito ("por ligar"); o início de cada circuito ganha um anel.
    const manual = Boolean(state.layout.manual);
    const painted = manual ? new Set(state.layout.cells) : null;
    for (let i = 0; i < N; i++) {
      const x = info[i];
      let klass = 'dw-cell';
      let n = '';
      let extra = '';
      if (x) {
        klass += ' is-on';
        if (state.view === 'plano') {
          if (x.order > stock) klass += ' is-over';
        } else if (state.view === 'sinal') {
          klass += ` c-${x.circuit % PAL_N}`;
          // Como no artboard: o número do circuito em todos os tiles dele.
          n = String(x.circuit + 1);
          extra = `circuito ${n}`;
        } else {
          klass += ` ph-${x.phase}`;
          n = `L${x.phase + 1}`;
          extra = n;
        }
        if (manual && x.start && state.view !== 'plano') {
          klass += ' is-start';
          extra += ' · início';
        }
      } else if (painted?.has(i)) {
        klass += state.view === 'plano' ? ' is-on' : ' is-on is-unlinked';
        extra = 'por ligar';
      }
      const key = `${klass}|${n}|${extra}`;
      if (cache[i] === key) continue;
      const b = cells[i];
      const span = nums[i];
      if (!b || !span) continue;
      cache[i] = key;
      b.className = klass;
      span.textContent = n;
      b.setAttribute('aria-label', label(i, Boolean(x) || Boolean(painted?.has(i)), extra));
    }
  }

  /** Ferramenta ativa: com Mover a mesa aceita o deslizar do dedo (classe, sem estilo inline). */
  function setTool(tool: DrawState['tool']): void {
    cls(node, 'is-move', tool === 'move');
    if (tool === 'move') stroke = null;
  }

  return { node, render, setTool };
}
