export type CalcState = { wM: number; hM: number; brandId: string };

type Key = 'wM' | 'hM';

const DEFAULT: CalcState = { wM: 5, hM: 3, brandId: 'reto' };
const LIMITS: Record<Key, [number, number]> = { wM: [0.5, 30], hM: [0.5, 15] };
const STEP = 0.5;

/** Arredonda a 0,5 m e prende aos limites do eixo. */
function clampM(k: Key, v: number): number {
  const [lo, hi] = LIMITS[k];
  const r = Math.round(v * 2) / 2;
  return Math.min(hi, Math.max(lo, Number.isFinite(r) ? r : lo));
}

export function createCalcStore(initial: Partial<CalcState> = {}) {
  let state: CalcState = {
    wM: clampM('wM', initial.wM ?? DEFAULT.wM),
    hM: clampM('hM', initial.hM ?? DEFAULT.hM),
    brandId: initial.brandId ?? DEFAULT.brandId,
  };
  const subs = new Set<(s: CalcState) => void>();

  function set(p: Partial<CalcState>): void {
    const next: CalcState = {
      wM: p.wM === undefined ? state.wM : clampM('wM', p.wM),
      hM: p.hM === undefined ? state.hM : clampM('hM', p.hM),
      brandId: p.brandId ?? state.brandId,
    };
    if (next.wM === state.wM && next.hM === state.hM && next.brandId === state.brandId) return;
    state = next;
    subs.forEach((fn) => fn(state));
  }

  return {
    get: (): CalcState => state,
    set,
    step(k: Key, dir: 1 | -1): void {
      set({ [k]: state[k] + dir * STEP });
    },
    subscribe(fn: (s: CalcState) => void): () => void {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
  };
}

export type CalcStore = ReturnType<typeof createCalcStore>;
