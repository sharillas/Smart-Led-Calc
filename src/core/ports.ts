import type { TilePos } from './routing';
import { LAYOUT_COLS, MAX_PORT_INDEX, MAX_PORT_MAX } from './types';
import type { Controller, Redundancy } from './types';

/**
 * Uma porta ocupada de uma controladora. `circuit` é o índice do circuito (em `assignPorts`: o índice de entrada;
 * em `ProjectResult.ports`: o índice em `r.circuits`, já na ordem das portas). `unit`/`port` são 0-based.
 * Porta backup (redundância "Portas"): repete `circuit`/`tiles`/`pct` da main e aponta-lhe com `backupOf`
 * (índice dessa main na lista ordenada).
 */
export type AssignedPort = {
  unit: number;
  port: number;
  circuit: number;
  tiles: number;
  pct: number;
  manual: boolean;
  backupOf?: number;
};

/**
 * `AssignedPort` + de onde vem o circuito: `screen` (índice do ecrã) e `path` (tiles do circuito, relativos à caixa
 * do ecrã, só nos ecrãs do Draw), preenchidos por `assembleResult`; a backup repete os da main.
 */
export type PortInfo = AssignedPort & { screen: number; path?: TilePos[] };

/** Carga de uma unidade main: tiles e portas main usadas (sem percentagem — a % é por porta). */
export type UnitLoad = { tiles: number; ports: number };

export type PortAssignment = {
  ports: AssignedPort[];
  /** Índices (de entrada) dos circuitos pela ordem global `(unit, port)` das portas main. */
  order: number[];
  unitsMain: number;
  /** Unidades backup 1:1 (e splitter HDMI/DP) precisas onde as backups não cabem na metade superior das portas da unidade. */
  backupUnits: number;
};

const invalid = (): never => {
  throw new RangeError('Layout inválido');
};

/**
 * Atribui uma porta a cada circuito.
 * - `sizes[i]`: tiles do circuito `i` (ordem de entrada); `manualIdx[i]`: porta global pedida (`unit * ctrl.ports + port`,
 *   0-based) ou `null`/ausente (automático). Pedidas duplicadas → `RangeError('Layout inválido')`.
 * - Unidades como na v1.6.0: `max(1, ceil(main / ports))` (mais se uma porta pedida cair além), main automáticas
 *   equilibradas entre elas (resto para as primeiras); os pedidos ficam onde pedem (o manual ganha sempre) e os
 *   automáticos ocupam as portas livres mais baixas da sua unidade.
 * - Redundância `'ports'` (`half = floor(ports / 2)`): main na metade inferior, backups na superior, posições fixas.
 *   Por unidade com `m ≤ half` main (todas `< half`), a backup da k-ésima main (por ordem de porta) fica em `half + k`
 *   (`backupOf` = índice da main); com `m > half` a unidade conta em `backupUnits` (controladora backup 1:1, sem
 *   entradas de backup). Se todas as main cabem (`n ≤ half`): uma só unidade e pedidos manuais `≥ half` ficam automáticos.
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
  const placed = new Set<number>(); // pedidos que ficam fixos (os outros contam como automáticos)
  const slot = new Array<number | null>(n).fill(null);
  // Redundância "Portas": metade inferior = main, metade superior (`half…P-1`) = backups, fixas (a backup da k-ésima
  // main, por ordem de porta, fica em `half + k`; MCTRL 4K: P1–P8 main, P9–P16 backup). Se todas as main cabem na metade
  // inferior (`n ≤ half`) há uma só unidade e os pedidos manuais `≥ half` contam como automáticos (a porta pedida seria
  // uma backup); as portas `< half` livres continuam disponíveis para mais main.
  const half = Math.floor(P / 2);
  const singleHalf = redundancy === 'ports' && n <= half;
  const reqPlaced = new Array<boolean>(n).fill(false);
  for (let i = 0; i < n; i++) {
    const g = manualIdx[i];
    if (g === null || g === undefined) continue;
    if (!Number.isInteger(g) || g < 0 || g >= MAX_PORT_INDEX || requested.has(g)) return invalid();
    requested.add(g);
    if (singleHalf && g >= half) continue; // pedido na metade superior (reservada às backups): automático
    placed.add(g);
    slot[i] = g;
    reqPlaced[i] = true;
  }
  // Unidades como na v1.6.0: o mínimo que cabe (`ceil(mains / ports)`, mais se uma porta pedida cair numa unidade
  // posterior) e os automáticos equilibrados entre elas (resto para as primeiras); os pedidos ficam fixos.
  const autos: number[] = [];
  for (let i = 0; i < n; i++) if (slot[i] === null) autos.push(i);
  let units = Math.max(1, Math.ceil(n / P));
  for (const g of placed) units = Math.max(units, Math.floor(g / P) + 1);
  let want: number[] = [];
  let fixed: number[] = [];
  for (;;) {
    fixed = new Array<number>(units).fill(0);
    for (const g of placed) fixed[Math.floor(g / P)] = (fixed[Math.floor(g / P)] ?? 0) + 1;
    const base = Math.floor(n / units);
    const rem = n % units;
    want = Array.from({ length: units }, (_, u) => Math.min(P - (fixed[u] ?? 0), Math.max(0, base + (u < rem ? 1 : 0) - (fixed[u] ?? 0))));
    let sum = want.reduce((a, b) => a + b, 0);
    for (let u = units - 1; u >= 0 && sum > autos.length; u--) {
      const cut = Math.min(want[u] ?? 0, sum - autos.length);
      want[u] = (want[u] ?? 0) - cut;
      sum -= cut;
    }
    for (let u = 0; u < units && sum < autos.length; u++) {
      const add = Math.min(P - (fixed[u] ?? 0) - (want[u] ?? 0), autos.length - sum);
      want[u] = (want[u] ?? 0) + add;
      sum += add;
    }
    if (sum === autos.length) break;
    units++;
  }
  const taken = new Set<number>(placed);
  let next = 0;
  for (let u = 0; u < units; u++) {
    let q = 0;
    for (let k = 0; k < (want[u] ?? 0); k++) {
      while (taken.has(u * P + q)) q++;
      const g = u * P + q;
      taken.add(g);
      slot[autos[next++] as number] = g;
    }
  }

  const cap = Math.max(1, maxPort);
  const pctOf = (tiles: number): number => Math.min(100, (tiles * 100) / cap);
  const mains = sizes
    .map((tiles, i) => {
      const g = slot[i] as number;
      const info: AssignedPort = {
        unit: Math.floor(g / P),
        port: g % P,
        circuit: i,
        tiles,
        pct: pctOf(tiles),
        manual: isManual?.[i] ?? reqPlaced[i] === true,
      };
      return info;
    })
    .sort((a, b) => a.unit - b.unit || a.port - b.port);

  const unitsMain = mains.length ? (mains[mains.length - 1] as AssignedPort).unit + 1 : 0;
  const entries: { info: AssignedPort; main?: AssignedPort }[] = mains.map((info) => ({ info }));
  let backupUnits = 0;
  if (redundancy === 'ports') {
    for (let u = 0; u < unitsMain; u++) {
      const mine = mains.filter((m) => m.unit === u);
      const m = mine.length;
      if (m === 0) continue;
      // Mais main do que a metade, ou alguma main já na metade superior (só multi-unidade, por pedido manual):
      // não há lugar fixo para as backups -> controladora backup 1:1.
      if (m > half || mine.some((x) => x.port >= half)) {
        backupUnits++;
        continue;
      }
      mine.forEach((main, k) => {
        entries.push({
          info: { unit: u, port: half + k, circuit: main.circuit, tiles: main.tiles, pct: main.pct, manual: main.manual },
          main,
        });
      });
    }
  }
  entries.sort((a, b) => a.info.unit - b.info.unit || a.info.port - b.info.port);
  const indexOf = new Map<AssignedPort, number>();
  entries.forEach((e, k) => indexOf.set(e.info, k));
  for (const e of entries) if (e.main) e.info.backupOf = indexOf.get(e.main) as number;

  return {
    ports: entries.map((e) => e.info),
    order: mains.map((m) => m.circuit),
    unitsMain,
    backupUnits,
  };
}

/**
 * A porta global `g` (`unit * P + port`) é lugar de backup? Só com redundância `'ports'`, na metade superior
 * (`port ≥ floor(P / 2)`) de uma unidade com menos de `half` main, todas na metade inferior (inclui a unidade ainda
 * vazia). Com a metade inferior cheia (`m === half`) a superior passa a escolher-se para main: a cadeia seguinte
 * faz a unidade precisar de controladora backup + splitter (`backupUnits`).
 */
export function isBackupSlot(
  ports: Pick<AssignedPort, 'unit' | 'port' | 'backupOf'>[],
  g: number,
  P: number,
  redundancy: Redundancy | undefined,
): boolean {
  if (redundancy !== 'ports') return false;
  const half = Math.floor(P / 2);
  if (g % P < half) return false;
  const mains = ports.filter((p) => p.backupOf === undefined && p.unit === Math.floor(g / P));
  return mains.length < half && mains.every((p) => p.port < half);
}

/** Tiles e portas main usadas por unidade main (as backups não contam). */
export function unitLoads(ports: Pick<AssignedPort, 'unit' | 'tiles' | 'backupOf'>[], _ctrl: Controller, unitsMain: number): UnitLoad[] {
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
  return `${String.fromCharCode(65 + (i % LAYOUT_COLS))}${Math.floor(i / LAYOUT_COLS) + 1}`;
}
