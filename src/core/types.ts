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
