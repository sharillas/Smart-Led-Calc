import { expect, test } from 'vitest';
import { assignPorts, coordLabel, portLabel, tileLabel, unitLoads } from '../src/core/ports';
import { MAX_PORT_INDEX } from '../src/core/types';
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

test('17 circuitos de 8 numa MCTRL 4K: 2 unidades equilibradas [9,8] como na v1.6.0', () => {
  const a = assignPorts(Array<number>(17).fill(8), Array<number | null>(17).fill(null), mctrl4k);
  expect(a.unitsMain).toBe(2);
  expect([a.ports[8]!.unit, a.ports[8]!.port]).toEqual([0, 8]);
  expect([a.ports[9]!.unit, a.ports[9]!.port]).toEqual([1, 0]);
  expect([a.ports[16]!.unit, a.ports[16]!.port]).toEqual([1, 7]);
  expect(unitLoads(a.ports, mctrl4k, a.unitsMain)).toEqual([{ tiles: 72, ports: 9 }, { tiles: 64, ports: 8 }]);
});

test('12 cadeias: uma unidade (12 <= 16); 22 cadeias: [11,11]; porta pedida numa unidade posterior abre-a', () => {
  const twelve = assignPorts(Array<number>(12).fill(8), Array<number | null>(12).fill(null), mctrl4k);
  expect(twelve.unitsMain).toBe(1);
  const t = assignPorts(Array<number>(22).fill(8), Array<number | null>(22).fill(null), mctrl4k);
  expect(unitLoads(t.ports, mctrl4k, t.unitsMain).map((u) => u.ports)).toEqual([11, 11]);
  const m = assignPorts([8, 8, 8], [null, null, 16], mctrl4k); // manual em (1,0): 3 mains -> 2 unidades [2,1]
  expect(m.unitsMain).toBe(2);
  expect(pos(m)).toEqual([[0, 0], [0, 1], [1, 0]]);
  expect(m.ports[2]!.manual).toBe(true);
});

test('porta 20 com 16 portas = unidade 2, porta 5; duplicada lança', () => {
  const a = assignPorts([8, 8], [20, null], mctrl4k);
  expect(pos(a)).toEqual([[0, 0], [1, 4]]);
  expect(a.unitsMain).toBe(2);
  expect(() => assignPorts([8, 8], [3, 3], mctrl4k)).toThrow(RangeError);
  // um circuito so pedido na Ctrl 2 fica na Ctrl 2 (a Ctrl 1 pode ficar vazia)
  const lone = assignPorts([8], [20], mctrl4k);
  expect(pos(lone)).toEqual([[1, 4]]);
  expect(lone.unitsMain).toBe(2);
  expect(unitLoads(lone.ports, mctrl4k, lone.unitsMain)).toEqual([{ tiles: 0, ports: 0 }, { tiles: 8, ports: 1 }]);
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

test("redundância 'ports': 3 cadeias -> backups fixos na metade superior (0,8..10) com backupOf 0..2, sem backup unit", () => {
  const a = assignPorts([16, 16, 16], [null, null, null], mctrl4k, 'ports');
  expect(pos(a)).toEqual([[0, 0], [0, 1], [0, 2], [0, 8], [0, 9], [0, 10]]);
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

test("redundância 'ports': 17 cadeias -> [9,8]: Ctrl 1 (7 livres < 9) com backup unit, Ctrl 2 com backups (1,8..15)", () => {
  const { sizes, idx } = chains(17);
  const a = assignPorts(sizes, idx, mctrl4k, 'ports');
  expect(a.unitsMain).toBe(2);
  expect(a.backupUnits).toBe(1);
  expect(mainsOf(a).length).toBe(17);
  expect(backups(a)).toEqual([8, 9, 10, 11, 12, 13, 14, 15].map((q) => [1, q]));
  expect(unitLoads(a.ports, mctrl4k, a.unitsMain)).toEqual([{ tiles: 144, ports: 9 }, { tiles: 128, ports: 8 }]);
});

test("redundância 'ports': porta manual < metade fica onde foi pedida; a backup da main fica em half + k", () => {
  const a = assignPorts([16], [5], mctrl4k, 'ports');
  expect(mainsOf(a)).toEqual([[0, 5]]);
  expect(backups(a)).toEqual([[0, 8]]);
  expect(a.ports.find((p) => p.backupOf !== undefined)!.backupOf).toBe(0);
  expect(a.ports[0]!.manual).toBe(true);
  expect(a.backupUnits).toBe(0);
});

test("redundância 'ports': pedido >= metade (P9+) com mains <= metade é tratado como automático (vai para P1)", () => {
  const a = assignPorts([16], [12], mctrl4k, 'ports');
  expect(mainsOf(a)).toEqual([[0, 0]]);
  expect(backups(a)).toEqual([[0, 8]]);
  expect(a.ports[0]!.manual).toBe(false);
  // dois pedidos iguais continuam inválidos, mesmo na metade superior
  expect(() => assignPorts([16, 16], [12, 12], mctrl4k, 'ports')).toThrow('Layout inválido');
  // sem redundância por portas o pedido mantém-se
  expect(mainsOf(assignPorts([16], [12], mctrl4k, 'none'))).toEqual([[0, 12]]);
});

test("redundância 'ports' na R5: 2 mains P1,P2 -> backups P5,P6 (P3/P4 livres); com a 3.ª cadeia em P3, backup P7", () => {
  const a2 = assignPorts([16, 16], [null, null], r5, 'ports');
  expect(mainsOf(a2)).toEqual([[0, 0], [0, 1]]);
  expect(backups(a2)).toEqual([[0, 4], [0, 5]]);
  const a3 = assignPorts([16, 16, 16], [null, null, 2], r5, 'ports');
  expect(mainsOf(a3)).toEqual([[0, 0], [0, 1], [0, 2]]);
  expect(backups(a3)).toEqual([[0, 4], [0, 5], [0, 6]]);
  expect(a3.ports.filter((p) => p.backupOf !== undefined).map((p) => p.backupOf)).toEqual([0, 1, 2]);
});

test("redundância 'ports': main não contígua (P1 e P4 na R5) -> backups P5←P1, P6←P4 (backupOf pela ordem das mains)", () => {
  const a = assignPorts([16, 16], [0, 3], r5, 'ports');
  expect(mainsOf(a)).toEqual([[0, 0], [0, 3]]);
  expect(backups(a)).toEqual([[0, 4], [0, 5]]);
  expect(a.ports.map((p) => p.backupOf)).toEqual([undefined, undefined, 0, 1]);
});

test("redundância 'ports' multi-unidade: main manual na metade superior impede backup em-unidade (backup unit)", () => {
  const { sizes, idx } = chains(17);
  idx[16] = 20; // Ctrl 2 P5
  idx[15] = 31; // Ctrl 2 P16 (metade superior: a unidade com 8 mains já não tem lugar para as backups)
  const a = assignPorts(sizes, idx, mctrl4k, 'ports');
  expect(a.unitsMain).toBe(2);
  expect(a.backupUnits).toBe(2);
  expect(backups(a)).toEqual([]);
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

test('porta pedida fora do limite global (MAX_PORT_INDEX) lança em vez de alocar milhões de unidades', () => {
  expect(() => assignPorts([8], [1e9], mctrl4k)).toThrow('Layout inválido');
  expect(() => assignPorts([8, 8], [2 ** 40, null], mctrl4k)).toThrow(RangeError);
  expect(() => assignPorts([8, 8], [1e9, 1e9], mctrl4k)).toThrow('Layout inválido');
  // o limite é inclusivo do último índice válido
  expect(() => assignPorts([8], [MAX_PORT_INDEX], mctrl4k)).toThrow(RangeError);
});
