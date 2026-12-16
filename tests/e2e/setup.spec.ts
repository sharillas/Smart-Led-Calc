import { expect, test, type Page } from '@playwright/test';

// Locale dos utilizadores: o <input type="date"> mostra dd/mm/aaaa.
test.use({ locale: 'pt-PT' });

const dialog = (page: Page) => page.locator('[role="dialog"]');

async function settle(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

async function fillForm(page: Page): Promise<void> {
  await page.locator('#setup-new').click();
  await expect(dialog(page)).toBeVisible();
  await expect(page.locator('#pf-name')).toBeFocused();
  await page.locator('#pf-name').fill('Gala Smartchoice — Porto');
  await page.locator('#pf-client').fill('Smartchoice');
  await page.locator('#pf-date').fill('2027-01-22');
  await page.locator('#pf-add').click();
  const w2 = page.locator('.scr-row').nth(1).locator('[data-dim="w"]');
  await w2.fill('3,3');
  await w2.blur();
  await expect(w2).toHaveValue('3,5');
}

test('formulário de projeto 390×844 e guardar a partir da Calculator', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#setup');
  await fillForm(page);
  await settle(page);
  // "Adicionar ecrã" leva o foco (e o scroll) ao ecrã novo: screenshot do topo e do fim da folha.
  await page.screenshot({ path: 'tmp/screens/form-390-ecras.png' });
  await page.locator('.sheet__body').evaluate((n) => (n.scrollTop = 0));
  await page.screenshot({ path: 'tmp/screens/form-390.png' });
  // A folha não passa do ecrã e as ações ficam visíveis.
  const sheetBox = (await dialog(page).boundingBox())!;
  expect(sheetBox.y).toBeGreaterThanOrEqual(0);
  expect(sheetBox.y + sheetBox.height).toBeLessThanOrEqual(844);
  const saveBox = (await page.locator('#pf-save').boundingBox())!;
  expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(844);

  // Foco preso: 30 Tabs nunca saem da folha.
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
  }

  await page.locator('#pf-save').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Projeto guardado')).toBeVisible();
  await expect(page).toHaveURL(/#setup\/[0-9a-f-]{36}$/);

  // Calculator → Guardar projeto (já há um projeto aberto: aparece "Adicionar como ecrã a…").
  await page.goto('/#calculator');
  await expect(page.locator('#calc-tiles')).toHaveText('60');
  await page.locator('#btn-save').click();
  await expect(dialog(page)).toBeVisible();
  await expect(page.locator('#ss-name')).toBeFocused();
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/save-sheet-390.png' });

  // Esc fecha e devolve o foco ao botão.
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('#btn-save')).toBeFocused();

  await page.locator('#btn-save').click();
  await page.locator('[data-mode="append"]').click();
  await expect(page.locator('.ss-proj__name')).toHaveText(['Gala Smartchoice — Porto']);
  // O texto das opções cabe sem cortes a 390 px.
  for (const b of await page.locator('[data-mode]').all()) {
    expect(await b.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(true);
  }
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/save-sheet-append-390.png' });
  await page.locator('#ss-save').click();
  await expect(page.getByText('Projeto guardado')).toBeVisible();
  await expect(page).toHaveURL(/#setup\/[0-9a-f-]{36}$/);
  const screens = await page.evaluate(
    () =>
      new Promise<unknown>((resolve, reject) => {
        const id = location.hash.split('/')[1] ?? '';
        const open = indexedDB.open('smart-led-calc');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction('projects').objectStore('projects').get(id);
          get.onsuccess = () => resolve((get.result as { screens: unknown }).screens);
          get.onerror = () => reject(get.error);
        };
      }),
  );
  expect(screens).toEqual([
    { wM: 5, hM: 3 },
    { wM: 3.5, hM: 3 },
    { wM: 5, hM: 3 },
  ]);
});

test('formulário de projeto 1280×800 (diálogo centrado)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/#setup');
  // Duplo clique abre uma só folha; a app por trás fica inert.
  await page.locator('#setup-new').dblclick();
  await expect(dialog(page)).toHaveCount(1);
  await page.waitForTimeout(300);
  await expect(dialog(page)).toHaveCount(1);
  await expect(page.locator('#app')).toHaveAttribute('inert', '');
  // Clique no título (não focável) e Esc: fecha na mesma; Tab não sai para a nav.
  await page.locator('.sheet__title').click();
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
  await page.locator('.sheet__title').click();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('#app')).not.toHaveAttribute('inert', '');
  await expect(page.locator('#setup-new')).toBeFocused();
  await fillForm(page);
  await settle(page);
  const box = (await dialog(page).boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(480);
  expect(Math.abs(box.x + box.width / 2 - 640)).toBeLessThanOrEqual(1);
  await page.locator('.sheet__body').evaluate((n) => (n.scrollTop = 0));
  await page.screenshot({ path: 'tmp/screens/form-1280.png' });
});

test.describe('CSP (build de produção)', () => {
  test.use({ baseURL: 'http://localhost:4173', serviceWorkers: 'block' });

  test('folhas sem violações de CSP', async ({ page }) => {
    const messages: string[] = [];
    page.on('console', (m) => messages.push(`[${m.type()}] ${m.text()}`));
    page.on('pageerror', (e) => messages.push(`[pageerror] ${e.message}`));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/#setup');
    await fillForm(page);
    await page.locator('#pf-save').click();
    await expect(page.getByText('Projeto guardado')).toBeVisible();
    await page.goto('/#calculator');
    await page.locator('#btn-save').click();
    await expect(dialog(page)).toBeVisible();
    await page.locator('#ss-name').fill('Teste CSP');
    await page.locator('#ss-save').click();
    await expect(page.getByText('Projeto guardado')).toBeVisible();
    const bad = messages.filter((m) => /Content Security Policy|Refused to/i.test(m));
    expect(bad).toEqual([]);
  });
});
