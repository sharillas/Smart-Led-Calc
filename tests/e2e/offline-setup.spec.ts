import { expect, test, type Page } from '@playwright/test';

// Review Focus 3 — offline no armazém: build de produção (vite preview) com o service worker ativo.
test.use({ baseURL: 'http://localhost:4173', serviceWorkers: 'allow', locale: 'pt-PT', viewport: { width: 390, height: 844 } });

async function precached(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Espera que a pré-cache esteja completa (o SW ativa-se depois de a instalar).
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const k = await caches.keys();
          if (!k.length) return 0;
          const c = await caches.open(k[0]!);
          return (await c.keys()).length;
        }),
      { timeout: 30000 },
    )
    .toBeGreaterThan(5);
}

test('Setup offline: lista, projeto, ✓ persiste depois de recarregar; Calculator também abre', async ({ page, context }) => {
  await page.goto('/#setup');
  await precached(page);
  // Os chunks carregados a pedido (formulário, PDF, QR, logos) também estão na pré-cache.
  const urls = await page.evaluate(async () => {
    const k = await caches.keys();
    const c = await caches.open(k[0]!);
    return (await c.keys()).map((r) => new URL(r.url).pathname);
  });
  expect(urls).toContain('/index.html');
  expect(urls.filter((u) => u.endsWith('.js')).length).toBeGreaterThan(3);

  // Criar um projeto pelo formulário (com rede).
  await page.locator('#setup-new').click();
  await expect(page.locator('[role="dialog"]')).toBeVisible();
  await page.locator('#pf-name').fill('Armazém offline');
  await page.locator('#pf-save').click();
  await expect(page).toHaveURL(/#setup\/[0-9a-f-]{36}$/);
  const id = page.url().split('#setup/')[1]!;

  // Sem rede: a lista de projetos abre (recarregar = navigateFallback → index.html da cache).
  await context.setOffline(true);
  await page.goto('/#setup');
  await page.reload();
  await expect(page.locator('.pcard')).toHaveCount(1);
  await expect(page.locator('.pcard__name')).toHaveText('Armazém offline');
  // O formulário (chunk a pedido) abre offline.
  await page.locator('#setup-new').click();
  await expect(page.locator('[role="dialog"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);

  // Abrir o projeto e marcar ✓ no primeiro item.
  await page.locator('.pcard').click();
  await expect(page).toHaveURL(new RegExp(`#setup/${id}$`));
  await expect(page.locator('.pl-title')).toHaveText('Armazém offline');
  const first = page.locator('.item:not(.item--warn)').first();
  const key = (await first.getAttribute('data-key'))!;
  await first.locator('[data-act="done"]').click();
  await expect(page.locator(`.item[data-key="${key}"] [data-act="done"]`)).toHaveAttribute('aria-pressed', 'true');
  // Gravado no IndexedDB antes de recarregar.
  await expect
    .poll(() =>
      page.evaluate(
        ([pid, k]) =>
          new Promise<string>((resolve) => {
            const open = indexedDB.open('smart-led-calc');
            open.onsuccess = () => {
              const get = open.result.transaction('projects').objectStore('projects').get(pid!);
              get.onsuccess = () => resolve((get.result as { picking: { items: Record<string, { status: string }> } }).picking.items[k!]?.status ?? 'todo');
            };
          }),
        [id, key],
      ),
    )
    .toBe('done');

  // Fechar e reabrir (sem rede): o ✓ continua.
  await page.reload();
  await expect(page.locator('.pl-title')).toHaveText('Armazém offline');
  await expect(page.locator(`.item[data-key="${key}"]`)).toHaveClass(/item--done/);
  await expect(page.locator(`.item[data-key="${key}"] [data-act="done"]`)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.pl-prog__txt')).toHaveText(/^separados 1 de \d+$/);

  // PDF do projeto offline (jsPDF, logos e QR vêm da pré-cache).
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.locator('#pl-pdf').click()]);
  expect(pdf.suggestedFilename()).toBe('Smart-Led-Calc_Project_armazem-offline.pdf');

  // A Calculator também abre offline.
  await page.goto('/#calculator');
  await page.reload();
  await expect(page.locator('#calc-tiles')).toHaveText('60');
  await context.setOffline(false);
});
