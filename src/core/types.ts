export interface Brand {
  id: string;
  name: string;
  short: string;
  powerW: number;
  perBox: number;
  stock: number;
}

export interface Controller {
  id: string;
  name: string;
  /** Nome sem o fabricante (ex.: "MCTRL 4K"), para rótulos curtos. */
  short?: string;
  ports: number;
  maxTiles: number;
  default?: boolean;
}

export interface Rules {
  voltage: number;
  tilesPerPortCap: number;
  circuitsPerSocapex: number;
  stackEveryCols: number;
  pesosPerMeter: number;
  garrasPerStack: number;
  pesoKg: number;
  quadroOptionsA: number[];
  plugOptionsA: number[];
  singlePhaseMaxA: number;
  spensPerFrames: number;
  ratio: { r169: [number, number]; r43: [number, number] };
}

export interface Catalog {
  version: string;
  tile: { sizeMm: number; pxPerTile: number; weightKg: number };
  brands: Brand[];
  controllers: Controller[];
  rules: Rules;
  cables: { id: string; name: string }[];
}

// ---- Entrada/saída do motor de cálculo (compute.ts) ----

import type { assignPhases, Plug } from './electrical';
import type { PortInfo, UnitLoad } from './ports';
import type { ratioInfo } from './ratio';
import type { TilePos } from './routing';

export type { Plug };

export type Mount = 'chao' | 'suspenso';
export type Redundancy = 'none' | 'ports' | 'unit';

export type ScreenInput = { wM: number; hM: number };

export type ProjectInput = {
  brandId: string;
  controllerId: string;
  mount: Mount;
  redundancy: Redundancy;
  gapM: number;
  /** Ignorado quando `layout` existe (os ecrãs passam a ser derivados do layout). */
  screens: ScreenInput[];
  /** Mesa do Draw: quando existe, `compute()` usa `computeLayout` (ecrãs mascarados). */
  layout?: Layout | null;
  /** Só `computeLayout`: circuitos pela regra de versões antigas, para revalidar o picking: `1`/`true` = 2.1.0 (paridade da coluna), `2` = 2.1.1 (ecrã sem circuitos manuais fica por ligar). */
  legacyRouting?: boolean | 1 | 2 | 3;
};

export type ScreenResult = {
  wM: number;
  hM: number;
  tw: number;
  th: number;
  tt: number;
  pxW: number;
  pxH: number;
  areaM2: number;
  weightKg: number;
  perCircuit: number;
  circuitSizes: number[];
  circuits: number;
  stacks: number;
  frames: number;
  garras: number;
  caixas: number;
  pesosCount: number;
  /** Só em ecrãs do Draw: máscara row-major dentro da caixa envolvente (length `tw*th`). */
  cells?: boolean[];
  /** Só em ecrãs do Draw: tiles de cada circuito pela ordem de cablagem (posições relativas à caixa). */
  circuitPath?: TilePos[][];
  /** Índice global (em `ProjectResult.circuits`/`electrical.phases`) de cada circuito do ecrã (`circuitSizes[k]`, `circuitPath[k]`); depois de `assembleResult`. Com portas manuais a ordem global segue `(unit, port)`, por isso não é `offset + k`. */
  circuitIndex?: number[];
  /** Só em ecrãs do Draw com ligações manuais: tiles sem circuito; `0` caso contrário. */
  unlinked?: number;
};

export type ControllerUnits = {
  portsMain: number;
  portsBackup: number;
  portsTotal: number;
  unitsMain: number;
  unitsBackup: number;
  units: number;
  /** Unidades main que cabem nas portas E nos tiles: max(unitsMain, ceil(tt / maxTiles)). Usado na Calculator. */
  unitsNeeded: number;
  chainsPerUnit: number[];
  tilesPerUnit: number[];
  capacityWarn: boolean;
};

export type Electrical = ReturnType<typeof assignPhases>;

export type Totals = {
  frames: number;
  stacks: number;
  pesosCount: number;
  garras: number;
  caixas: number;
  spens: number;
  manilhas: number;
};

export type PickingGroup = 'scr' | 'est' | 'cab' | 'pwr' | 'ctrl';

export type PickingItem = {
  key: string;
  group: PickingGroup;
  name: string;
  rule: string;
  qty: number;
  unit: string;
  qtyText: string;
  warn?: boolean;
};

export type ProjectResult = {
  mount: Mount;
  gapM: number;
  totals: Totals;
  screens: ScreenResult[];
  tt: number;
  weightKg: number;
  circuits: number[];
  electrical: Electrical;
  plug: Plug;
  controller: ControllerUnits & { ctrl: Controller };
  socapex: number;
  polvos: number;
  stock: { brand: Brand; ok: boolean; missing: number };
  /** Tiles sem circuito (só com ligações manuais no Draw); `0` nos restantes resultados. */
  unlinked: number;
  /** Só com layout: índices (0-based) dos ecrãs manuais (algum circuito manual começa neles); `[]` caso contrário. */
  manualScreens: number[];
  /** Só com layout: por ecrã (length `tw*th`), ordem global 1-based de cada tile na cablagem; 0 nas células vazias. */
  stockOrder?: number[][];
  /** Só com layout: o layout que deu origem ao resultado. */
  layout?: Layout;
  /** Portas ocupadas por `(unit, port)`: main e (redundância "Portas") backup. Sempre presente (Calculator: um circuito por porta). */
  ports: PortInfo[];
  /** Tiles e portas main usadas por unidade main (sem percentagem: a % é por porta). */
  unitLoad: UnitLoad[];
  /** Unidades backup 1:1 (regra 2.1.2: uma por main; regra 2.2: só as unidades onde as backups não cabem). */
  backupUnits: number;
  /** Controladora usada (`layout.controllerId` ou a do projeto). */
  controllerId: string;
};

export type RatioInfo = ReturnType<typeof ratioInfo>;

export type Pack = 'h' | 'v';
export type Layout = {
  cols: number;
  rows: number;
  cells: number[];
  maxPort: number;
  pack: Pack;
  /**
   * Circuitos desenhados à mão (ferramenta Ligar): cada um a lista ordenada de células globais `row*24+col`.
   * Ausente = automático (serpentina). Nunca `[]` (vazio ⇒ sem a chave). Saneado por `pruneManual`.
   */
  manual?: number[][];
  /** Controladora escolhida no Draw (ausente = a do projeto / por defeito do catálogo). */
  controllerId?: string;
  /** Redundância escolhida no Draw (ausente = a do projeto). Tem precedência sobre `project.redundancy`. */
  redundancy?: Redundancy;
  /**
   * Cablagem 2.2: porta global (`unit * ctrl.ports + port`, 0-based) de cada circuito manual; paralelo a `manual`
   * (inteiros ≥ 0 únicos; `null` = sem porta pedida, ocupa a livre mais baixa como um automático). Ausente = os
   * manuais ocupam portas pela ordem (2.1.2).
   */
  manualPorts?: (number | null)[];
};
export const LAYOUT_COLS = 24;
export const LAYOUT_ROWS = 12;
export const MAX_PORT_MIN = 4;
export const MAX_PORT_MAX = 16;
/** Limite (exclusivo) da porta global pedida em `Layout.manualPorts`: bem acima de qualquer uso real, só impede entradas absurdas. */
export const MAX_PORT_INDEX = LAYOUT_COLS * LAYOUT_ROWS * 4;
