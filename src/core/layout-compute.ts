import { brandById, controllerById } from '../data/catalog';
import { assembleResult, screenStructure } from './assemble';
import { detectScreens, isManualScreen, legacyRouteScreen, pruneManual, routeScreen } from './layout';
import type { Catalog, Layout, ProjectInput, ProjectResult, ScreenResult } from './types';

/**
 * Cálculo a partir da mesa do Draw: um ecrã por componente ligado, mascarado dentro da caixa envolvente.
 * `tt`, `caixas`, área e peso contam os tiles reais; a estrutura de chão é a da caixa envolvente (conservador);
 * circuitos em serpentina por `layout.maxPort`. O resto (elétrica, ficha, controladora, stock, totais) é
 * exatamente o de `compute()` sobre a lista global de circuitos. `p.screens` é ignorado.
 */
export function computeLayout(p: ProjectInput & { layout: Layout }, c: Catalog): ProjectResult {
  // Circuitos manuais saneados (células apagadas, saltos, maxPort); sem eles, serpentina.
  const manual = pruneManual(p.layout);
  const layout: Layout = { ...p.layout, cells: [...p.layout.cells] };
  if (manual) layout.manual = manual;
  else delete layout.manual;
  const rules = c.rules;
  const brand = brandById(c, p.brandId);
  const ctrl = controllerById(c, p.controllerId);
  const tileM = c.tile.sizeMm / 1000;

  // legacyRouting: 1 (ou true) = paridade 2.1.0; 2 = semântica 2.1.1 (ecrã sem circuitos manuais fica por ligar).
  const legacy = p.legacyRouting === true ? 1 : p.legacyRouting || 0;
  const detected = detectScreens(layout);
  const manualScreens: number[] = [];
  const screens: ScreenResult[] = detected.map((s, si) => {
    const isManual = isManualScreen(s, manual);
    if (isManual) manualScreens.push(si);
    const strictManual = !!manual && (legacy === 2 || isManual);
    const circuitPath =
      legacy === 1 && !manual
        ? legacyRouteScreen(s, layout.maxPort)
        : legacy === 2 && manual && !isManual
          ? []
          : routeScreen(s, layout.maxPort, manual);
    const sizes = circuitPath.map((x) => x.length);
    const unlinked = strictManual ? s.tt - sizes.reduce((a, n) => a + n, 0) : 0;
    const hM = s.th * tileM;
    const st = screenStructure(s.tw, hM, rules);
    return {
      wM: s.tw * tileM,
      hM,
      tw: s.tw,
      th: s.th,
      tt: s.tt,
      pxW: s.tw * c.tile.pxPerTile,
      pxH: s.th * c.tile.pxPerTile,
      areaM2: s.tt * tileM * tileM,
      weightKg: s.tt * c.tile.weightKg,
      perCircuit: Math.min(layout.maxPort, s.tt),
      circuitSizes: sizes,
      circuits: sizes.length,
      stacks: st.stacks,
      frames: st.frames,
      garras: st.garras,
      caixas: Math.ceil(s.tt / brand.perBox),
      pesosCount: st.pesosCount,
      cells: [...s.mask],
      circuitPath,
      unlinked,
    };
  });

  const r = assembleResult(p, screens, brand, ctrl, c);
  r.manualScreens = manualScreens;
  if (r.circuits.length === 0) {
    // Mesa vazia: sem controladoras (o artboard mostra "0×").
    r.controller = {
      portsMain: 0, portsBackup: 0, portsTotal: 0,
      unitsMain: 0, unitsBackup: 0, units: 0, unitsNeeded: 0,
      chainsPerUnit: [], tilesPerUnit: [], capacityWarn: false,
      ctrl,
    };
  }

  // Ordem global de cablagem: ecrã a ecrã, circuito a circuito, tile a tile.
  let k = 0;
  r.stockOrder = screens.map((s) => {
    const order = new Array<number>(s.tw * s.th).fill(0);
    for (const path of s.circuitPath ?? []) for (const t of path) order[t.row * s.tw + t.col] = ++k;
    return order;
  });
  r.layout = { ...layout, cells: [...layout.cells] };
  if (layout.manual) r.layout.manual = layout.manual.map((c) => [...c]);
  return r;
}
