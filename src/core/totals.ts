import type { Mount, Rules, ScreenResult, Totals } from './types';

const sum = (screens: ScreenResult[], f: (s: ScreenResult) => number) => screens.reduce((a, s) => a + f(s), 0);

/** Totais de estrutura do projeto — reproduz `diagCompute` da v1.6.0 (chão vs suspenso). */
export function totalsFor(result: { screens: ScreenResult[] }, mount: Mount, rules: Rules): Totals {
  const s = result.screens;
  const suspended = mount === 'suspenso';
  const frames = sum(s, (x) => x.tw);
  const spens = suspended ? Math.ceil(frames / rules.spensPerFrames) : 0;
  return {
    frames,
    stacks: suspended ? 0 : sum(s, (x) => x.stacks),
    pesosCount: suspended ? 0 : sum(s, (x) => x.pesosCount),
    garras: suspended ? 0 : sum(s, (x) => x.garras),
    caixas: sum(s, (x) => x.caixas),
    spens,
    manilhas: spens,
  };
}
