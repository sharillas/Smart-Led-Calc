import type { Controller, ControllerUnits, Redundancy } from './types';

/**
 * Unidades backup 1:1 pela regra de redundância "Portas" (2.2): uma unidade com `m` main só guarda as backups nas
 * suas portas livres se `ports − m ≥ m`; senão precisa de uma controladora backup.
 */
export function backupUnitsFor(chainsPerUnit: number[], ports: number): number {
  return chainsPerUnit.filter((m) => m > 0 && ports - m < m).length;
}

/**
 * Unidades e portas de controladora — reproduz `diagCompute` da v1.6.0.
 * `circuits` é a lista global de circuitos (tiles por circuito, ecrãs por ordem); `tt` o total de tiles.
 */
export function controllerUnits(
  circuits: number[],
  tt: number,
  ctrl: Controller,
  redundancy: Redundancy,
  byUnit?: number[],
  backupUnits?: number,
): ControllerUnits {
  const chainsMain = circuits.length;
  const redunPorts = redundancy === 'ports';
  const redunUnit = redundancy === 'unit';

  // Uma porta por circuito de cada lado (main = início; backup = fim, só em 'ports').
  const portsMain = chainsMain;
  const portsBackup = redunPorts ? chainsMain : 0;
  const portsTotal = portsMain + portsBackup;

  // Unidades main pelas portas; distribuição equilibrada (resto para as primeiras) até caber em ctrl.ports.
  // Com `byUnit` (atribuição de portas da 2.2) a distribuição vem de lá em vez de ser equilibrada.
  let unitsMain = Math.max(1, Math.ceil(portsMain / ctrl.ports));
  let chainsPerUnit: number[];
  if (byUnit) {
    chainsPerUnit = [...byUnit];
    unitsMain = Math.max(1, chainsPerUnit.length);
  } else {
    for (;;) {
      const base = Math.floor(chainsMain / unitsMain);
      const rem = chainsMain % unitsMain;
      const arr: number[] = [];
      for (let i = 0; i < unitsMain; i++) arr.push(base + (i < rem ? 1 : 0));
      if (arr.every((n) => n <= ctrl.ports)) {
        chainsPerUnit = arr;
        break;
      }
      unitsMain++;
    }
  }

  // v1.6.0: em 'ports' há 1 unidade backup por main; em 'unit' não há unitsBackup mas o total duplica.
  // 2.2 (`byUnit` + `backupUnits`): em 'ports' só há unidade backup onde as backups não cabem nas portas livres da unidade.
  const unitsBackup = redunPorts ? (byUnit && backupUnits !== undefined ? backupUnits : unitsMain) : 0;
  const capacityWarn = tt > unitsMain * ctrl.maxTiles;
  const units = redunUnit ? unitsMain * 2 : unitsMain + unitsBackup;

  const tilesPerUnit: number[] = [];
  let idx = 0;
  for (let u = 0; u < unitsMain; u++) {
    let t = 0;
    const n = chainsPerUnit[u] ?? 0;
    for (let i = 0; i < n; i++) {
      t += circuits[idx] ?? 0;
      idx++;
    }
    tilesPerUnit.push(t);
  }

  // Unidades necessárias para caber nas portas E na capacidade de tiles (spec 6.3; a Calculator da v1.6.0 usava ceil(tt / maxTiles)).
  const unitsNeeded = Math.max(unitsMain, Math.ceil(tt / ctrl.maxTiles));

  return { portsMain, portsBackup, portsTotal, unitsMain, unitsBackup, units, unitsNeeded, chainsPerUnit, tilesPerUnit, capacityWarn };
}
