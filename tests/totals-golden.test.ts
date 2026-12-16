import { describe, expect, test } from 'vitest';
import { compute } from '../src/core/compute';
import { totalsFor } from '../src/core/totals';
import type { ProjectInput, Totals } from '../src/core/types';
import { getCatalog } from '../src/data/catalog';
import cases from './golden/v16-cases.json';

type GoldenCase = {
  name: string;
  input: {
    brandD: string; ctrlD: string; redunD: string; mountD: string; gapD: number;
    sections: { w: number; h: number }[];
  };
  output: { totals: Totals; suspended: boolean };
};

const BRAND: Record<string, string> = { reto: 'reto', flex: 'flex', omegapix: 'omega', unillumin: 'uni' };
const catalog = getCatalog();

function toInput(i: GoldenCase['input']): ProjectInput {
  const brandId = BRAND[i.brandD];
  if (!brandId) throw new Error('marca sem mapa: ' + i.brandD);
  return {
    brandId,
    controllerId: i.ctrlD,
    mount: i.mountD as ProjectInput['mount'],
    redundancy: i.redunD as ProjectInput['redundancy'],
    gapM: i.gapD,
    screens: i.sections.map((s) => ({ wM: s.w, hM: s.h })),
  };
}

describe.each(cases as unknown as GoldenCase[])('totais v1.6.0: $name', ({ input, output: g }) => {
  const r = compute(toInput(input), catalog);

  test('7 campos de totals iguais ao golden', () => {
    expect(r.totals).toEqual(g.totals);
  });

  test('mount e gapM', () => {
    expect(r.mount).toBe(g.suspended ? 'suspenso' : 'chao');
    expect(r.gapM).toBe(input.gapD);
  });
});

test('totalsFor troca stacks/pesos/garras por spens/manilhas quando suspenso', () => {
  const r = compute(
    { brandId: 'reto', controllerId: 'mctrl4k', mount: 'chao', redundancy: 'none', gapM: 0.5, screens: [{ wM: 5, hM: 3 }, { wM: 2.5, hM: 2 }] },
    catalog,
  );
  const s = totalsFor(r, 'suspenso', catalog.rules);
  expect(s.frames).toBe(15);
  expect(s.spens).toBe(8);
  expect(s.manilhas).toBe(8);
  expect([s.stacks, s.pesosCount, s.garras]).toEqual([0, 0, 0]);
  const c = totalsFor(r, 'chao', catalog.rules);
  expect([c.spens, c.manilhas]).toEqual([0, 0]);
  expect(c.stacks).toBe(r.screens[0]!.stacks + r.screens[1]!.stacks);
});
