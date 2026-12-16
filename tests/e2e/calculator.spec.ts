import { expect, test } from '@playwright/test';

test('calculator 390x844 cabe sem scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#calculator');
  await expect(page.locator('#calc-tiles')).toHaveText('60');
  await page.evaluate(() => document.fonts.ready);
  const scrollHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(scrollHeight).toBeLessThanOrEqual(844);
  const box = await page.locator('#btn-share').boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y + box!.height).toBeLessThanOrEqual(844);
  await page.screenshot({ path: 'tmp/screens/calc-390.png' });
});

test('calculator 1280x800', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/#calculator');
  await expect(page.locator('#calc-tiles')).toHaveText('60');
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'tmp/screens/calc-1280.png' });
});

const NAV_TOP = 779;

async function shareBottom(page: import('@playwright/test').Page): Promise<number> {
  const box = await page.locator('#btn-share').boundingBox();
  expect(box).not.toBeNull();
  return box!.y + box!.height;
}

test('palco 3D: screenshot, crescimento, stock a vermelho e sem scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#calculator');
  await expect(page.locator('#calc-tiles')).toHaveText('60');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('#calc-stage .tile')).toHaveCount(60);
  await page.waitForTimeout(600);
  const b53 = await shareBottom(page);
  console.log(`5x3: btn-share bottom = ${b53}`);
  expect(b53).toBeLessThanOrEqual(NAV_TOP - 14);
  // O número fica por baixo da caixa 3D.
  const stageBox = (await page.locator('#calc-stage').boundingBox())!;
  const numBox = (await page.locator('#calc-tiles').boundingBox())!;
  expect(numBox.y).toBeGreaterThanOrEqual(stageBox.y + stageBox.height);
  await page.screenshot({ path: 'tmp/screens/calc-stage.png' });

  for (let i = 0; i < 3; i++) await page.locator('[data-step="w+"]').click();
  await page.waitForTimeout(100);
  await page.screenshot({ path: 'tmp/screens/calc-stage-grow.png' });
  await expect(page.locator('#calc-tiles')).toHaveText('78');
  await expect(page.locator('#calc-stage .tile')).toHaveCount(78);

  // Pior caso: 30 × 15 m com Unilumin (stock 80) → quase tudo a vermelho.
  await page.locator('.brand-btn[data-brand="uni"]').click();
  const w = page.locator('#calc-w');
  const h = page.locator('#calc-h');
  for (let i = 0; i < 60 && (await w.textContent()) !== '30,0'; i++) await page.locator('[data-step="w+"]').click();
  for (let i = 0; i < 40 && (await h.textContent()) !== '15,0'; i++) await page.locator('[data-step="h+"]').click();
  await expect(w).toHaveText('30,0');
  await expect(h).toHaveText('15,0');
  await expect(page.locator('#calc-tiles')).toHaveText('1800');
  await expect(page.locator('#calc-stage .tile--over')).toHaveCount(1800 - 80);
  await page.waitForTimeout(600);
  const bWorst = await shareBottom(page);
  console.log(`30x15 uni: btn-share bottom = ${bWorst}`);
  expect(bWorst).toBeLessThanOrEqual(NAV_TOP - 14);
  await page.screenshot({ path: 'tmp/screens/calc-stage-over.png' });
});

test('reduced motion: número final aparece logo', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#calculator');
  await expect(page.locator('#calc-tiles')).toHaveText('60');
  await page.locator('[data-step="w+"]').click();
  expect(await page.locator('#calc-tiles').textContent()).toBe('66');
  const op = await page.locator('#calc-stage .tile').last().evaluate((n) => getComputedStyle(n).opacity);
  expect(op).toBe('1');
});

test('PDF do plano: descarrega Smart-Led-Calc_Plano_*.pdf', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/#calculator');
  await expect(page.locator('#calc-tiles')).toHaveText('60');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-pdf').click()]);
  expect(download.suggestedFilename()).toMatch(/^Smart-Led-Calc_Plano_/);
  await download.saveAs('tmp/screens/plano.pdf');
  await expect(page.getByText('PDF gerado')).toBeVisible();
});
