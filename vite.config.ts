import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// A mesma CSP do src-tauri/tauri.conf.json, sem `ipc:`/`http://ipc.localhost` (só existem no Tauri).
// Num <meta> não se podem usar frame-ancestors/report-uri; não fazem falta aqui.
const WEB_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'";

/**
 * Injeta a CSP como <meta> no dist/index.html (só em build: o dev server do Vite precisa de inline/HMR).
 * Não injeta quando é o Tauri a correr o build (TAURI_ENV_PLATFORM): aí vale a CSP do tauri.conf.json,
 * e um <meta> somava-se a ela e bloqueava o IPC (`connect-src` sem `ipc:`).
 */
function cspMeta(): Plugin {
  return {
    name: 'csp-meta',
    apply: (_config, { command }) => command === 'build' && !process.env.TAURI_ENV_PLATFORM,
    transformIndexHtml() {
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: WEB_CSP }, injectTo: 'head-prepend' }];
    },
  };
}

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as { version: string };
// start_url e scope seguem o base (`/` em produção, `/beta/` no canal beta).
const base = process.env.VITE_BASE ?? '/';

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: false,
    // Fontes sempre como ficheiro: inline viravam `data:` e a CSP (`font-src 'self'`) bloqueava-as.
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/i.test(file) ? false : undefined),
  },
  // tmp/ recebe screenshots e downloads do Playwright; vigiá-lo dá EBUSY no Windows.
  server: { port: 5173, strictPort: true, watch: { ignored: ['**/tmp/**'] } },
  plugins: [
    cspMeta(),
    VitePWA({
      // 'prompt': o SW novo espera; src/app.ts mostra "Nova versão disponível" com o botão "Atualizar".
      registerType: 'prompt',
      // O registo vem de src/app.ts (virtual:pwa-register): nada de <script> inline no index.html (CSP).
      injectRegister: null,
      manifest: {
        name: 'Smart Led Calc',
        short_name: 'Led Calc',
        lang: 'pt-PT',
        display: 'standalone',
        theme_color: '#2A303A',
        background_color: '#2A303A',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,svg,png,webmanifest}'],
        navigateFallback: `${base}index.html`,
        // O SW da raiz nunca responde a navegações para /beta/: essas vão ao nginx (beta ou 301 para /).
        // Só na raiz; o build da beta (base /beta/) fica sem denylist.
        ...(base === '/' ? { navigateFallbackDenylist: [/^\/beta(\/|$)/] } : {}),
        cleanupOutdatedCaches: true,
        // Sem skipWaiting/clientsClaim: em 'prompt' é o updateSW(true) que ativa o SW novo e recarrega.
      },
      devOptions: { enabled: false },
    }),
  ],
});
