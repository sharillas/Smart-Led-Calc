// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  cleanupLegacyCaches,
  scheduleLegacyCacheCleanup,
  type CacheStorageLike,
  type ServiceWorkerContainerLike,
} from '../src/ui/shared/legacy-caches';

const SW = 'https://led.smartvideo.tech/sw.js';
const PRECACHE = 'workbox-precache-v2-https://led.smartvideo.tech/';

function fakeCaches(names: string[]): CacheStorageLike & { names: string[] } {
  const store = {
    names: [...names],
    keys: async () => [...store.names],
    delete: async (n: string) => {
      const i = store.names.indexOf(n);
      if (i < 0) return false;
      store.names.splice(i, 1);
      return true;
    },
  };
  return store;
}

type Reg = { active: { scriptURL: string } | null; waiting: { scriptURL: string } | null; installing: { scriptURL: string } | null };

function fakeSw(controller: string | null, reg: Reg | undefined) {
  const listeners: Array<() => void> = [];
  const sw: ServiceWorkerContainerLike & { controller: { scriptURL: string } | null; reg: Reg | undefined; fire(): void } = {
    controller: controller ? { scriptURL: controller } : null,
    reg,
    getRegistration: async () => sw.reg,
    addEventListener: (_t, fn) => void listeners.push(fn),
    fire: () => listeners.forEach((fn) => fn()),
  };
  return sw;
}

const activeReg = (): Reg => ({ active: { scriptURL: SW }, waiting: null, installing: null });
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('cleanupLegacyCaches', () => {
  it('apaga led-calc-* quando o SW novo controla e já tem precache', async () => {
    const c = fakeCaches(['led-calc-v1.6.0', 'led-calc-v1.5.0', PRECACHE, 'workbox-runtime-x', 'outra']);
    const done = await cleanupLegacyCaches(fakeSw(SW, activeReg()), c, SW);
    expect(done.sort()).toEqual(['led-calc-v1.5.0', 'led-calc-v1.6.0']);
    expect(c.names).toEqual([PRECACHE, 'workbox-runtime-x', 'outra']);
  });

  it('sem controller não faz nada', async () => {
    const c = fakeCaches(['led-calc-v1.6.0', PRECACHE]);
    expect(await cleanupLegacyCaches(fakeSw(null, activeReg()), c, SW)).toEqual([]);
    expect(c.names).toContain('led-calc-v1.6.0');
  });

  it('controller de outro URL (ex.: /beta/sw.js) não faz nada', async () => {
    const c = fakeCaches(['led-calc-v1.6.0', PRECACHE]);
    const sw = fakeSw('https://led.smartvideo.tech/beta/sw.js', activeReg());
    expect(await cleanupLegacyCaches(sw, c, SW)).toEqual([]);
    expect(c.names).toContain('led-calc-v1.6.0');
  });

  it('SW da 1.6.0 ainda ativo (mesmo URL) com o novo à espera: mantém a cache antiga', async () => {
    const c = fakeCaches(['led-calc-v1.6.0', PRECACHE]);
    const sw = fakeSw(SW, { active: { scriptURL: SW }, waiting: { scriptURL: SW }, installing: null });
    expect(await cleanupLegacyCaches(sw, c, SW)).toEqual([]);
    expect(c.names).toContain('led-calc-v1.6.0');
  });

  it('SW novo a instalar: mantém a cache antiga', async () => {
    const c = fakeCaches(['led-calc-v1.6.0']);
    const sw = fakeSw(SW, { active: { scriptURL: SW }, waiting: null, installing: { scriptURL: SW } });
    expect(await cleanupLegacyCaches(sw, c, SW)).toEqual([]);
    expect(c.names).toEqual(['led-calc-v1.6.0']);
  });

  it('sem precache do workbox (é o SW da 1.6.0 que controla): mantém a cache antiga', async () => {
    const c = fakeCaches(['led-calc-v1.6.0']);
    expect(await cleanupLegacyCaches(fakeSw(SW, activeReg()), c, SW)).toEqual([]);
    expect(c.names).toEqual(['led-calc-v1.6.0']);
  });

  it('nunca rejeita (erro do caches.keys)', async () => {
    const c: CacheStorageLike = { keys: () => Promise.reject(new Error('x')), delete: async () => true };
    await expect(cleanupLegacyCaches(fakeSw(SW, activeReg()), c, SW)).resolves.toEqual([]);
  });
});

describe('scheduleLegacyCacheCleanup', () => {
  it('já controlado: limpa logo no arranque', async () => {
    const c = fakeCaches(['led-calc-v1.6.0', PRECACHE]);
    scheduleLegacyCacheCleanup(fakeSw(SW, activeReg()), c, SW);
    await flush();
    expect(c.names).toEqual([PRECACHE]);
  });

  it('ainda não controlado: limpa no controllerchange para o SW novo', async () => {
    const c = fakeCaches(['led-calc-v1.6.0', PRECACHE]);
    const sw = fakeSw(null, undefined);
    scheduleLegacyCacheCleanup(sw, c, SW);
    await flush();
    expect(c.names).toContain('led-calc-v1.6.0');
    sw.controller = { scriptURL: SW };
    sw.reg = activeReg();
    sw.fire();
    await flush();
    expect(c.names).toEqual([PRECACHE]);
  });
});
