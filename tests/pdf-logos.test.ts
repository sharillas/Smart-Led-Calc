// @vitest-environment node
import { afterEach, expect, test, vi } from 'vitest';
import { loadLogos } from '../src/pdf/logos';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('logos em falta (404) → ambos null, sem lançar', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('não existe', { status: 404 })));
  await expect(loadLogos()).resolves.toEqual({ redondo: null, banner: null });
});

test('sem fetch disponível → ambos null, sem lançar', async () => {
  vi.stubGlobal('fetch', undefined);
  await expect(loadLogos()).resolves.toEqual({ redondo: null, banner: null });
});
