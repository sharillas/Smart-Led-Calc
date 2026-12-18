import type { TilePos } from './routing';
import { LAYOUT_COLS, LAYOUT_ROWS, MAX_PORT_MAX, MAX_PORT_MIN } from './types';
import type { Layout, Pack, ScreenInput } from './types';

export type LayoutScreen = {
  cells: number[];
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
  tw: number;
  th: number;
  tt: number;
  /** row-major dentro da caixa envolvente, length tw*th */
  mask: boolean[];
};

/** Ecrãs = componentes ligados em 4-vizinhança, ordenados por minCol e depois minRow. */
export function detectScreens(l: Layout): LayoutScreen[] {
  const { cols } = l;
  const pending = new Set(l.cells);
  const screens: LayoutScreen[] = [];
  for (const start of [...l.cells].sort((a, b) => a - b)) {
    if (!pending.has(start)) continue;
    pending.delete(start);
    const stack = [start];
    const cells: number[] = [];
    while (stack.length) {
      const i = stack.pop() as number;
      cells.push(i);
      const r = Math.floor(i / cols);
      const c = i % cols;
      const neighbours: number[] = [];
      if (r > 0) neighbours.push(i - cols);
      if (r < l.rows - 1) neighbours.push(i + cols);
      if (c > 0) neighbours.push(i - 1);
      if (c < cols - 1) neighbours.push(i + 1);
      for (const n of neighbours) {
        if (pending.has(n)) {
          pending.delete(n);
          stack.push(n);
        }
      }
    }
    cells.sort((a, b) => a - b);
    let minRow = Infinity, maxRow = -Infinity, minCol = Infinity, maxCol = -Infinity;
    for (const i of cells) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      if (r < minRow) minRow = r;
      if (r > maxRow) maxRow = r;
      if (c < minCol) minCol = c;
      if (c > maxCol) maxCol = c;
    }
    const tw = maxCol - minCol + 1;
    const th = maxRow - minRow + 1;
    const mask = new Array<boolean>(tw * th).fill(false);
    for (const i of cells) mask[(Math.floor(i / cols) - minRow) * tw + (i % cols - minCol)] = true;
    screens.push({ cells, minRow, maxRow, minCol, maxCol, tw, th, tt: cells.length, mask });
  }
  return screens.sort((a, b) => a.minCol - b.minCol || a.minRow - b.minRow);
}

/**
 * Posições relativas à caixa, coluna a coluna (esquerda→direita). Em cada coluna escolhe-se o sentido
 * (de baixo para cima ou de cima para baixo) cujo primeiro tile é 4-adjacente ao último tile visitado;
 * se ambos ou nenhum o forem, vale a paridade da coluna (par de baixo para cima, ímpar de cima para baixo).
 * Nos retângulos dá a serpentina clássica.
 */
export function serpentineOrder(s: LayoutScreen): TilePos[] {
  const out: TilePos[] = [];
  for (let c = 0; c < s.tw; c++) {
    const colTiles: TilePos[] = [];
    for (let row = s.th - 1; row >= 0; row--) if (s.mask[row * s.tw + c]) colTiles.push({ row, col: c });
    if (!colTiles.length) continue;
    const up = colTiles;
    const down = [...colTiles].reverse();
    const prev = out[out.length - 1];
    const upOk = !!prev && isAdjacent(prev, up[0] as TilePos);
    const downOk = !!prev && isAdjacent(prev, down[0] as TilePos);
    const useUp = upOk !== downOk ? upOk : c % 2 === 0;
    out.push(...(useUp ? up : down));
  }
  return out;
}

/** Dois tiles lado a lado (4-vizinhança): ligam-se com os cabos link de 70 cm. */
export function isAdjacent(a: TilePos, b: TilePos): boolean {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;
}

/**
 * Circuitos na ordem de serpentina: troços de no máximo `maxPort` tiles. Entre tiles só há links de
 * 70 cm, por isso um salto para um tile não adjacente (ex.: do fundo da perna de um L para o braço)
 * fecha o circuito e o tile seguinte começa outro (nova porta). Nos retângulos nunca há saltos.
 */
export function routeScreen(s: LayoutScreen, maxPort: number): TilePos[][] {
  const order = serpentineOrder(s);
  const n = Math.max(1, Math.floor(maxPort));
  const circuits: TilePos[][] = [];
  let cur: TilePos[] = [];
  for (const t of order) {
    const prev = cur[cur.length - 1];
    if (cur.length === n || (prev && !isAdjacent(prev, t))) {
      circuits.push(cur);
      cur = [];
    }
    cur.push(t);
  }
  if (cur.length) circuits.push(cur);
  return circuits;
}

export function layoutToScreens(l: Layout): ScreenInput[] {
  return detectScreens(l).map((s) => ({ wM: s.tw / 2, hM: s.th / 2 }));
}

const bad = (): never => {
  throw new RangeError('Layout inválido');
};

/** Porta de validação para JSON arbitrário (import); devolve um Layout novo, com `cells` ordenadas e únicas. */
export function normalizeLayout(l: unknown): Layout {
  if (typeof l !== 'object' || l === null) return bad();
  const o = l as Record<string, unknown>;
  if (o.cols !== LAYOUT_COLS || o.rows !== LAYOUT_ROWS) return bad();
  if (!Array.isArray(o.cells)) return bad();
  const max = LAYOUT_COLS * LAYOUT_ROWS;
  const seen = new Set<number>();
  for (const v of o.cells as unknown[]) {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v >= max) return bad();
    seen.add(v);
  }
  const mp = o.maxPort;
  if (typeof mp !== 'number' || !Number.isInteger(mp) || mp < MAX_PORT_MIN || mp > MAX_PORT_MAX) return bad();
  if (o.pack !== 'h' && o.pack !== 'v') return bad();
  return { cols: LAYOUT_COLS, rows: LAYOUT_ROWS, cells: [...seen].sort((a, b) => a - b), maxPort: mp, pack: o.pack as Pack };
}

export function toggleCell(l: Layout, i: number, on: boolean): Layout {
  if (!Number.isInteger(i) || i < 0 || i >= l.cols * l.rows) return bad();
  const has = l.cells.includes(i);
  if (on === has) return { ...l, cells: [...l.cells] };
  const cells = on ? [...l.cells, i].sort((a, b) => a - b) : l.cells.filter((c) => c !== i);
  return { ...l, cells };
}
