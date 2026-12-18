import type { ScreenResult } from './types';

export type TilePos = { row: number; col: number };
export type TileCircuit = { circuit: number; index: number; isStart: boolean; isEnd: boolean };

/** Ordem de cablagem (porta literal da v1.6.0): coluna a coluna, serpentina — coluna par de baixo para cima, ímpar de cima para baixo. */
export function wiringOrder(tw: number, th: number): TilePos[] {
  const pos: TilePos[] = [];
  for (let i = 0; i < tw * th; i++) {
    const col = Math.floor(i / th);
    const r = i % th;
    const row = col % 2 === 0 ? th - 1 - r : r;
    pos.push({ row, col });
  }
  return pos;
}

/**
 * Circuito de cada tile (índice `row * tw + col`), segundo `wiringOrder` e `circuitSizes` do ecrã.
 * Ecrãs do Draw (`circuitPath`): segue os caminhos explícitos e deixa as células vazias `undefined`.
 */
export function tileCircuitMap(screen: Pick<ScreenResult, 'tw' | 'th' | 'circuitSizes' | 'circuitPath'>): TileCircuit[] {
  if (screen.circuitPath) {
    const out: TileCircuit[] = new Array(screen.tw * screen.th);
    screen.circuitPath.forEach((path, circuit) => {
      const n = path.length;
      path.forEach((p, index) => {
        out[p.row * screen.tw + p.col] = { circuit, index, isStart: index === 0, isEnd: index === n - 1 };
      });
    });
    return out;
  }
  const order = wiringOrder(screen.tw, screen.th);
  const out: TileCircuit[] = new Array(order.length);
  let pos = 0;
  screen.circuitSizes.forEach((n, circuit) => {
    for (let index = 0; index < n; index++, pos++) {
      const p = order[pos];
      if (!p) return;
      out[p.row * screen.tw + p.col] = { circuit, index, isStart: index === 0, isEnd: index === n - 1 };
    }
  });
  return out;
}
