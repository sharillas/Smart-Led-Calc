import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'tmp/pw',
  reporter: 'list',
  webServer: [
    { command: 'npm run dev', port: 5173, reuseExistingServer: true },
    // Build de produção servido por `vite preview`: só o pwa.spec.ts o usa (service worker não corre no dev).
    { command: 'npm run build && npm run preview -- --port 4173 --strictPort', port: 4173, reuseExistingServer: true, timeout: 180000 },
  ],
  use: { baseURL: 'http://localhost:5173' },
});
