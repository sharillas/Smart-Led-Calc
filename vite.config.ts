import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as { version: string };

export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { target: 'es2022', outDir: 'dist', sourcemap: false },
  // tmp/ recebe screenshots e downloads do Playwright; vigiá-lo dá EBUSY no Windows.
  server: { port: 5173, strictPort: true, watch: { ignored: ['**/tmp/**'] } },
});
