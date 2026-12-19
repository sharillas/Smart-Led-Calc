import { backupUnitsFor, controllerUnits } from './controllers';
import { assignPhases, plugFor } from './electrical';
import { assignPorts, unitLoads } from './ports';
import type { PortAssignment } from './ports';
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

/** Extras de `assembleResult` vindos de `computeLayout`. */
export type AssembleExtra = {
  /** Atribuição de portas já calculada (circuitos em ordem de entrada = ecrã a ecrã). */
  assign?: PortAssignment;
  /** Por defeito `true` (regra 2.2: distribuição por unidade e backups nas portas livres vêm da atribuição); `false` = regra 2.1.2 / v1.6.0 (`legacyRouting`). */
  newRule?: boolean;
};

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
  extra?: AssembleExtra,
): ProjectResult {
  const rules = c.rules;
  const tt = screens.reduce((a, s) => a + s.tt, 0);
  const sizes = screens.flatMap((s) => s.circuitSizes);
  // Portas: com `extra.assign` (computeLayout) vêm de lá; sem ele (Calculator) cada circuito ocupa a porta seguinte.
  const assign =
    extra?.assign ?? assignPorts(sizes, sizes.map(() => null), ctrl, p.redundancy, rules.tilesPerPortCap);
  // Lista global de circuitos pela ordem das portas `(unit, port)`; as fases seguem esta ordem.
  const circuits = assign.order.map((i) => sizes[i] ?? 0);
  const newIndex = new Array<number>(sizes.length).fill(0);
  assign.order.forEach((old, k) => {
    newIndex[old] = k;
  });
  const ports = assign.ports.map((x) => ({ ...x, circuit: newIndex[x.circuit] ?? 0 }));
  const unitLoad = unitLoads(ports, ctrl, assign.unitsMain);
  // Regra 2.2 em todos os caminhos (Calculator incluída); só `legacyRouting` (computeLayout) a desliga.
  // Layout: distribuição por unidade e backupUnits vêm da atribuição de portas. Calculator (sem layout): a
  // distribuição equilibrada da v1.6.0 mantém-se (golden), mas os backups seguem a regra do dono (nas portas livres
  // da mesma unidade; unidade backup só quando não cabem), logo `unitsBackup === backupUnits`.
  const newRule = extra?.newRule ?? true;
  let controller = controllerUnits(circuits, tt, ctrl, p.redundancy);
  let backupUnits = controller.unitsBackup;
  if (newRule && extra?.assign) {
    backupUnits = assign.backupUnits;
    controller = controllerUnits(circuits, tt, ctrl, p.redundancy, unitLoad.map((u) => u.ports), backupUnits);
  } else if (newRule) {
    backupUnits = p.redundancy === 'ports' ? backupUnitsFor(controller.chainsPerUnit, ctrl.ports) : 0;
    controller = controllerUnits(circuits, tt, ctrl, p.redundancy, controller.chainsPerUnit, backupUnits);
  }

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
    controller: { ...controller, ctrl },
    socapex,
    polvos: socapex,
    stock: { brand, ok: tt <= brand.stock, missing: Math.max(0, tt - brand.stock) },
    unlinked: screens.reduce((a, s) => a + (s.unlinked ?? 0), 0),
    manualScreens: [],
    ports,
    unitLoad,
    backupUnits,
    controllerId: ctrl.id,
  };
}
