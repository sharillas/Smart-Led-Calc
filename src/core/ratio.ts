import type { Rules } from './types';

export type RatioMode = '169' | '43' | 'custom';

export function ratioInfo(wM: number, hM: number, rules: Rules) {
  const ratio = wM / hM;
  // Tolerância para ruído de vírgula flutuante nas fronteiras das bandas.
  const r = Math.round(ratio * 1e9) / 1e9;
  const [lo169, hi169] = rules.ratio.r169;
  const [lo43, hi43] = rules.ratio.r43;
  const mode: RatioMode = r >= lo169 && r <= hi169 ? '169' : r >= lo43 && r < hi43 ? '43' : 'custom';
  const c169 = (lo169 + hi169) / 2;
  const c43 = (lo43 + hi43) / 2;
  const nearest: '169' | '43' = Math.abs(ratio - c169) <= Math.abs(ratio - c43) ? '169' : '43';
  const exactWidthM = Math.round(hM * (nearest === '169' ? 16 / 9 : 4 / 3) * 2) / 2;
  return { ratio, mode, nearest, exactWidthM };
}
