import { expect, test } from 'vitest';
import { createCalcStore } from '../src/ui/calculator/store';

test('passos e limites', () => {
  const s = createCalcStore(); s.step('wM', 1); expect(s.get().wM).toBe(5.5);
  s.set({ wM: 0.3 }); expect(s.get().wM).toBe(0.5); s.set({ hM: 99 }); expect(s.get().hM).toBe(15); s.set({ wM: 5.3 }); expect(s.get().wM).toBe(5.5);
});
