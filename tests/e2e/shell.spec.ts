import { expect, test } from '@playwright/test';

const SIZES = [
  { name: 'shell-390', width: 390, height: 844 },
  { name: 'shell-1280', width: 1280, height: 800 },
];

for (const s of SIZES) {
  test(`shell ${s.width}x${s.height}`, async ({ page }) => {
    await page.setViewportSize({ width: s.width, height: s.height });
    await page.goto('/#calculator');
    await expect(page.locator('h1')).toContainText('Smart Led Calc');
    await expect(page.locator('.tabs__item--on')).toHaveText('Calculator');
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `tmp/screens/${s.name}.png` });
  });
}

test('rotas setup e draw', async ({ page }) => {
  await page.goto('/#setup');
  await expect(page.locator('.setup-head__title')).toHaveText('Setup');
  await expect(page.locator('.tabs__item--on')).toHaveText('Setup');
  await page.goto('/#draw');
  await expect(page.locator('.tabs__item--on')).toHaveText('Draw');
  await expect(page.locator('.dw-cell')).toHaveCount(288);
});
