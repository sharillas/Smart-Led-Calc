import { controllerUnits } from './controllers';
import { assignPhases, plugFor } from './electrical';
import { totalsFor } from './totals';
import type { Brand, Catalog, Controller, ProjectInput, ProjectResult, Rules, ScreenResult } from './types';

/** Estrutura de chão de uma caixa `tw` tiles × `hM` metros (regras da v1.6.0). Partilhada por `compute` e `computeLayout`. */
export function screenStructure(tw: number, hM: number, rules: Rules) {
  const stackCols = Math.max(1, Math.ceil(tw / rules.stackEveryCols));
  const stackRows = Math.max(1, Math.ceil(hM));
  const stacks = stackCols * stackRows;
  return {
    stacks,
    frames: tw,
    garras: stacks * rules.garrasPerStack,
    pesosCount: stackCols * rules.pesosPerMeter * stackRows,
  };
}

/**
 * Parte comum do resultado do projeto a partir dos ecrãs já calculados: lista global de circuitos,
 * elétrica, ficha, socapex/polvos, controladora, stock e totais. Usada por `compute` e `computeLayout`.
 */
export function assembleResult(
  p: Pick<ProjectInput, 'mount' | 'gapM' | 'redundancy'>,
  screens: ScreenResult[],
  brand: Brand,
  ctrl: Controller,
  c: Catalog,
): ProjectResult {
  const rules = c.rules;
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
    unlinked: screens.reduce((a, s) => a + (s.unlinked ?? 0), 0),
    manualScreens: [],
  };
}
