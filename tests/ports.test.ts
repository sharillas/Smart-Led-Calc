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
  expect(a.reset).toEqual([]);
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

test("redundância 'ports': 3 cadeias → backups em P9..P11 da mesma unidade, sem backup unit", () => {
  const a = assignPorts([16, 16, 16], [null, null, null], mctrl4k, 'ports');
  expect(pos(a)).toEqual([[0, 0], [0, 1], [0, 2], [0, 8], [0, 9], [0, 10]]);
  expect(a.ports.map((p) => p.backupOf)).toEqual([undefined, undefined, undefined, 0, 1, 2]);
  expect(a.ports.slice(3).map((p) => p.circuit)).toEqual([0, 1, 2]);
  expect(a.backupUnits).toBe(0);
  expect(a.unitsMain).toBe(1);
  expect(unitLoads(a.ports, mctrl4k, a.unitsMain)).toEqual([{ tiles: 48, ports: 3 }]);
});

test("redundância 'ports': 9 cadeias → main limitadas a 8 por unidade (8 + 1)", () => {
  const a = assignPorts(Array<number>(9).fill(16), Array<number | null>(9).fill(null), mctrl4k, 'ports');
  expect(a.unitsMain).toBe(2);
  expect(a.ports.filter((p) => p.backupOf === undefined).map((p) => [p.unit, p.port])).toEqual([
    [0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [0, 7], [1, 0],
  ]);
  expect(a.ports.filter((p) => p.backupOf !== undefined).map((p) => [p.unit, p.port])).toEqual([
    [0, 8], [0, 9], [0, 10], [0, 11], [0, 12], [0, 13], [0, 14], [0, 15], [1, 8],
  ]);
  expect(a.backupUnits).toBe(0);
});

test("redundância 'ports': porta manual 12 é reposta (reset) e vai para a primeira livre", () => {
  const a = assignPorts([16], [12], mctrl4k, 'ports');
  expect(a.reset).toEqual([0]);
  expect(pos(a)).toEqual([[0, 0], [0, 8]]);
  expect(a.ports[0]!.manual).toBe(false);
});

test("redundância 'ports' na R5 (8 portas): main máx. 4 por unidade", () => {
  const a = assignPorts(Array<number>(5).fill(16), Array<number | null>(5).fill(null), r5, 'ports');
  expect(a.unitsMain).toBe(2);
  expect(a.ports.filter((p) => p.backupOf !== undefined).map((p) => [p.unit, p.port])).toEqual([[0, 4], [0, 5], [0, 6], [0, 7], [1, 4]]);
  expect(a.backupUnits).toBe(0);
});

test("redundância 'none' e 'unit': sem portas backup", () => {
  for (const red of ['none', 'unit'] as const) {
    const a = assignPorts([16, 16], [null, null], mctrl4k, red);
    expect(a.ports.every((p) => p.backupOf === undefined)).toBe(true);
    expect(a.ports.length).toBe(2);
  }
});

test('sem circuitos', () => {
  const a = assignPorts([], [], mctrl4k, 'ports');
  expect(a).toEqual({ ports: [], order: [], unitsMain: 0, backupUnits: 0, reset: [] });
});
