/** Plataforma onde a app corre (injetável nos testes). */
export type Platform = { ua: string; standalone: boolean };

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
  return { ua, standalone };
}

/** iPhone/iPad no browser (não instalado): o Safari pode apagar o IndexedDB de sites pouco usados. */
export function isIosBrowser(p: Platform): boolean {
  return /iPhone|iPad/.test(p.ua) && !p.standalone;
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
