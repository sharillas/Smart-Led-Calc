import { describe, expect, test } from 'vitest';
import { compute } from '../src/core/compute';
import type { ProjectInput } from '../src/core/types';
import { getCatalog } from '../src/data/catalog';
import cases from './golden/v16-cases.json';

// Campos da saída crua de diagCompute (v1.6.0) que o core 2.0 tem de reproduzir.
type GoldenSec = {
  tw: number; th: number; tt: number; perSig: number;
  chainSizes: number[]; chains: number;
  stacks: number; frames: number; garras: number; caixas: number; pesosCount: number;
};
type GoldenOut = {
  secs: GoldenSec[];
  tt: number; chainsMain: number;
  portsMain: number; portsBackup: number; portsTotal: number;
  unitsMain: number; unitsBackup: number; units: number;
  chainsPerUnit: number[]; tilesPerUnit: number[]; capacityWarn: boolean;
  socapex: number; polvos: number;
  watts: number; ampsTotal: number; phaseLoads: number[]; maxPhaseAmps: number;
  maxCircuitAmps: number; warnOver16: boolean;
  assign: { phase: number }[];
};
type GoldenCase = {
  name: string;
  input: {
    brandD: string; ctrlD: string; redunD: string; mountD: string; gapD: number;
    sections: { w: number; h: number }[];
  };
  output: GoldenOut;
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

// 2.2: redundância por portas na mesma unidade (regra do dono). Mudança deliberada da regra, não uma regressão:
// com redundância "Portas" uma unidade só precisa de controladora backup quando `portas − main < main`.
// omega-10x5-mx40 (10 cadeias numa MX40 PRO de 20 portas) passa de unitsBackup 1 / units 2 (v1.6.0) para 0 / 1.
// composite-ports e composite-suspenso (14 cadeias em 16 portas) continuam com unidade backup.
const RULE_22: Record<string, { unitsBackup: number; units: number }> = {
  'omega-10x5-mx40': { unitsBackup: 0, units: 1 },
};

describe.each(cases as unknown as GoldenCase[])('golden v1.6.0: $name', ({ name, input, output: g }) => {
  const r = compute(toInput(input), catalog);

  test('por ecrã', () => {
    expect(r.screens).toHaveLength(g.secs.length);
    g.secs.forEach((s, i) => {
      const x = r.screens[i]!;
      expect(x.tw).toEqual(s.tw);
      expect(x.th).toEqual(s.th);
      expect(x.tt).toEqual(s.tt);
      expect(x.perCircuit).toEqual(s.perSig);
      expect(x.circuitSizes).toEqual(s.chainSizes);
      expect(x.circuits).toEqual(s.chains);
      expect(x.stacks).toEqual(s.stacks);
      expect(x.frames).toEqual(s.frames);
      expect(x.garras).toEqual(s.garras);
      expect(x.caixas).toEqual(s.caixas);
      expect(x.pesosCount).toEqual(s.pesosCount);
    });
  });

  test('controladoras', () => {
    expect(r.circuits.length).toEqual(g.chainsMain);
    expect(r.controller.portsMain).toEqual(g.portsMain);
    expect(r.controller.portsBackup).toEqual(g.portsBackup);
    expect(r.controller.portsTotal).toEqual(g.portsTotal);
    expect(r.controller.unitsMain).toEqual(g.unitsMain);
    const e = RULE_22[name] ?? { unitsBackup: g.unitsBackup, units: g.units };
    expect(r.controller.unitsBackup).toEqual(e.unitsBackup);
    expect(r.controller.units).toEqual(e.units);
    expect(r.backupUnits).toEqual(r.controller.unitsBackup);
    expect(r.controller.chainsPerUnit).toEqual(g.chainsPerUnit);
    expect(r.controller.tilesPerUnit).toEqual(g.tilesPerUnit);
    expect(r.controller.capacityWarn).toBe(g.capacityWarn);
  });

  test('elétrico', () => {
    const e = r.electrical;
    expect(e.watts).toBeCloseTo(g.watts, 6);
    expect(e.totalA).toBeCloseTo(g.ampsTotal, 6);
    expect(e.loads).toHaveLength(3);
    g.phaseLoads.forEach((l, i) => expect(e.loads[i]).toBeCloseTo(l, 6));
    expect(e.maxPhaseA).toBeCloseTo(g.maxPhaseAmps, 6);
    expect(e.maxCircuitA).toBeCloseTo(g.maxCircuitAmps, 6);
    expect(e.over16).toBe(g.warnOver16);
    expect(e.phases).toEqual(g.assign.map((a) => a.phase));
  });

  test('socapex, polvos, tt', () => {
    expect(r.socapex).toEqual(g.socapex);
    expect(r.polvos).toEqual(g.polvos);
    expect(r.tt).toEqual(g.tt);
  });
});
