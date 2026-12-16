import { expect, test } from '@playwright/test';

test.use({ baseURL: 'http://localhost:4173', serviceWorkers: 'allow' });

test('a Calculator abre offline depois do primeiro carregamento', async ({ page, context }) => {
  await page.goto('/#calculator');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(async () => (await caches.keys()).length), { timeout: 30000 })
    .toBeGreaterThan(0);
  // Espera que a pré-cache esteja completa (o SW ativa-se depois de a instalar).
  await expect
    .poll(() => page.evaluate(async () => { const k = await caches.keys(); const c = await caches.open(k[0]!); return (await c.keys()).length; }), { timeout: 30000 })
    .toBeGreaterThan(5);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#calc-tiles')).toHaveText('60');
  await context.setOffline(false);
});
