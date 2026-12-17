import { toast } from './toast';

export type TauriCommand = 'get_platform' | 'check_update' | 'install_update' | 'open_releases';

export interface UpdateInfo {
  version: string;
  body?: string | null;
  date?: string | null;
}

interface TauriGlobal {
  core?: { invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T> };
}

declare global {
  interface Window {
    __TAURI__?: TauriGlobal;
  }
}

/** Corre dentro da app Tauri (WebView2/WKWebView), nunca no browser. */
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function tauriInvoke<T>(cmd: TauriCommand): Promise<T> {
  const invoke = window.__TAURI__?.core?.invoke;
  if (!invoke) return Promise.reject(new Error('fora do Tauri'));
  return invoke<T>(cmd);
}

let busy = false;

/** Botão "Atualizações": verifica a release mais recente e instala (a app reinicia sozinha). */
export async function checkForUpdates(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    const upd = await tauriInvoke<UpdateInfo | null>('check_update');
    if (!upd) {
      toast('Está na versão mais recente');
      return;
    }
    toast(`Versão ${upd.version} disponível — a instalar…`, 6000);
    await tauriInvoke<boolean>('install_update');
  } catch (e) {
    console.warn('updater:', e);
    toast('Não foi possível verificar atualizações');
  } finally {
    busy = false;
  }
}
