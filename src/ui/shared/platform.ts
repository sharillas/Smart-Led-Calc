/** Plataforma onde a app corre (injetável nos testes). */
export type Platform = { ua: string; standalone: boolean; /** `navigator.maxTouchPoints` (o iPadOS finge ser um Mac). */ maxTouchPoints?: number };

export function currentPlatform(): Platform {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  let standalone = false;
  try {
    standalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  } catch {
    /* sem matchMedia */
  }
  // Safari do iOS antigo: navigator.standalone em vez do display-mode.
  if ((navigator as Navigator & { standalone?: boolean }).standalone === true) standalone = true;
  const maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0;
  return { ua, standalone, maxTouchPoints };
}

/** iPhone/iPad no browser (não instalado): o Safari pode apagar o IndexedDB de sites pouco usados. */
export function isIosBrowser(p: Platform): boolean {
  // iPadOS 13+ envia o UA de um Mac; só o ecrã tátil o distingue de um portátil.
  const ipados = /Macintosh/.test(p.ua) && (p.maxTouchPoints ?? 0) > 1;
  return (/iPhone|iPad/.test(p.ua) || ipados) && !p.standalone;
}

/** `window.matchMedia` (injetável nos testes). */
export type MqLike = (query: string) => { matches: boolean };

/** Ponteiro principal grosso (dedo): `(pointer: coarse)`. Sem `matchMedia` (testes, SSR) é falso. */
export function isCoarsePointer(mq?: MqLike): boolean {
  try {
    const f = mq ?? (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? (q: string) => window.matchMedia(q) : undefined);
    return f?.('(pointer: coarse)').matches ?? false;
  } catch {
    return false;
  }
}

const PERSIST_KEY = 'slc.persistAsked';

type PersistApi = { persist?: () => Promise<boolean> } | undefined;

/**
 * Pede armazenamento persistente uma só vez (o resultado fica em localStorage só como flag).
 * Nunca rebenta: sem API, sem localStorage ou recusado, a app continua igual.
 */
export async function requestPersistence(storage: PersistApi = typeof navigator !== 'undefined' ? navigator.storage : undefined): Promise<void> {
  try {
    if (localStorage.getItem(PERSIST_KEY)) return;
    localStorage.setItem(PERSIST_KEY, 'asked');
    const granted = await storage?.persist?.();
    localStorage.setItem(PERSIST_KEY, granted ? 'granted' : 'denied');
  } catch {
    /* sem armazenamento ou API: não faz mal */
  }
}
