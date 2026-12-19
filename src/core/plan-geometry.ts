import { wiringOrder, type TilePos } from './routing';
import type { ProjectResult, ScreenResult } from './types';

/** Geometria pura do plano 2D (sem DOM): partilhada pelo ecrã (`plan2d`) e pelos PDFs. */
export type PlanBox = { w: number; h: number };
export type PlanScreenGeom = { x: number; y: number; w: number; h: number; tw: number; th: number };
export type PlanGeometry = { scale: number; screens: PlanScreenGeom[]; groundY: number; totalW: number };

/** Máximo de px por tile no plano (o composto cabe em 330×140 a ≤ 26 px). */
export const MAX_TILE_PX = 26;
/** Mínimo de px por tile no ecrã: abaixo disto o plano fica ilegível e passa a deslocar na horizontal. */
export const MIN_TILE_PX = 4;

export type RGB = [number, number, number];
/** `SOFT` da v1.6.0: cor suave por ecrã no plano (papel branco). */
export const SOFT_PAPER: RGB[] = [[225, 237, 251], [251, 227, 229], [226, 244, 228], [253, 243, 216], [243, 232, 253], [224, 247, 245]];
/** `DIAG_PAL` da v1.6.0 reduzida a 8 cores distinguíveis (ciano claro trocado por laranja). */
export const DIAG_PAL = ['#7DD3FC', '#FCA5A5', '#86EFAC', '#FCD34D', '#C4B5FD', '#FDBA74', '#F9A8D4', '#BEF264'];
/** Fases: L1 âmbar, L2 azul, L3 verde (v1.6.0). */
export const PHASE_COLORS = ['#D97706', '#2563EB', '#16A34A'];

/**
 * Plano frontal: ecrãs lado a lado, pela ordem, alinhados pela base (`groundY`).
 * Coordenadas locais a partir de (0, 0); `scale` em unidades (px ou mm) por tile.
 */
export function planGeometry(
  r: Pick<ProjectResult, 'screens'>,
  box: PlanBox,
  opts: { gapPx?: number; maxScale?: number; minScale?: number } = {},
): PlanGeometry {
  const gap = opts.gapPx ?? 12;
  const n = r.screens.length;
  const sumTw = r.screens.reduce((a, s) => a + s.tw, 0);
  const maxTh = r.screens.reduce((a, s) => Math.max(a, s.th), 0);
  const avail = Math.max(1, box.w - gap * Math.max(0, n - 1));
  const fit = Math.min(opts.maxScale ?? MAX_TILE_PX, avail / Math.max(1, sumTw), box.h / Math.max(1, maxTh));
  // `minScale` (só no ecrã): com muitos ecrãs o total passa a largura da caixa em vez de encolher mais.
  const scale = Math.max(opts.minScale ?? 0, fit);
  const groundY = maxTh * scale;
  let x = 0;
  const screens = r.screens.map((s) => {
    const w = s.tw * scale;
    const h = s.th * scale;
    const g = { x, y: groundY - h, w, h, tw: s.tw, th: s.th };
    x += w + gap;
    return g;
  });
  return { scale, screens, groundY, totalW: sumTw * scale + gap * Math.max(0, n - 1) };
}

/** Índice global do primeiro circuito de cada ecrã (ordem de `compute`: ecrã a ecrã). */
export function circuitOffsets(screens: Pick<ScreenResult, 'circuitSizes'>[]): number[] {
  let acc = 0;
  return screens.map((s) => {
    const o = acc;
    acc += s.circuitSizes.length;
    return o;
  });
}

/** Tiles de cada circuito do ecrã, pela ordem de cablagem (`wiringOrder`); ecrãs do Draw devolvem `circuitPath`. */
export function circuitPaths(s: Pick<ScreenResult, 'tw' | 'th' | 'circuitSizes' | 'circuitPath'>): TilePos[][] {
  if (s.circuitPath) return s.circuitPath;
  const order = wiringOrder(s.tw, s.th);
  let pos = 0;
  return s.circuitSizes.map((n) => {
    const out = order.slice(pos, pos + n);
    pos += n;
    return out;
  });
}

/** Ecrã do Draw com células vazias na caixa envolvente (um ecrã do Draw cheio desenha-se como um retângulo). */
export function isMasked(s: Pick<ScreenResult, 'cells'>): boolean {
  return !!s.cells && s.cells.some((c) => !c);
}

/**
 * Ponto do rótulo "ECRAN n", em unidades de tile relativas ao canto superior esquerdo da caixa do ecrã
 * (x → colunas, y → linhas): o centróide das células reais. Num retângulo é o centro da caixa; se o
 * centróide cair numa célula vazia (L, U), usa o centro da célula real mais próxima, para o rótulo ficar
 * sempre sobre um tile pintado (`cells[floor(y) * tw + floor(x)] === true`).
 */
export function labelAnchor(s: Pick<ScreenResult, 'tw' | 'th' | 'cells'>): { x: number; y: number } {
  const tiles = screenTiles(s);
  if (!tiles.length || tiles.length === s.tw * s.th) return { x: s.tw / 2, y: s.th / 2 };
  let sx = 0;
  let sy = 0;
  for (const t of tiles) {
    sx += t.col + 0.5;
    sy += t.row + 0.5;
  }
  const c = { x: sx / tiles.length, y: sy / tiles.length };
  if (s.cells![Math.floor(c.y) * s.tw + Math.floor(c.x)]) return c;
  let best = c;
  let bd = Infinity;
  for (const t of tiles) {
    const d = (t.col + 0.5 - c.x) ** 2 + (t.row + 0.5 - c.y) ** 2;
    if (d < bd) {
      bd = d;
      best = { x: t.col + 0.5, y: t.row + 0.5 };
    }
  }
  return best;
}

/** Tiles reais do ecrã (posições relativas à caixa, `row * tw + col`): sem máscara, a caixa toda. */
export function screenTiles(s: Pick<ScreenResult, 'tw' | 'th' | 'cells'>): TilePos[] {
  const out: TilePos[] = [];
  for (let row = 0; row < s.th; row++) for (let col = 0; col < s.tw; col++) if (!s.cells || s.cells[row * s.tw + col]) out.push({ row, col });
  return out;
}

/**
 * Índice global do circuito `local` do ecrã `si`: `circuitIndex` quando existe (com `manualPorts` a ordem global
 * segue as portas); senão `offsets[si] + local` (ecrã a ecrã).
 */
export function circuitGlobal(screens: Pick<ScreenResult, 'circuitIndex'>[], offsets: number[], si: number, local: number): number {
  return screens[si]?.circuitIndex?.[local] ?? (offsets[si] ?? 0) + local;
}
