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
