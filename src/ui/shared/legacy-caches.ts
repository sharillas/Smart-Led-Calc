/**
 * Limpeza das caches da 1.6.0 (`led-calc-v1.6.0`, criadas pelo SW antigo).
 *
 * A 1.6.0 e a 2.0 registam o SW no mesmo URL (`/sw.js`), por isso o `scriptURL` não chega para saber
 * qual dos dois controla a página. Só se apaga quando o SW novo (workbox) já é o ativo e não há outro
 * à espera/a instalar: enquanto o SW da 1.6.0 ainda controla, a cache dele é o que o mantém offline.
 * As caches do SW novo (`workbox-precache-v2-…`, `workbox-runtime-…`) nunca são tocadas.
 */

export const LEGACY_PREFIX = 'led-calc-';
const WORKBOX_PREFIX = 'workbox-';
const WORKBOX_PRECACHE = 'workbox-precache';

type WorkerLike = { scriptURL: string } | null | undefined;
type RegistrationLike = { active: WorkerLike; waiting: WorkerLike; installing: WorkerLike } | undefined;

export interface CacheStorageLike {
  keys(): Promise<string[]>;
  delete(name: string): Promise<boolean>;
}

export interface ServiceWorkerContainerLike {
  readonly controller: WorkerLike;
  getRegistration(): Promise<RegistrationLike>;
  addEventListener(type: 'controllerchange', fn: () => void): void;
}

/**
 * Apaga as caches `led-calc-*` se a página já é controlada pelo SW novo (`swUrl`, absoluto).
 * Devolve os nomes apagados (vazio se não fez nada). Nunca rejeita.
 */
export async function cleanupLegacyCaches(
  sw: ServiceWorkerContainerLike,
  caches: CacheStorageLike,
  swUrl: string,
): Promise<string[]> {
  try {
    if (sw.controller?.scriptURL !== swUrl) return [];
    const reg = await sw.getRegistration();
    if (!reg || reg.waiting || reg.installing || reg.active?.scriptURL !== swUrl) return [];
    const keys = await caches.keys();
    // O SW ativo é o novo só se o precache do workbox já existe (o da 1.6.0 não o cria).
    if (!keys.some((k) => k.startsWith(WORKBOX_PRECACHE))) return [];
    const legacy = keys.filter((k) => k.startsWith(LEGACY_PREFIX) && !k.startsWith(WORKBOX_PREFIX));
    const done: string[] = [];
    for (const k of legacy) if (await caches.delete(k)) done.push(k);
    return done;
  } catch {
    return [];
  }
}

/** Corre a limpeza já (se a página já é controlada) e outra vez quando o SW novo assumir o controlo. */
export function scheduleLegacyCacheCleanup(
  sw: ServiceWorkerContainerLike,
  caches: CacheStorageLike,
  swUrl: string,
): void {
  if (sw.controller) void cleanupLegacyCaches(sw, caches, swUrl);
  sw.addEventListener('controllerchange', () => void cleanupLegacyCaches(sw, caches, swUrl));
}
