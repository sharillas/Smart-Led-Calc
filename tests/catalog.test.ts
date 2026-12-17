import { describe, expect, test } from 'vitest';
import Ajv from 'ajv';
import schema from '../src/data/catalog.schema.json';
import { getCatalog, brandById, controllerById, defaultController } from '../src/data/catalog';

describe('catálogo', () => {
  test('catálogo cumpre o schema', () => {
    const ajv = new Ajv({ allErrors: true });
    const ok = ajv.validate(schema as object, getCatalog());
    expect(ajv.errors ?? []).toEqual([]);
    expect(ok).toBe(true);
  });

  test('valores aprovados', () => {
    const c = getCatalog();
    expect(c.brands.map((b) => b.id)).toEqual(['reto', 'flex', 'omega', 'uni']);
    expect(brandById(c, 'reto')).toMatchObject({ powerW: 210, perBox: 8, stock: 440 });
    expect(brandById(c, 'uni')).toMatchObject({ powerW: 160, perBox: 6, stock: 80 });
    expect(defaultController(c)).toMatchObject({ id: 'mctrl4k', short: 'MCTRL 4K', ports: 16, maxTiles: 128 });
    expect(controllerById(c, 'r5')).toMatchObject({ ports: 8, maxTiles: 64 });
    expect(c.rules).toMatchObject({
      voltage: 230,
      tilesPerPortCap: 16,
      plugOptionsA: [16, 32, 63, 125],
      singlePhaseMaxA: 16,
    });
    expect(c.tile).toEqual({ sizeMm: 500, pxPerTile: 192, weightKg: 9 });
    expect(c.cables).toHaveLength(6);
    expect(() => brandById(c, 'x')).toThrow('marca desconhecida: x');
    expect(() => controllerById(c, 'y')).toThrow('controladora desconhecida: y');
  });

  test('schema rejeita catálogo inválido', () => {
    const ajv = new Ajv();
    const bad = { ...getCatalog(), brands: [] };
    expect(ajv.validate(schema as object, bad)).toBe(false);
    const extra = { ...getCatalog(), extra: 1 };
    expect(ajv.validate(schema as object, extra)).toBe(false);
  });
});
