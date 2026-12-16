import { fmt, plural } from './format';
import type { Rules } from './types';

export type Phase = 0 | 1 | 2;

export type Plug = {
  kind: 'mono' | 'tri' | 'split';
  ratingA: number | null;
  label: string;
  sub: string;
};

export function assignPhases(circuits: number[], powerW: number, voltage: number) {
  const amps = circuits.map(t => (t * powerW) / voltage);
  const phases = circuits.map((_, i) => Math.floor((i % 6) / 2) as Phase);
  const loads: [number, number, number] = [0, 0, 0];
  circuits.forEach((_, i) => { loads[phases[i] as Phase] += amps[i] as number; });
  const totalA = amps.reduce((s, a) => s + a, 0);
  const maxCircuitA = amps.reduce((m, a) => Math.max(m, a), 0);
  return {
    amps,
    phases,
    loads,
    maxPhaseA: Math.max(...loads),
    totalA,
    watts: circuits.reduce((s, t) => s + t, 0) * powerW,
    maxCircuitA,
    over16: maxCircuitA > 16 + 1e-6,
  };
}

export function plugFor(totalA: number, maxPhaseA: number, circuits: number, rules: Rules): Plug {
  const common = `${rules.voltage} V · ${plural(circuits, 'circuito', 'circuitos')}`;
  if (totalA <= rules.singlePhaseMaxA + 1e-9) {
    return {
      kind: 'mono',
      ratingA: rules.singlePhaseMaxA,
      label: `1× ficha ${rules.singlePhaseMaxA} A monofásica`,
      sub: `${fmt(totalA, 1)} A total · ${common}`,
    };
  }
  const rating = rules.plugOptionsA.find(r => r >= maxPhaseA - 1e-9);
  if (rating !== undefined) {
    return {
      kind: 'tri',
      ratingA: rating,
      label: `1× ficha ${rating} A trifásica`,
      sub: `${fmt(maxPhaseA, 1)} A por fase · ${common}`,
    };
  }
  return {
    kind: 'split',
    ratingA: null,
    label: `Mais de ${rules.plugOptionsA[rules.plugOptionsA.length - 1]} A por fase`,
    sub: `dividir em 2 quadros · ${fmt(maxPhaseA, 1)} A por fase`,
  };
}
