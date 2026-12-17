/// <reference types="vite/client" />

declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** Origem dos links de partilha na app Tauri e fora de https (por omissão https://led.smartvideo.tech/). */
  readonly VITE_SHARE_ORIGIN?: string;
}
