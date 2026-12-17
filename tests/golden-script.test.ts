import { describe, expect, it } from 'vitest';
import raw from './golden/v16-cases.json';

interface GoldenCase {
  name: string;
  input: Record<string, unknown>;
  output: {
    secs: { chains: number; chainSizes: number[] }[];
    ampsTotal: number;
    phaseLoads: number[];
    maxPhaseAmps: number;
    maxCircuitAmps: number;
    warnOver16: boolean;
  };
}

const cases = raw as unknown as GoldenCase[];
const byName = (n: string): GoldenCase['output'] => {
  const c = cases.find((x) => x.name === n);
  if (!c) throw new Error(`caso em falta: ${n}`);
  return c.output;
};

describe('golden v1.6.0 (ficheiro gerado)', () => {
  it('tem os 10 casos de inputs.json', () => {
    expect(cases).toHaveLength(10);
  });

  it('calc-5x3', () => {
    const o = byName('calc-5x3');
    expect(o.secs[0]?.chains).toBe(5);
    expect(o.ampsTotal).toBeCloseTo(54.78, 2);
    expect(o.phaseLoads[0]).toBeCloseTo(21.91, 2);
    expect(o.maxPhaseAmps).toBeCloseTo(21.91, 2);
  });

  it('calc-7x1', () => {
    const o = byName('calc-7x1');
    expect(o.secs[0]?.chains).toBe(2);
    expect(o.secs[0]?.chainSizes).toEqual([16, 12]);
    expect(o.phaseLoads).toHaveLength(3);
    expect(o.phaseLoads[0]).toBeCloseTo(25.57, 2);
    expect(o.phaseLoads[1]).toBeCloseTo(0, 2);
    expect(o.phaseLoads[2]).toBeCloseTo(0, 2);
  });

  it('tall-8x4.5', () => {
    const o = byName('tall-8x4.5');
    expect(o.secs[0]?.chainSizes).toEqual([18, 18, 18, 18, 18, 18, 18, 18]);
    expect(o.warnOver16).toBe(true);
    expect(o.maxCircuitAmps).toBeCloseTo(16.43, 2);
  });
});
