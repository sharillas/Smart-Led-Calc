import type { ProjectInput, ScreenInput } from './types';

/** Arredonda uma medida em metros ao múltiplo de 0,5 mais próximo. */
export function roundHalf(m: number): number {
  return Math.round(m * 2) / 2;
}

function validMeasure(m: number): boolean {
  return Number.isFinite(m) && m > 0 && Math.abs(m * 2 - Math.round(m * 2)) <= 1e-9;
}

/** Lança `RangeError('medida inválida')` se alguma medida for ≤ 0, NaN, não finita ou não múltipla de 0,5. */
export function assertScreens(screens: ScreenInput[]): void {
  for (const s of screens) {
    if (!validMeasure(s.wM) || !validMeasure(s.hM)) throw new RangeError('medida inválida');
  }
}

/** Arredonda todas as medidas dos ecrãs a 0,5 m e valida o resultado. */
export function normalizeProjectInput(p: ProjectInput): ProjectInput {
  const screens = p.screens.map((s) => ({ ...s, wM: roundHalf(s.wM), hM: roundHalf(s.hM) }));
  assertScreens(screens);
  return { ...p, screens };
}
