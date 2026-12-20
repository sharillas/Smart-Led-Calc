import { controllerUnits } from './controllers';
import { assignPhases, plugFor } from './electrical';
import { assignPorts, unitLoads } from './ports';
import type { PortAssignment, PortInfo } from './ports';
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
  /** Por defeito `true` (regra 2.2: distribuição por unidade e backups na metade superior das portas vêm da atribuição); `false` = regra 2.1.2 / v1.6.0 (`legacyRouting`). */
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
    extra?.assign ?? assignPorts(sizes, sizes.map(() => null), ctrl, extra?.newRule === false ? 'none' : p.redundancy, rules.tilesPerPortCap);
  // Lista global de circuitos pela ordem das portas `(unit, port)`; as fases seguem esta ordem.
  const circuits = assign.order.map((i) => sizes[i] ?? 0);
  const newIndex = new Array<number>(sizes.length).fill(0);
  assign.order.forEach((old, k) => {
    newIndex[old] = k;
  });
  // Ligação circuito ↔ ecrã: o circuito de entrada `k` é o `local`-ésimo do ecrã `screen`; `circuitIndex` guarda o
  // índice global (na ordem das portas) de cada circuito do ecrã, para quem percorre `circuitPath` por ecrã.
  const owner: { screen: number; local: number }[] = [];
  screens.forEach((s, si) => {
    s.circuitIndex = s.circuitSizes.map((_, local) => {
      owner.push({ screen: si, local });
      return newIndex[owner.length - 1] ?? 0;
    });
  });
  const ports: PortInfo[] = assign.ports.map((x) => {
    const o = owner[x.circuit] ?? { screen: 0, local: 0 };
    const path = screens[o.screen]?.circuitPath?.[o.local];
    return { ...x, circuit: newIndex[x.circuit] ?? 0, screen: o.screen, ...(path ? { path } : {}) };
  });
  const unitLoad = unitLoads(ports, ctrl, assign.unitsMain);
  // Todos os caminhos (Calculator e Draw): distribuição por unidade (mínimo de unidades, equilibrada, como na v1.6.0)
  // e backupUnits vêm da atribuição de portas, logo `unitsBackup === backupUnits`. Só `legacyRouting` usa a regra antiga.
  const newRule = extra?.newRule ?? true;
  const controller = newRule
    ? controllerUnits(circuits, tt, ctrl, p.redundancy, unitLoad.map((u) => u.ports), assign.backupUnits)
    : controllerUnits(circuits, tt, ctrl, p.redundancy);
  const backupUnits = newRule ? assign.backupUnits : controller.unitsBackup;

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
