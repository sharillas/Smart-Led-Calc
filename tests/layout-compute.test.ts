import { expect, test } from 'vitest';
import { compute } from '../src/core/compute';
import { computeLayout } from '../src/core/layout-compute';
import { assignPhases } from '../src/core/electrical';
import { circuitPaths } from '../src/core/plan-geometry';
import { pickingItems } from '../src/core/picking';
import { tileCircuitMap } from '../src/core/routing';
import type { Layout, ProjectInput } from '../src/core/types';
import { defaultController, getCatalog } from '../src/data/catalog';

const cat = getCatalog();
const L = (cells: number[], maxPort = 16): Layout => ({ cols: 24, rows: 12, cells, maxPort, pack: 'h' });
const rect = (r0: number, r1: number, c0: number, c1: number) => { const out: number[] = []; for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) out.push(r * 24 + c); return out; };
// Forma do artboard: L (3×12 em cima + perna 6×4) + pilar 8×2 separado
const LSHAPE = [...rect(2, 5, 2, 14), ...rect(5, 11, 2, 6)], PILLAR = rect(3, 11, 18, 20);

const input: ProjectInput = { brandId: 'reto', controllerId: defaultController(cat).id, mount: 'chao', redundancy: 'none', gapM: 0.5, screens: [] };
const inputL = { ...input, layout: L([...LSHAPE, ...PILLAR]) };
const r = computeLayout(inputL, cat);

test('tiles reais, não caixa envolvente', () => { expect(r.tt).toBe(76); expect(r.screens[0]).toMatchObject({ tw: 12, th: 9, tt: 60, pxW: 2304, pxH: 1728 }); expect(r.screens[0]!.caixas).toBe(8); });
// L: o salto da coluna 3 (fim na linha 8) para a coluna 4 (início na linha 2) fecha o circuito → 36 = 16+16+4, 24 = 16+8.
test('circuitos em serpentina por 16, corte no salto e numeração global', () => { expect(r.screens[0]!.circuitSizes).toEqual([16, 16, 4, 16, 8]); expect(r.screens[1]!.circuitSizes).toEqual([16]); expect(r.circuits).toEqual([16, 16, 4, 16, 8, 16]); expect(r.electrical.phases).toEqual([0, 0, 1, 1, 2, 2]); });
test('elétrica e ficha pelas regras do core', () => { expect(r.electrical.totalA).toBeCloseTo((76 * 210) / 230, 1); expect(r.plug.label).toMatch(/trifásica/); });
test('compute() delega quando há layout', () => { expect(compute({ ...input, layout: L(LSHAPE) }, cat).tt).toBe(60); });
test('tileCircuitMap usa circuitPath e deixa as células vazias indefinidas', () => { const m = tileCircuitMap(r.screens[0]!); expect(m[8 * 12 + 0]).toMatchObject({ circuit: 0, index: 0, isStart: true }); expect(m[5 * 12 + 11]).toBeUndefined(); });
test('stockOrder: acima do stock a partir do tile stock+1', () => { const small = { ...cat, brands: cat.brands.map((b) => (b.id === 'reto' ? { ...b, stock: 70 } : b)) }; const r2 = computeLayout(inputL, small); const flat = r2.stockOrder!.flat().filter((n) => n > 0); expect(Math.max(...flat)).toBe(76); expect(flat.filter((n) => n > 70).length).toBe(6); expect(r2.stock.missing).toBe(6); });
test('maxPort 8 muda circuitos e controladoras', () => { const r3 = computeLayout({ ...inputL, layout: { ...inputL.layout, maxPort: 8 } }, cat); expect(r3.screens[0]!.circuitSizes).toEqual([8, 8, 8, 8, 4, 8, 8, 8]); expect(r3.circuits.length).toBe(10); });
test('layout vazio → 0 tiles, sem lançar', () => { expect(computeLayout({ ...inputL, layout: L([]) }, cat).tt).toBe(0); });

// Extra: forma do resultado mascarado
test('stockOrder segue a ordem de cablagem e põe 0 nas células vazias', () => {
  const so = r.stockOrder!;
  expect(so.map((s) => s.length)).toEqual([12 * 9, 2 * 8]);
  expect(so[0]![8 * 12 + 0]).toBe(1); // início do 1.º circuito (base da coluna 0)
  expect(so[0]![0]).toBe(9); // topo da coluna 0
  expect(so[0]![5 * 12 + 11]).toBe(0);
  expect(so[1]![7 * 2 + 0]).toBe(61); // pilar (2 × 8): base da coluna 0
  expect([...so.flat().filter((n) => n > 0)].sort((a, b) => a - b)).toEqual(Array.from({ length: 76 }, (_, i) => i + 1));
});
test('ecrã mascarado: cells, circuitPath, área e peso pelos tiles reais; estrutura da caixa', () => {
  const s = r.screens[0]!;
  expect(s.cells!.filter(Boolean).length).toBe(60);
  expect(s.circuitPath!.map((c) => c.length)).toEqual([16, 16, 4, 16, 8]);
  expect(s).toMatchObject({ wM: 6, hM: 4.5, areaM2: 15, weightKg: 60 * cat.tile.weightKg, perCircuit: 16, circuits: 5, frames: 12 });
  const box = compute({ ...input, screens: [{ wM: 6, hM: 4.5 }] }, cat).screens[0]!;
  expect({ stacks: s.stacks, garras: s.garras, pesosCount: s.pesosCount }).toEqual({ stacks: box.stacks, garras: box.garras, pesosCount: box.pesosCount });
  expect(r.layout).toEqual(inputL.layout);
  expect(r.totals.caixas).toBe(8 + 2);
});
test('circuitPaths devolve circuitPath quando existe', () => { expect(circuitPaths(r.screens[0]!)).toBe(r.screens[0]!.circuitPath); });
test('layout vazio: controladoras e elétrica a zero', () => {
  const e = computeLayout({ ...inputL, layout: L([]) }, cat);
  expect(e.screens).toEqual([]);
  expect(e.circuits).toEqual([]);
  expect(e.controller).toMatchObject({ unitsMain: 0, units: 0, unitsNeeded: 0, portsMain: 0 });
  expect(e.electrical.totalA).toBe(0);
  expect(e.stockOrder).toEqual([]);
});
test('projeto retangular sem layout não ganha cells/circuitPath/stockOrder', () => {
  const p = compute({ ...input, screens: [{ wM: 5, hM: 3 }] }, cat);
  expect(p.screens[0]!.cells).toBeUndefined();
  expect(p.screens[0]!.circuitPath).toBeUndefined();
  expect(p.stockOrder).toBeUndefined();
  expect(p.layout).toBeUndefined();
});

test('perCircuit de um ecra mascarado = min(maxPort, tt)', () => {
  const small = computeLayout({ ...input, layout: L(rect(0, 1, 0, 3)) }, cat);
  expect(small.screens[0]!.perCircuit).toBe(3);
  expect(small.screens[0]!.circuitSizes).toEqual([3]);
  expect(r.screens[0]!.perCircuit).toBe(16);
  expect(computeLayout({ ...inputL, layout: { ...inputL.layout, maxPort: 8 } }, cat).screens[1]!.perCircuit).toBe(8);
});
test('computeLayout devolve o layout como copia', () => {
  expect(r.layout).toEqual(inputL.layout);
  expect(r.layout).not.toBe(inputL.layout);
  expect(r.layout!.cells).not.toBe(inputL.layout.cells);
});

// ---- Ligações manuais
const sq = (manual?: number[][], maxPort = 16): ProjectInput & { layout: Layout } => ({
  ...input,
  layout: { ...L([0, 1, 24, 25], maxPort), ...(manual ? { manual } : {}) },
});

test('manual completo: um circuito na ordem dada, sem tiles por ligar', () => {
  const m = computeLayout(sq([[25, 24, 0, 1]]), cat);
  expect(m.tt).toBe(4);
  expect(m.circuits).toEqual([4]);
  expect(m.unlinked).toBe(0);
  expect(m.screens[0]!.unlinked).toBe(0);
  expect(m.stockOrder![0]).toEqual([3, 4, 2, 1]);
  expect(m.layout!.manual).toEqual([[25, 24, 0, 1]]);
});

test('manual parcial: tiles por ligar contam em tt mas não em circuitos; stockOrder 0 neles', () => {
  const m = computeLayout(sq([[0, 1]]), cat);
  expect(m.tt).toBe(4);
  expect(m.circuits.length).toBe(1);
  expect(m.circuits).toEqual([2]);
  expect(m.unlinked).toBe(2);
  expect(m.screens[0]).toMatchObject({ tt: 4, circuits: 1, circuitSizes: [2], caixas: 1, unlinked: 2 });
  expect(m.stockOrder![0]).toEqual([1, 2, 0, 0]);
  expect(m.weightKg).toBeCloseTo(4 * cat.tile.weightKg);
});

test('sem manual: unlinked é 0 e r.layout não ganha a chave; r.layout.manual é um array novo', () => {
  const a = computeLayout(sq(), cat);
  expect(a.unlinked).toBe(0);
  expect('manual' in a.layout!).toBe(false);
  const src = [[0, 1]];
  const b = computeLayout(sq(src), cat);
  expect(b.layout!.manual).toEqual(src);
  expect(b.layout!.manual).not.toBe(src);
  expect(b.layout!.manual![0]).not.toBe(src[0]);
});

test('manual inconsistente é saneado pelo computeLayout (corta em maxPort e saltos)', () => {
  const m = computeLayout(sq([[0, 1, 25, 24]], 3), cat);
  expect(m.circuits).toEqual([3, 1]);
  expect(m.unlinked).toBe(0);
});

test('dois ecrãs com manual: a numeração segue a ordem dos ecrãs', () => {
  const l: Layout = { ...L([0, 1, 10, 11]), manual: [[11, 10], [0, 1]] };
  const m = computeLayout({ ...input, layout: l }, cat);
  expect(m.screens.map((s) => s.circuitSizes)).toEqual([[2], [2]]);
  expect(m.stockOrder).toEqual([[1, 2], [4, 3]]);
});

test('compute() sem layout devolve unlinked 0', () => {
  expect(compute({ ...input, screens: [{ wM: 2, hM: 1 }] }, cat).unlinked).toBe(0);
});

test('híbrido por ecrã: só o ecrã com circuito manual conta por ligar; os outros têm serpentina', () => {
  const l: Layout = { ...L([0, 1, 24, 25, 4, 5, 28, 29]), manual: [[4, 5]] };
  const h = computeLayout({ ...input, layout: l }, cat);
  expect(h.circuits.length).toBe(2);
  expect(h.circuits).toEqual([4, 2]);
  expect(h.unlinked).toBe(2);
  expect(h.manualScreens).toEqual([1]);
  expect(h.screens[0]).toMatchObject({ circuits: 1, unlinked: 0 });
  expect(h.screens[1]).toMatchObject({ circuits: 1, unlinked: 2 });
  expect(h.stockOrder![0]!.every((n) => n > 0)).toBe(true);
  expect(h.stockOrder![1]!.filter((n) => n === 0).length).toBe(2);
});

test('legacyRouting: 2 = semântica 2.1.1 (ecrã sem manual por ligar); true é alias de 1; manualScreens vazio sem manual', () => {
  const l: Layout = { ...L([0, 1, 24, 25, 4, 5, 28, 29]), manual: [[4, 5]] };
  const old = computeLayout({ ...input, layout: l, legacyRouting: 2 }, cat);
  expect(old.circuits).toEqual([2]);
  expect(old.unlinked).toBe(6);
  expect(old.screens[0]).toMatchObject({ circuits: 0, unlinked: 4 });
  const plain = { ...input, layout: L(LSHAPE) };
  expect(computeLayout({ ...plain, legacyRouting: true }, cat).circuits).toEqual(computeLayout({ ...plain, legacyRouting: 1 }, cat).circuits);
  expect(computeLayout(plain, cat).manualScreens).toEqual([]);
  expect(compute({ ...input, screens: [{ wM: 2, hM: 1 }] }, cat).manualScreens).toEqual([]);
});

// ---- 2.2: portas por circuito, controladora e redundância no layout
test('manualPorts: o manual fica na porta pedida, o automático na livre; circuitos reordenados e fases seguem', () => {
  const l: Layout = { ...L([0, 1, 24, 25, 4, 5]), manual: [[0, 1, 25, 24]], manualPorts: [3] };
  const m = computeLayout({ ...input, layout: l }, cat);
  expect(m.ports.map((p) => [p.unit, p.port, p.circuit, p.tiles, p.manual])).toEqual([[0, 0, 0, 2, false], [0, 3, 1, 4, true]]);
  expect(m.circuits).toEqual([2, 4]);
  expect(m.electrical.phases).toEqual(assignPhases([2, 4], m.stock.brand.powerW, cat.rules.voltage).phases);
  expect(m.stockOrder).toEqual([[3, 4, 6, 5], [1, 2]]);
  expect(m.unitLoad).toEqual([{ tiles: 6, ports: 2 }]);
  expect(m.layout!.manualPorts).toEqual([3]);
});

test('sem manualPorts: ordem dos circuitos e stockOrder como antes; ports por ordem', () => {
  expect(r.ports.map((p) => [p.unit, p.port, p.circuit])).toEqual([[0, 0, 0], [0, 1, 1], [0, 2, 2], [0, 3, 3], [0, 4, 4], [0, 5, 5]]);
  expect(r.ports.map((p) => p.tiles)).toEqual(r.circuits);
  expect(r.unitLoad).toEqual([{ tiles: 76, ports: 6 }]);
  expect(r.backupUnits).toBe(0);
});

test('controllerId do layout escolhe a controladora; ausente segue o projeto', () => {
  const sel = computeLayout({ ...input, layout: { ...L(rect(0, 3, 0, 16)), controllerId: 'r5' } }, cat);
  expect(sel.controller.ctrl.id).toBe('r5');
  expect(sel.controllerId).toBe('r5');
  expect(r.controllerId).toBe(input.controllerId);
});

test('redundancy do layout tem precedência sobre a do projeto', () => {
  const l = { ...L(rect(0, 3, 0, 16)), redundancy: 'ports' as const };
  const m = computeLayout({ ...input, layout: l }, cat);
  expect(m.ports.length).toBe(6);
});

test("redundância 'ports': backups na mesma unidade, sem unidade backup", () => {
  const l = L(rect(0, 3, 0, 16));
  const m = computeLayout({ ...input, redundancy: 'ports', layout: l }, cat);
  expect(m.circuits).toEqual([16, 16, 16]);
  expect(m.ports.map((p) => [p.unit, p.port, p.backupOf])).toEqual([[0, 0, undefined], [0, 1, undefined], [0, 2, undefined], [0, 8, 0], [0, 9, 1], [0, 10, 2]]);
  expect(m.backupUnits).toBe(0);
  expect(m.controller).toMatchObject({ portsMain: 3, portsBackup: 3, portsTotal: 6, unitsMain: 1, unitsBackup: 0, units: 1 });
  expect(m.unitLoad).toEqual([{ tiles: 48, ports: 3 }]);
});

test("legacyRouting: 3 reproduz a regra 2.1.2 (backup sempre em unidade própria)", () => {
  const l = L(rect(0, 3, 0, 16));
  const m = computeLayout({ ...input, redundancy: 'ports', layout: l, legacyRouting: 3 }, cat);
  expect(m.controller).toMatchObject({ portsBackup: 3, unitsMain: 1, unitsBackup: 1, units: 2 });
  expect(m.backupUnits).toBe(1);
});

test('17 circuitos de 8: mínimo de unidades, equilibradas [9,8] (como na v1.6.0 e em legacyRouting 3)', () => {
  const l = L(rect(0, 8, 0, 17), 8);
  const m = computeLayout({ ...input, layout: l }, cat);
  expect(m.circuits.length).toBe(17);
  expect(m.controller).toMatchObject({ unitsMain: 2, chainsPerUnit: [9, 8], tilesPerUnit: [72, 64] });
  expect(m.unitLoad).toEqual([{ tiles: 72, ports: 9 }, { tiles: 64, ports: 8 }]);
  expect([m.ports[16]!.unit, m.ports[16]!.port]).toEqual([1, 7]);
  const old = computeLayout({ ...input, layout: l, legacyRouting: 3 }, cat);
  expect(old.controller).toMatchObject({ unitsMain: 2, chainsPerUnit: [9, 8], tilesPerUnit: [72, 64] });
});

test('porta manual 12 com redundância "ports" (metade superior = backups) conta como automática: P1, backup P9', () => {
  const l: Layout = { ...L([0, 1, 24, 25]), manual: [[0, 1, 25, 24]], manualPorts: [12], redundancy: 'ports' };
  const m = computeLayout({ ...input, layout: l }, cat);
  expect(m.ports.map((p) => [p.unit, p.port, p.manual, p.backupOf])).toEqual([[0, 0, true, undefined], [0, 8, true, 0]]);
  expect(m.backupUnits).toBe(0);
  const k: Layout = { ...l, manualPorts: [5] };
  expect(computeLayout({ ...input, layout: k }, cat).ports.map((p) => [p.unit, p.port, p.backupOf])).toEqual([[0, 5, undefined], [0, 8, 0]]);
});

test('9 e 12 cadeias com redundância "ports" numa MCTRL 4K: 1 unidade main + 1 backup unit; ctrl:unidades = 2', () => {
  for (const [cols, rows] of [[9, 4], [12, 8]] as const) {
    const m = computeLayout({ ...input, redundancy: 'ports', layout: L(rect(0, rows, 0, cols), rows) }, cat);
    expect(m.circuits.length).toBe(cols); // uma coluna por cadeia
    expect(m.controller).toMatchObject({ unitsMain: 1, unitsBackup: 1, units: 2, portsMain: cols, portsBackup: cols });
    expect(m.backupUnits).toBe(1);
    expect(m.ports.filter((p) => p.backupOf !== undefined)).toEqual([]);
    expect(pickingItems(m, cat).find((i) => i.key === 'ctrl:unidades')!.qty).toBe(2);
  }
});

test('manualPorts com null: o circuito ocupa a porta livre mais baixa como um automático', () => {
  const l: Layout = { ...L([0, 1, 24, 25, 4, 5]), manual: [[0, 1, 25, 24]], manualPorts: [null] };
  const m = computeLayout({ ...input, layout: l }, cat);
  expect(m.ports.map((p) => [p.port, p.circuit, p.manual])).toEqual([[0, 0, true], [1, 1, false]]); // manual pela origem do circuito, mesmo sem porta pedida
  expect(m.layout!.manualPorts).toEqual([null]);
});

test('Calculator (compute sem layout): uma porta por circuito, pela ordem', () => {
  const p = compute({ ...input, screens: [{ wM: 5, hM: 3 }] }, cat);
  expect(p.ports.length).toBe(p.circuits.length);
  expect(p.ports.map((x) => [x.unit, x.port, x.circuit])).toEqual(p.circuits.map((_, i) => [0, i, i]));
  expect(p.controllerId).toBe(input.controllerId);
  expect(p.unitLoad).toEqual([{ tiles: p.tt, ports: p.circuits.length }]);
});

test("Calculator com redundância 'ports': r.controller.unitsBackup === r.backupUnits (regra do dono)", () => {
  const few = compute({ ...input, redundancy: 'ports', screens: [{ wM: 5, hM: 3 }] }, cat);
  expect(few.backupUnits).toBe(0);
  expect(few.controller.unitsBackup).toBe(0);
  expect(few.controller.units).toBe(few.controller.unitsMain);
  expect(few.ports.some((p) => p.backupOf !== undefined)).toBe(true);
  // 14 cadeias em 16 portas (golden composite-ports): 2 livres < 14 -> unidade backup
  const many = compute({ ...input, redundancy: 'ports', screens: [{ wM: 12, hM: 4 }] }, cat);
  expect(many.circuits.length).toBeGreaterThan(8);
  expect(many.backupUnits).toBe(many.circuits.length > 8 ? 1 : 0);
  expect(many.controller.unitsBackup).toBe(many.backupUnits);
  for (const r of [few, many]) expect(r.controller.unitsBackup).toBe(r.backupUnits);
});

test('layout vazio: sem portas nem cargas', () => {
  const e = computeLayout({ ...inputL, layout: L([]) }, cat);
  expect(e.ports).toEqual([]);
  expect(e.unitLoad).toEqual([]);
  expect(e.backupUnits).toBe(0);
});

// ---- circuitIndex / PortInfo.screen+path: ligação ecrã <-> índice global depois de reordenar pelas portas
const REORDERED: Layout = { ...L([0, 1, 24, 25, 4, 5]), manual: [[0, 1, 25, 24]], manualPorts: [3] };

test('circuitIndex: o índice global de cada circuito do ecrã segue a ordem das portas', () => {
  const m = computeLayout({ ...input, layout: REORDERED }, cat);
  expect(m.circuits).toEqual([2, 4]);
  expect(m.screens[0]!.circuitIndex).toEqual([1]); // o quadrado (manual, P4) é o 2.º circuito global
  expect(m.screens[1]!.circuitIndex).toEqual([0]); // o par (automático, P1) é o 1.º
  expect(m.ports.map((p) => [p.circuit, p.screen, p.path?.length])).toEqual([[0, 1, 2], [1, 0, 4]]);
});

test('PortInfo.screen/path: a backup repete o ecrã e o percurso da main', () => {
  const m = computeLayout({ ...input, layout: { ...REORDERED, redundancy: 'ports' } }, cat);
  const bk = m.ports.filter((p) => p.backupOf !== undefined);
  expect(bk.length).toBe(2);
  for (const b of bk) {
    const main = m.ports[b.backupOf!]!;
    expect([b.screen, b.path]).toEqual([main.screen, main.path]);
  }
});

test('circuitIndex: na Calculator é a sequência natural', () => {
  const p = compute({ ...input, screens: [{ wM: 2, hM: 1 }, { wM: 1, hM: 1 }] }, cat);
  expect(p.screens.map((s) => s.circuitIndex)).toEqual([[0], [1]]);
  expect(p.ports.map((x) => x.screen)).toEqual([0, 1]);
});

test('cellInfo (Draw): circuito, fase e numeração por tile seguem o índice global reordenado', async () => {
  const { cellInfo } = await import('../src/ui/draw/table');
  // 3 ecrãs: quadrado manual (4 tiles, porta 4), par (2) e trio (3) automáticos nas portas 1 e 2 -> ordem global [par, trio, quadrado]
  const l: Layout = { ...L([0, 1, 24, 25, 4, 5, 8, 9, 10]), manual: [[0, 1, 25, 24]], manualPorts: [3] };
  const m = computeLayout({ ...input, layout: l }, cat);
  expect(m.circuits).toEqual([2, 3, 4]);
  const ph = m.electrical.phases;
  expect(new Set(ph).size).toBeGreaterThan(1);
  const info = cellInfo({ layout: m.layout! } as never, m);
  expect(info[0]).toMatchObject({ circuit: 2, phase: ph[2], start: true }); // quadrado manual = 3.º circuito global
  expect(info[25]).toMatchObject({ circuit: 2, phase: ph[2] });
  expect(info[4]).toMatchObject({ circuit: 0, phase: ph[0], start: true });
  expect(info[8]).toMatchObject({ circuit: 1, phase: ph[1], start: true });
});
