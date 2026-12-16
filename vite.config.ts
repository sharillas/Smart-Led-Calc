import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as { version: string };
// start_url e scope seguem o base (`/` em produção, `/beta/` no canal beta).
const base = process.env.VITE_BASE ?? '/';

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { target: 'es2022', outDir: 'dist', sourcemap: false },
  // tmp/ recebe screenshots e downloads do Playwright; vigiá-lo dá EBUSY no Windows.
  server: { port: 5173, strictPort: true, watch: { ignored: ['**/tmp/**'] } },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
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
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
      },
      devOptions: { enabled: false },
    }),
  ],
});
