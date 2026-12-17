import { expect, test } from 'vitest';
import { compute, computeScreen } from '../src/core/compute';
import { fmt } from '../src/core/format';
import { pickingItems } from '../src/core/picking';
import type { PickingItem, ProjectInput } from '../src/core/types';
import { getCatalog } from '../src/data/catalog';
import cases from './golden/v16-cases.json';

type GoldenCase = {
  name: string;
  input: {
    brandD: string; ctrlD: string; redunD: string; mountD: string; gapD: number;
    sections: { w: number; h: number }[];
  };
  output: {
    portsMain: number; portsBackup: number; portsTotal: number; chainsPwr: number;
    unitsMain: number; unitsBackup: number; tilesPerUnit: number[];
    capacityWarn: boolean; warnOver16: boolean; maxCircuitAmps: number;
    totals: { frames: number; spens: number; manilhas: number };
  };
};

const BRAND: Record<string, string> = { reto: 'reto', flex: 'flex', omegapix: 'omega', unillumin: 'uni' };
const catalog = getCatalog();
const all = cases as unknown as GoldenCase[];
const golden = (name: string) => all.find((x) => x.name === name)!;

function run(name: string) {
  const i = golden(name).input;
  const p: ProjectInput = {
    brandId: BRAND[i.brandD]!,
    controllerId: i.ctrlD,
    mount: i.mountD as ProjectInput['mount'],
    redundancy: i.redunD as ProjectInput['redundancy'],
    gapM: i.gapD,
    screens: i.sections.map((s) => ({ wM: s.w, hM: s.h })),
  };
  const r = compute(p, catalog);
  return { r, items: pickingItems(r, catalog) };
}
const byKey = (items: PickingItem[], k: string) => items.find((x) => x.key === k);

const KEYS_CHAO = [
  'scr:tiles', 'scr:caixas', 'est:frames', 'est:stacks', 'est:pesos', 'est:garras',
  'cab:rede20', 'cab:link70', 'cab:powercon10', 'cab:linkp70', 'cab:socapex', 'cab:polvos',
  'pwr:ficha', 'ctrl:unidades',
];
const KEYS_SUSP = [
  'scr:tiles', 'scr:caixas', 'est:frames', 'est:spens', 'est:manilhas',
  'cab:rede20', 'cab:link70', 'cab:powercon10', 'cab:linkp70', 'cab:socapex', 'cab:polvos',
  'pwr:ficha', 'ctrl:unidades',
];

test('calc-5x3: lista completa com nomes, regras e quantidades da v1.6.0', () => {
  const r = computeScreen(5, 3, 'reto', catalog);
  const items = pickingItems(r, catalog);
  const L = r.electrical.loads;
  expect(items).toEqual([
    { key: 'scr:tiles', group: 'scr', name: 'Tiles 500×500mm', rule: '10×6 (colunas × filas por ecrã)', qty: 60, unit: 'un', qtyText: '60 un' },
    { key: 'scr:caixas', group: 'scr', name: 'Caixas de tiles', rule: '1 caixa = 8 tiles · Traulux T-Rent Reto', qty: 8, unit: 'cx', qtyText: '8 cx' },
    { key: 'est:frames', group: 'est', name: 'Frames de chão 50cm', rule: '1 por coluna de tiles', qty: 10, unit: 'un', qtyText: '10 un' },
    { key: 'est:stacks', group: 'est', name: 'Stacks (1m)', rule: '1 por metro de altura × 1 por cada 3 colunas (mín. 1)', qty: 12, unit: 'un', qtyText: '12 un' },
    { key: 'est:pesos', group: 'est', name: 'Pesos 10kg', rule: '2 por metro de altura por stack (mín. 2)', qty: 24, unit: 'un', qtyText: '24 un (240 kg)' },
    { key: 'est:garras', group: 'est', name: 'Garras', rule: '2 por stack', qty: 24, unit: 'un', qtyText: '24 un' },
    { key: 'cab:rede20', group: 'cab', name: 'Cabos rede 20m', rule: '5 main + 0 backup (1 por porta)', qty: 5, unit: 'un', qtyText: '5 un' },
    { key: 'cab:link70', group: 'cab', name: 'Cabos rede link 70cm', rule: '1 por tile', qty: 60, unit: 'un', qtyText: '60 un' },
    { key: 'cab:powercon10', group: 'cab', name: 'PowerCon CE 10m', rule: '1 por circuito de power (igual ao sinal · ' + fmt(r.electrical.maxCircuitA, 1) + 'A máx)', qty: 5, unit: 'un', qtyText: '5 un' },
    { key: 'cab:linkp70', group: 'cab', name: 'Cabos link power 70cm', rule: '1 por tile', qty: 60, unit: 'un', qtyText: '60 un' },
    { key: 'cab:socapex', group: 'cab', name: 'Socapex M/F', rule: '1 por cada 6 PowerCon CE', qty: 1, unit: 'un', qtyText: '1 un' },
    { key: 'cab:polvos', group: 'cab', name: 'Polvos Socapex 6×CE', rule: '1 por cada 6 PowerCon CE', qty: 1, unit: 'un', qtyText: '1 un' },
    { key: 'pwr:ficha', group: 'pwr', name: 'Ficha de energia', rule: `L1 ${fmt(L[0], 1)} · L2 ${fmt(L[1], 1)} · L3 ${fmt(L[2], 1)} A/fase`, qty: 1, unit: '', qtyText: 'ficha 32 A trifásica' },
    { key: 'ctrl:unidades', group: 'ctrl', name: 'Controladoras NovaStar MCTRL 4K', rule: '16 portas cada · distribuição 60 tiles', qty: 1, unit: 'un', qtyText: '1 un' },
  ]);
  expect(byKey(items, 'cab:powercon10')!.rule).toBe('1 por circuito de power (igual ao sinal · 11,0A máx)');
});

test('est:pesos usa o peso do catálogo (pesoKg), não 10 kg fixo', () => {
  const c2 = { ...catalog, rules: { ...catalog.rules, pesoKg: 12 } };
  const pesos = byKey(pickingItems(computeScreen(5, 3, 'reto', c2), c2), 'est:pesos')!;
  expect(pesos.name).toBe('Pesos 12kg');
  expect(pesos.qtyText).toBe('24 un (288 kg)');
});

test('composite-ports (chão): 14 itens na ordem, stacks sim, spens não; avisos do golden', () => {
  const g = golden('composite-ports').output;
  const { r, items } = run('composite-ports');
  const normal = items.filter((x) => !x.warn);
  expect(normal.map((x) => x.key)).toEqual(KEYS_CHAO);
  expect(byKey(items, 'est:stacks')).toBeDefined();
  expect(byKey(items, 'est:spens')).toBeUndefined();
  expect(byKey(items, 'scr:tiles')!.rule).toBe('2×6 + 4×8 + 16×9 + 4×8 + 2×6 (colunas × filas por ecrã)');
  expect(byKey(items, 'est:pesos')!.qtyText).toBe('104 un (1 040 kg)');
  const rede = byKey(items, 'cab:rede20')!;
  expect(rede.qty).toBe(g.portsTotal);
  expect(rede.qty).toBe(r.controller.portsTotal);
  expect(rede.rule).toBe(`${g.portsMain} main + ${g.portsBackup} backup (1 por porta)`);
  expect(byKey(items, 'cab:powercon10')!.qty).toBe(g.chainsPwr);
  const ctrl = byKey(items, 'ctrl:unidades')!;
  expect(ctrl.qty).toBe(Math.max(r.controller.unitsNeeded, r.controller.units));
  expect(ctrl.rule).toBe(`${g.unitsMain} main + ${g.unitsBackup} backup · 16 portas cada · ${g.tilesPerUnit.join('/')} tiles`);
  // O golden da v1.6.0 tem capacityWarn e warnOver16 verdadeiros neste caso: avisos no fim, pela ordem da v1.6.0.
  expect(g.capacityWarn).toBe(true);
  expect(g.warnOver16).toBe(true);
  expect(items.filter((x) => x.warn).map((x) => x.key)).toEqual(['ctrl:capacidade', 'pwr:over16']);
  expect(items.map((x) => x.key)).toEqual([...KEYS_CHAO, 'ctrl:capacidade', 'pwr:over16']);
  expect(byKey(items, 'ctrl:capacidade')).toEqual({
    key: 'ctrl:capacidade', group: 'ctrl', name: 'Capacidade excedida',
    rule: `232 tiles > ${g.unitsMain} × 128 tiles (rever!)`, qty: 0, unit: '', qtyText: '', warn: true,
  });
  expect(byKey(items, 'pwr:over16')).toEqual({
    key: 'pwr:over16', group: 'pwr', name: '⚠ PowerCon acima de 16A',
    // Texto verbatim da v1.6.0: ['pwr', '⚠ PowerCon acima de 16A', X + ' A/circuito', 'circuito igual ao sinal — verificar cabos CE'].
    rule: 'circuito igual ao sinal — verificar cabos CE', qty: 0, unit: '', qtyText: `${fmt(g.maxCircuitAmps, 1)} A/circuito`, warn: true,
  });
});

test('composite-suspenso: spens/manilhas no lugar de stacks/pesos/garras', () => {
  const g = golden('composite-suspenso').output;
  const { items } = run('composite-suspenso');
  expect(items.filter((x) => !x.warn).map((x) => x.key)).toEqual(KEYS_SUSP);
  expect(byKey(items, 'est:stacks')).toBeUndefined();
  expect(byKey(items, 'est:pesos')).toBeUndefined();
  expect(byKey(items, 'est:garras')).toBeUndefined();
  const spens = byKey(items, 'est:spens')!;
  expect(spens).toMatchObject({ name: 'Spens de truss 2m', rule: '1 spen de 2m por cada 2 frames de chão', unit: 'un' });
  expect(spens.qty).toBe(Math.ceil(g.totals.frames / 2));
  expect(spens.qty).toBe(g.totals.spens);
  expect(byKey(items, 'est:manilhas')).toMatchObject({ name: 'Manilhas', rule: '1 manilha por spen', qty: g.totals.manilhas, qtyText: `${g.totals.manilhas} un` });
});

test('tall-8x4.5: aviso pwr:over16', () => {
  const { items } = run('tall-8x4.5');
  expect(byKey(items, 'pwr:over16')).toMatchObject({ warn: true, qty: 0 });
});

test('flex-440 (146 A/fase): ficha "Mais de 125 A por fase"', () => {
  const { items } = run('flex-440');
  expect(byKey(items, 'pwr:ficha')!.qtyText).toBe('Mais de 125 A por fase');
});

test('cada caso golden: rede20 = portsTotal e avisos conforme o golden', () => {
  for (const c of all) {
    const { items } = run(c.name);
    expect(byKey(items, 'cab:rede20')!.qty).toBe(c.output.portsTotal);
    expect(!!byKey(items, 'ctrl:capacidade')).toBe(c.output.capacityWarn);
    expect(!!byKey(items, 'pwr:over16')).toBe(c.output.warnOver16);
  }
});

test('composite-unit: regra 1:1 da v1.6.0', () => {
  const g = golden('composite-unit').output;
  const { items } = run('composite-unit');
  expect(byKey(items, 'ctrl:unidades')!.rule).toBe(`${g.unitsMain} main + ${g.unitsMain} backup (1:1) · ${g.tilesPerUnit.join('/')} tiles por unidade`);
});

const small = (redundancy: ProjectInput['redundancy']) =>
  compute({ brandId: 'reto', controllerId: 'mctrl4k', mount: 'chao', redundancy, gapM: 0.5, screens: [{ wM: 2, hM: 1 }] }, catalog);

test("ctrl:unidades conta a unidade de backup com redundância 'unit' (2 × 1 m → 2 controladoras)", () => {
  const r = small('unit');
  expect(r.controller.unitsNeeded).toBe(1);
  const ctrl = byKey(pickingItems(r, catalog), 'ctrl:unidades')!;
  expect(ctrl.qty).toBe(2);
  expect(ctrl.qtyText).toBe('2 un');
  expect(ctrl.rule).toBe('1 main + 1 backup (1:1) · 8 tiles por unidade');
});

test("ctrl:unidades com redundância 'ports' = unitsMain + unitsBackup", () => {
  const r = small('ports');
  const ctrl = byKey(pickingItems(r, catalog), 'ctrl:unidades')!;
  expect(ctrl.qty).toBe(r.controller.unitsMain + r.controller.unitsBackup);
  expect(ctrl.qty).toBe(2);
  expect(ctrl.qtyText).toBe('2 un');
});

test("ctrl:unidades sem redundância mantém unitsNeeded", () => {
  const r = small('none');
  expect(byKey(pickingItems(r, catalog), 'ctrl:unidades')!.qty).toBe(1);
});

test('projeto do Draw: a regra dos tiles conta os tiles reais por ecrã (forma livre)', () => {
  const rectCells = (r0: number, r1: number, c0: number, c1: number) => { const out: number[] = []; for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) out.push(r * 24 + c); return out; };
  const cells = [...rectCells(2, 5, 2, 14), ...rectCells(5, 11, 2, 6), ...rectCells(3, 11, 18, 20)];
  const r = compute({ brandId: 'reto', controllerId: 'mctrl4k', redundancy: 'none', mount: 'chao', gapM: 0.5, screens: [], layout: { cols: 24, rows: 12, cells, maxPort: 16, pack: 'h' } }, catalog);
  const tiles = byKey(pickingItems(r, catalog), 'scr:tiles')!;
  expect(tiles.rule).toBe('60 + 16 tiles (forma livre)');
  expect(tiles.qty).toBe(76);
});

const drawCells = (r0: number, r1: number, c0: number, c1: number) => { const out: number[] = []; for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) out.push(r * 24 + c); return out; };
const drawResult = (cells: number[], maxPort = 16) =>
  compute({ brandId: 'reto', controllerId: 'mctrl4k', redundancy: 'none', mount: 'chao', gapM: 0.5, screens: [], layout: { cols: 24, rows: 12, cells, maxPort, pack: 'h' } }, catalog);

test('Draw em L: 1 salto → cabos de 5 m (saltos) de rede e de power, logo a seguir aos links de 70 cm', () => {
  const r = drawResult([...drawCells(2, 5, 2, 14), ...drawCells(5, 11, 2, 6), ...drawCells(3, 11, 18, 20)]);
  expect(r.jumps).toBe(1);
  const items = pickingItems(r, catalog);
  const keys = items.map((i) => i.key);
  expect(keys.indexOf('cab:rede-salto')).toBe(keys.indexOf('cab:link70') + 1);
  expect(keys.indexOf('pwr:link-salto')).toBe(keys.indexOf('cab:linkp70') + 1);
  expect(byKey(items, 'cab:rede-salto')).toMatchObject({ name: 'Cabos rede 5m (saltos)', rule: '1 por salto entre tiles não adjacentes (Draw)', qty: 1, unit: 'un', qtyText: '1 un' });
  expect(byKey(items, 'pwr:link-salto')).toMatchObject({ name: 'Cabos link power 5m (saltos)', rule: '1 por salto entre tiles não adjacentes (Draw)', qty: 1, unit: 'un' });
});

test('sem saltos (retângulos do Draw e projetos de ecrãs) não há itens de saltos', () => {
  const draw = drawResult(drawCells(2, 8, 2, 12));
  expect(draw.jumps).toBe(0);
  const keys = pickingItems(draw, catalog).map((i) => i.key);
  expect(keys).not.toContain('cab:rede-salto');
  expect(keys).not.toContain('pwr:link-salto');
  // Retângulo feito no Draw continua "forma livre" (o mesmo critério do resumo do PDF: há layout).
  expect(byKey(pickingItems(draw, catalog), 'scr:tiles')!.rule).toBe('60 tiles (forma livre)');
  const rect = compute({ brandId: 'reto', controllerId: 'mctrl4k', redundancy: 'none', mount: 'chao', gapM: 0.5, screens: [{ wM: 5, hM: 3 }] }, catalog);
  expect(rect.jumps).toBeUndefined();
  expect(pickingItems(rect, catalog).map((i) => i.key)).not.toContain('cab:rede-salto');
});
