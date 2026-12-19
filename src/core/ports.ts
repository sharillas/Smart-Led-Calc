import { MAX_PORT_MAX } from './types';
import type { Controller, Redundancy } from './types';

/**
 * Uma porta ocupada de uma controladora. `circuit` é o índice do circuito (em `assignPorts`: o índice de entrada;
 * em `ProjectResult.ports`: o índice em `r.circuits`, já na ordem das portas). `unit`/`port` são 0-based.
 * Porta backup (redundância "Portas"): repete `circuit`/`tiles`/`pct` da main e aponta-lhe com `backupOf`
 * (índice dessa main na lista ordenada).
 */
export type PortInfo = {
  unit: number;
  port: number;
  circuit: number;
  tiles: number;
  pct: number;
  manual: boolean;
  backupOf?: number;
};

/** Carga de uma unidade main: tiles e portas main usadas (sem percentagem — a % é por porta). */
export type UnitLoad = { tiles: number; ports: number };

export type PortAssignment = {
  ports: PortInfo[];
  /** Índices (de entrada) dos circuitos pela ordem global `(unit, port)` das portas main. */
  order: number[];
  unitsMain: number;
  /** Unidades backup 1:1 (e splitter HDMI/DP) precisas onde as backups não cabem nas portas livres da unidade. */
  backupUnits: number;
};

const invalid = (): never => {
  throw new RangeError('Layout inválido');
};

/**
 * Atribui uma porta a cada circuito.
 * - `sizes[i]`: tiles do circuito `i` (ordem de entrada); `manualIdx[i]`: porta global pedida (`unit * ctrl.ports + port`,
 *   0-based) ou `null`/ausente (automático). Pedidas duplicadas → `RangeError('Layout inválido')`.
 * - As main enchem as portas de cada unidade por ordem, até `ctrl.ports`: os pedidos ficam onde pedem (o manual ganha
 *   sempre), os restantes ocupam as portas livres mais baixas, abrindo uma unidade nova só quando a atual está cheia.
 * - Redundância `'ports'`, por unidade com `m` main: se `ports − m ≥ m`, cada main (por ordem de porta) ganha uma
 *   backup nas portas livres da mesma unidade, por ordem crescente (`backupOf` = índice da main); senão a unidade
 *   conta em `backupUnits` (controladora backup 1:1, sem entradas de backup).
 * - `maxPort`: tiles por porta, para `pct = tiles / maxPort` (máx. 100).
 * - `isManual[i]`: o circuito `i` vem de `layout.manual` (com ou sem porta pedida); ausente = manual só se tem porta pedida.
 */
export function assignPorts(
  sizes: number[],
  manualIdx: (number | null | undefined)[],
  ctrl: Controller,
  redundancy: Redundancy = 'none',
  maxPort: number = MAX_PORT_MAX,
  isManual?: boolean[],
): PortAssignment {
  const P = Math.max(1, Math.floor(ctrl.ports));
  const n = sizes.length;
  const requested = new Set<number>();
  const slot = new Array<number | null>(n).fill(null);
  for (let i = 0; i < n; i++) {
    const g = manualIdx[i];
    if (g === null || g === undefined) continue;
    if (!Number.isInteger(g) || g < 0 || requested.has(g)) return invalid();
    requested.add(g);
    slot[i] = g;
  }
  const taken = new Set<number>(requested);
  let cursor = 0;
  for (let i = 0; i < n; i++) {
    if (slot[i] !== null) continue;
    while (taken.has(cursor)) cursor++;
    slot[i] = cursor;
    taken.add(cursor);
  }

  const cap = Math.max(1, maxPort);
  const pctOf = (tiles: number): number => Math.min(100, (tiles * 100) / cap);
  const mains = sizes
    .map((tiles, i) => {
      const g = slot[i] as number;
      const info: PortInfo = {
        unit: Math.floor(g / P),
        port: g % P,
        circuit: i,
        tiles,
        pct: pctOf(tiles),
        manual: isManual?.[i] ?? (manualIdx[i] !== null && manualIdx[i] !== undefined),
      };
      return info;
    })
    .sort((a, b) => a.unit - b.unit || a.port - b.port);

  const unitsMain = mains.length ? (mains[mains.length - 1] as PortInfo).unit + 1 : 0;
  const entries: { info: PortInfo; main?: PortInfo }[] = mains.map((info) => ({ info }));
  let backupUnits = 0;
  if (redundancy === 'ports') {
    for (let u = 0; u < unitsMain; u++) {
      const mine = mains.filter((m) => m.unit === u);
      const m = mine.length;
      if (m === 0) continue;
      if (P - m < m) {
        backupUnits++;
        continue;
      }
      const used = new Set(mine.map((x) => x.port));
      const free: number[] = [];
      for (let q = 0; q < P && free.length < m; q++) if (!used.has(q)) free.push(q);
      mine.forEach((main, k) => {
        entries.push({
          info: { unit: u, port: free[k] as number, circuit: main.circuit, tiles: main.tiles, pct: main.pct, manual: main.manual },
          main,
        });
      });
    }
  }
  entries.sort((a, b) => a.info.unit - b.info.unit || a.info.port - b.info.port);
  const indexOf = new Map<PortInfo, number>();
  entries.forEach((e, k) => indexOf.set(e.info, k));
  for (const e of entries) if (e.main) e.info.backupOf = indexOf.get(e.main) as number;

  return {
    ports: entries.map((e) => e.info),
    order: mains.map((m) => m.circuit),
    unitsMain,
    backupUnits,
  };
}

/** Tiles e portas main usadas por unidade main (as backups não contam). */
export function unitLoads(ports: PortInfo[], _ctrl: Controller, unitsMain: number): UnitLoad[] {
  const out: UnitLoad[] = Array.from({ length: unitsMain }, () => ({ tiles: 0, ports: 0 }));
  for (const p of ports) {
    if (p.backupOf !== undefined) continue;
    const l = out[p.unit];
    if (!l) continue;
    l.tiles += p.tiles;
    l.ports += 1;
  }
  return out;
}

/** `P3`, ou `C2·P3` quando há mais de uma unidade main. */
export function portLabel(p: Pick<PortInfo, 'unit' | 'port'>, unitsMain: number): string {
  return unitsMain > 1 ? `C${p.unit + 1}·P${p.port + 1}` : `P${p.port + 1}`;
}

/** Etiqueta do tile: porta e ordem dentro da porta (1-based), ex. `P3.2` / `C2·P3.2`. */
export function tileLabel(p: Pick<PortInfo, 'unit' | 'port'>, order: number, unitsMain: number): string {
  return `${portLabel(p, unitsMain)}.${order}`;
}

/** Coordenada de uma célula da mesa (índice `row*24+col`): coluna em letra A–X, linha em número, ex. `A1`, `X12`. */
export function coordLabel(i: number): string {
  return `${String.fromCharCode(65 + (i % 24))}${Math.floor(i / 24) + 1}`;
}
