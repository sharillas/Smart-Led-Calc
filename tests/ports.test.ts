import { expect, test } from 'vitest';
import { assignPorts, coordLabel, portLabel, tileLabel, unitLoads } from '../src/core/ports';
import { controllerById, getCatalog } from '../src/data/catalog';

const cat = getCatalog();
const mctrl4k = controllerById(cat, 'mctrl4k');
const r5 = controllerById(cat, 'r5');
const pos = (a: ReturnType<typeof assignPorts>) => a.ports.map((p) => [p.unit, p.port]);

test('automáticos: uma porta por circuito, pela ordem; pct = tiles / 16', () => {
  const a = assignPorts([16, 16, 4], [null, null, null], mctrl4k);
  expect(pos(a)).toEqual([[0, 0], [0, 1], [0, 2]]);
  expect(a.ports.map((p) => p.pct)).toEqual([100, 100, 25]);
  expect(a.ports.map((p) => p.circuit)).toEqual([0, 1, 2]);
  expect(a.order).toEqual([0, 1, 2]);
  expect(a.unitsMain).toBe(1);
  expect(a.backupUnits).toBe(0);
});

test('porta pedida: o manual fica onde pede, os automáticos nas livres; order reordena', () => {
  const a = assignPorts([16, 8, 16], [5, null, null], mctrl4k);
  expect(a.ports.map((p) => [p.unit, p.port, p.circuit, p.manual])).toEqual([
    [0, 0, 1, false],
    [0, 1, 2, false],
    [0, 5, 0, true],
  ]);
  expect(a.order).toEqual([1, 2, 0]);
});

test('porta pedida já ocupada por um automático: o automático muda, nunca duas na mesma porta', () => {
  const a = assignPorts([16, 16], [null, 0], mctrl4k);
  expect(a.ports.map((p) => [p.unit, p.port, p.circuit])).toEqual([[0, 0, 1], [0, 1, 0]]);
});

test('maxPort altera a percentagem', () => {
  expect(assignPorts([8], [null], mctrl4k, 'none', 8).ports[0]!.pct).toBe(100);
  expect(assignPorts([20], [null], mctrl4k, 'none', 16).ports[0]!.pct).toBe(100);
});

test('17 circuitos de 8 numa MCTRL 4K: 2 unidades, o 17.º em (1,0)', () => {
  const a = assignPorts(Array<number>(17).fill(8), Array<number | null>(17).fill(null), mctrl4k);
  expect(a.unitsMain).toBe(2);
  expect([a.ports[16]!.unit, a.ports[16]!.port]).toEqual([1, 0]);
  expect(unitLoads(a.ports, mctrl4k, a.unitsMain)).toEqual([{ tiles: 128, ports: 16 }, { tiles: 8, ports: 1 }]);
});

test('porta 20 com 16 portas = unidade 2, porta 5; duplicada lança', () => {
  const a = assignPorts([8], [20], mctrl4k);
  expect(pos(a)).toEqual([[1, 4]]);
  expect(a.unitsMain).toBe(2);
  expect(() => assignPorts([8, 8], [3, 3], mctrl4k)).toThrow(RangeError);
  expect(() => assignPorts([8, 8], [3, 3], mctrl4k)).toThrow('Layout inválido');
});

test('rótulos de porta e de tile', () => {
  expect(portLabel({ unit: 1, port: 2 }, 2)).toBe('C2·P3');
  expect(portLabel({ unit: 0, port: 2 }, 1)).toBe('P3');
  expect(tileLabel({ unit: 0, port: 0 }, 1, 1)).toBe('P1.1');
  expect(tileLabel({ unit: 1, port: 2 }, 5, 2)).toBe('C2·P3.5');
  expect(coordLabel(0)).toBe('A1');
  expect(coordLabel(24 * 11 + 23)).toBe('X12');
  expect(coordLabel(25)).toBe('B2');
});

const chains = (n: number, tiles = 16) => ({ sizes: Array<number>(n).fill(tiles), idx: Array<number | null>(n).fill(null) });
const backups = (a: ReturnType<typeof assignPorts>) => a.ports.filter((p) => p.backupOf !== undefined).map((p) => [p.unit, p.port]);
const mainsOf = (a: ReturnType<typeof assignPorts>) => a.ports.filter((p) => p.backupOf === undefined).map((p) => [p.unit, p.port]);

test("redundância 'ports': 3 cadeias -> backups nas livres (0,3..5) com backupOf 0..2, sem backup unit", () => {
  const a = assignPorts([16, 16, 16], [null, null, null], mctrl4k, 'ports');
  expect(pos(a)).toEqual([[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [0, 5]]);
  expect(a.ports.map((p) => p.backupOf)).toEqual([undefined, undefined, undefined, 0, 1, 2]);
  expect(a.ports.slice(3).map((p) => p.circuit)).toEqual([0, 1, 2]);
  expect(a.backupUnits).toBe(0);
  expect(a.unitsMain).toBe(1);
  expect(unitLoads(a.ports, mctrl4k, a.unitsMain)).toEqual([{ tiles: 48, ports: 3 }]);
});

test("redundância 'ports': 8 cadeias -> main P1..P8, backups P9..P16 (MCTRL 4K)", () => {
  const { sizes, idx } = chains(8);
  const a = assignPorts(sizes, idx, mctrl4k, 'ports');
  expect(mainsOf(a)).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map((q) => [0, q]));
  expect(backups(a)).toEqual([8, 9, 10, 11, 12, 13, 14, 15].map((q) => [0, q]));
  expect(a.ports.filter((p) => p.backupOf !== undefined).map((p) => p.backupOf)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  expect(a.backupUnits).toBe(0);
});

test("redundância 'ports': 9 e 12 cadeias -> 1 unidade main e 1 backup unit (sem entradas de backup)", () => {
  for (const n of [9, 12]) {
    const { sizes, idx } = chains(n);
    const a = assignPorts(sizes, idx, mctrl4k, 'ports');
    expect(a.unitsMain).toBe(1);
    expect(a.backupUnits).toBe(1);
    expect(mainsOf(a)).toEqual(Array.from({ length: n }, (_, q) => [0, q]));
    expect(backups(a)).toEqual([]);
  }
});

test("redundância 'ports': 17 cadeias -> Ctrl 1 com 16 main (backup unit), Ctrl 2 com 1 main + backup em (1,1)", () => {
  const { sizes, idx } = chains(17);
  const a = assignPorts(sizes, idx, mctrl4k, 'ports');
  expect(a.unitsMain).toBe(2);
  expect(a.backupUnits).toBe(1);
  expect(mainsOf(a).length).toBe(17);
  expect(backups(a)).toEqual([[1, 1]]);
  expect(a.ports[a.ports.length - 1]!.backupOf).toBe(16);
  expect(unitLoads(a.ports, mctrl4k, a.unitsMain)).toEqual([{ tiles: 256, ports: 16 }, { tiles: 16, ports: 1 }]);
});

test("redundância 'ports': porta manual 12 fica em (0,12); a backup vai para a primeira livre", () => {
  const a = assignPorts([16], [12], mctrl4k, 'ports');
  expect(mainsOf(a)).toEqual([[0, 12]]);
  expect(backups(a)).toEqual([[0, 0]]);
  expect(a.ports.find((p) => p.backupOf !== undefined)!.backupOf).toBe(1);
  expect(a.backupUnits).toBe(0);
});

test("redundância 'ports' na R5 (8 portas): 4 cadeias com backups (0,4..7); 5 cadeias -> backup unit", () => {
  const four = chains(4);
  const a4 = assignPorts(four.sizes, four.idx, r5, 'ports');
  expect(backups(a4)).toEqual([[0, 4], [0, 5], [0, 6], [0, 7]]);
  expect(a4.backupUnits).toBe(0);
  const five = chains(5);
  const a5 = assignPorts(five.sizes, five.idx, r5, 'ports');
  expect(a5.unitsMain).toBe(1);
  expect(a5.backupUnits).toBe(1);
  expect(backups(a5)).toEqual([]);
});

test("redundância 'none' e 'unit': sem portas backup", () => {
  for (const red of ['none', 'unit'] as const) {
    const a = assignPorts([16, 16], [null, null], mctrl4k, red);
    expect(a.ports.every((p) => p.backupOf === undefined)).toBe(true);
    expect(a.ports.length).toBe(2);
    expect(a.backupUnits).toBe(0);
  }
});

test('sem circuitos', () => {
  const a = assignPorts([], [], mctrl4k, 'ports');
  expect(a).toEqual({ ports: [], order: [], unitsMain: 0, backupUnits: 0 });
});
