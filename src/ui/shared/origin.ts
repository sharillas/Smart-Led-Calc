import { isTauri } from './tauri';

/** Endereço público da app: é para aqui que apontam os links e o QR quando não há origem pública. */
export const CANONICAL_ORIGIN = 'https://led.smartvideo.tech/';

export type OriginEnv = {
  tauri: boolean;
  protocol: string;
  hostname: string;
  origin: string;
  base: string;
  /** `VITE_SHARE_ORIGIN` (opcional, definido no build). */
  shareOrigin?: string;
};

function currentEnv(): OriginEnv {
  return {
    tauri: isTauri(),
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    origin: window.location.origin,
    base: import.meta.env.BASE_URL,
    shareOrigin: import.meta.env.VITE_SHARE_ORIGIN,
  };
}

/**
 * Base dos links de partilha e do QR do PDF. Na web (https) é a origem atual + BASE_URL (a beta fica em
 * `/beta/`). Na app Tauri (`tauri.localhost`), em `localhost` ou fora de https a origem não abre noutro
 * telemóvel: usa-se `VITE_SHARE_ORIGIN` ou o endereço de produção.
 */
export function shareBaseUrl(env: OriginEnv = currentEnv()): string {
  const local = env.hostname === 'localhost' || env.hostname === 'tauri.localhost' || env.hostname.endsWith('.localhost');
  if (env.tauri || env.protocol !== 'https:' || local) return env.shareOrigin || CANONICAL_ORIGIN;
  return env.origin + env.base;
}
