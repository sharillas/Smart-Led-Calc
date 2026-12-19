import { brandById, controllerById } from '../data/catalog';
import { assembleResult, screenStructure } from './assemble';
import { detectScreens, isManualScreen, legacyRouteScreen, pruneManualPorts, routeScreen } from './layout';
import { assignPorts } from './ports';
import type { Catalog, Layout, ProjectInput, ProjectResult, ScreenResult } from './types';

/**
 * Cálculo a partir da mesa do Draw: um ecrã por componente ligado, mascarado dentro da caixa envolvente.
 * `tt`, `caixas`, área e peso contam os tiles reais; a estrutura de chão é a da caixa envolvente (conservador);
 * circuitos em serpentina por `layout.maxPort`. O resto (elétrica, ficha, controladora, stock, totais) é
 * exatamente o de `compute()` sobre a lista global de circuitos. `p.screens` é ignorado.
 */
export function computeLayout(p: ProjectInput & { layout: Layout }, c: Catalog): ProjectResult {
  // Circuitos manuais saneados (células apagadas, saltos, maxPort) com as suas portas; sem eles, serpentina.
  const pruned = pruneManualPorts(p.layout);
  const manual = pruned.manual;
  const layout: Layout = { ...p.layout, cells: [...p.layout.cells] };
  if (manual) layout.manual = manual;
  else delete layout.manual;
  if (pruned.manualPorts) layout.manualPorts = pruned.manualPorts;
  else delete layout.manualPorts;
  const rules = c.rules;
  const brand = brandById(c, p.brandId);
  // A controladora e a redundância do layout têm precedência (um id desconhecido do catálogo cai na do projeto).
  const ctrl = controllerById(c, c.controllers.some((k) => k.id === layout.controllerId) ? (layout.controllerId as string) : p.controllerId);
  const redundancy = layout.redundancy ?? p.redundancy;
  const tileM = c.tile.sizeMm / 1000;

  // legacyRouting: 1 (ou true) = paridade 2.1.0; 2 = semântica 2.1.1 (ecrã sem circuitos manuais fica por ligar);
  // 3 = 2.1.2 (portas e backups pela regra antiga: distribuição equilibrada, backup sempre em unidade própria).
  const legacy = p.legacyRouting === true ? 1 : p.legacyRouting || 0;
  const detected = detectScreens(layout);
  const manualScreens: number[] = [];
  const manualIdx: (number | null)[] = [];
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
    if (manual && isManual) {
      // Mesmos circuitos e mesma ordem que `routeScreen`: os manuais que começam num tile do ecrã.
      const mine = new Set(s.cells);
      manual.forEach((m, k) => {
        if (m.length > 0 && mine.has(m[0] as number)) manualIdx.push(layout.manualPorts?.[k] ?? null);
      });
    } else {
      for (let k = 0; k < circuitPath.length; k++) manualIdx.push(null);
    }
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

  // Atribuição de portas sobre os circuitos pela ordem de entrada (ecrã a ecrã); regra antiga: sem redundância nas portas.
  const entry = screens.flatMap((s) => s.circuitSizes);
  const assign = assignPorts(entry, manualIdx, ctrl, legacy ? 'none' : redundancy, layout.maxPort);
  const r = assembleResult({ ...p, redundancy }, screens, brand, ctrl, c, { assign, newRule: !legacy });
  r.manualScreens = manualScreens;
  if (assign.reset.length) {
    const pos = new Map<number, number>();
    assign.order.forEach((old, k) => pos.set(old, k));
    r.portsReset = assign.reset.map((old) => pos.get(old) as number);
  }
  if (r.circuits.length === 0) {
    // Mesa vazia: sem controladoras (o artboard mostra "0×").
    r.controller = {
      portsMain: 0, portsBackup: 0, portsTotal: 0,
      unitsMain: 0, unitsBackup: 0, units: 0, unitsNeeded: 0,
      chainsPerUnit: [], tilesPerUnit: [], capacityWarn: false,
      ctrl,
    };
  }

  // Ordem global de cablagem: circuito a circuito pela ordem das portas, tile a tile.
  const flat = screens.flatMap((s, si) => (s.circuitPath ?? []).map((path) => ({ si, path })));
  const stockOrder = screens.map((s) => new Array<number>(s.tw * s.th).fill(0));
  let k = 0;
  for (const old of assign.order) {
    const f = flat[old];
    if (!f) continue;
    const s = screens[f.si] as ScreenResult;
    const grid = stockOrder[f.si] as number[];
    for (const t of f.path) grid[t.row * s.tw + t.col] = ++k;
  }
  r.stockOrder = stockOrder;
  r.layout = { ...layout, cells: [...layout.cells] };
  if (layout.manual) r.layout.manual = layout.manual.map((c) => [...c]);
  if (layout.manualPorts) r.layout.manualPorts = [...layout.manualPorts];
  return r;
}
