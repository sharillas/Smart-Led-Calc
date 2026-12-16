import { brandById, controllerById, defaultController } from '../data/catalog';
import { circuitSizes, circuitTiles } from './circuits';
import { controllerUnits } from './controllers';
import { assignPhases, plugFor } from './electrical';
import { ratioInfo } from './ratio';
import { tilesFor } from './tiles';
import { totalsFor } from './totals';
import { assertScreens } from './validate';
import type { Brand, Catalog, ProjectInput, ProjectResult, RatioInfo, ScreenResult } from './types';

function screenResult(wM: number, hM: number, brand: Brand, c: Catalog): ScreenResult {
  const rules = c.rules;
  const t = tilesFor(wM, hM, c.tile);
  // Circuitos verticais (sempre): colunas inteiras até ao limite por porta.
  const perCircuit = Math.min(circuitTiles(t.th, rules.tilesPerPortCap), t.tt);
  const sizes = circuitSizes(t.tt, perCircuit);
  const stackCols = Math.max(1, Math.ceil(t.tw / rules.stackEveryCols));
  const stackRows = Math.max(1, Math.ceil(hM));
  const stacks = stackCols * stackRows;
  return {
    wM,
    hM,
    ...t,
    perCircuit,
    circuitSizes: sizes,
    circuits: sizes.length,
    stacks,
    frames: t.tw,
    garras: stacks * rules.garrasPerStack,
    caixas: Math.ceil(t.tt / brand.perBox),
    pesosCount: stackCols * rules.pesosPerMeter * stackRows,
  };
}

/** Motor de cálculo do projeto (ecrãs + marca + controladora). Medidas já arredondadas a 0,5 m (ver `normalizeProjectInput`). */
export function compute(p: ProjectInput, c: Catalog): ProjectResult {
  assertScreens(p.screens);
  const rules = c.rules;
  const brand = brandById(c, p.brandId);
  const ctrl = controllerById(c, p.controllerId);

  const screens = p.screens.map((s) => screenResult(s.wM, s.hM, brand, c));
  const tt = screens.reduce((a, s) => a + s.tt, 0);
  const circuits = screens.flatMap((s) => s.circuitSizes);

  const electrical = assignPhases(circuits, brand.powerW, rules.voltage);
  const plug = plugFor(electrical.totalA, electrical.maxPhaseA, circuits.length, rules);
  const socapex = Math.ceil(circuits.length / rules.circuitsPerSocapex);

  return {
    mount: p.mount,
    gapM: p.gapM,
    totals: totalsFor({ screens }, p.mount, rules),
    screens,
    tt,
    weightKg: tt * c.tile.weightKg,
    circuits,
    electrical,
    plug,
    controller: { ...controllerUnits(circuits, tt, ctrl, p.redundancy), ctrl },
    socapex,
    polvos: socapex,
    stock: { brand, ok: tt <= brand.stock, missing: Math.max(0, tt - brand.stock) },
  };
}

/** Calculator: um ecrã, controladora por omissão, no chão, sem redundância. */
export function computeScreen(
  wM: number,
  hM: number,
  brandId: string,
  c: Catalog,
): ProjectResult & { ratio: RatioInfo } {
  const r = compute(
    {
      brandId,
      controllerId: defaultController(c).id,
      mount: 'chao',
      redundancy: 'none',
      gapM: 0.5,
      screens: [{ wM, hM }],
    },
    c,
  );
  return { ...r, ratio: ratioInfo(wM, hM, c.rules) };
}
