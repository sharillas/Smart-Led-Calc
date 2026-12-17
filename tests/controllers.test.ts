import { expect, test } from 'vitest';
import { controllerUnits } from '../src/core/controllers';
import { controllerById, getCatalog } from '../src/data/catalog';

const mctrl4k = controllerById(getCatalog(), 'mctrl4k');
const circuits = Array<number>(17).fill(8);

test('17 circuitos de 8 numa MCTRL 4K: 2 unidades equilibradas', () => {
  const r = controllerUnits(circuits, 136, mctrl4k, 'none');
  expect(r.portsMain).toBe(17);
  expect(r.unitsMain).toBe(2);
  expect(r.chainsPerUnit).toEqual([9, 8]);
  expect(r.tilesPerUnit).toEqual([72, 64]);
  expect(r.capacityWarn).toBe(false);
  expect(r.portsBackup).toBe(0);
  expect(r.portsTotal).toBe(17);
  expect(r.unitsBackup).toBe(0);
  expect(r.units).toBe(2);
});

test("redundância 'ports': portas e unidades backup iguais às main", () => {
  const r = controllerUnits(circuits, 136, mctrl4k, 'ports');
  expect(r.portsBackup).toBe(17);
  expect(r.portsTotal).toBe(34);
  expect(r.unitsBackup).toBe(r.unitsMain);
  expect(r.units).toBe(r.unitsMain + r.unitsBackup);
});

// v1.6.0 (golden composite-unit): em 'unit' não há portas backup nem unitsBackup,
// mas o total de unidades duplica (units = 2 × unitsMain).
test("redundância 'unit': units = 2 × unitsMain, sem portas backup", () => {
  const r = controllerUnits(circuits, 136, mctrl4k, 'unit');
  expect(r.portsBackup).toBe(0);
  expect(r.portsTotal).toBe(17);
  expect(r.unitsBackup).toBe(0);
  expect(r.units).toBe(r.unitsMain * 2);
});

test('aviso de capacidade quando tt > unitsMain × maxTiles', () => {
  expect(controllerUnits([16, 16, 16, 16, 16, 16, 16, 16, 1], 129, mctrl4k, 'none').capacityWarn).toBe(true);
  expect(controllerUnits([16, 16, 16, 16, 16, 16, 16, 16], 128, mctrl4k, 'none').capacityWarn).toBe(false);
});
