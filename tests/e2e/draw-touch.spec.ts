import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';

// Telemóvel com ecrã tátil (Pixel 5), largura 390. `defaultBrowserType` não pode ir num `test.use` de grupo.
const { defaultBrowserType, ...pixel5 } = devices['Pixel 5'];
test.use({ ...pixel5, viewport: { width: 390, height: 844 } });

const cell = (page: Page, i: number) => page.locator(`.dw-cell[data-i="${i}"]`);

/** Deslize real do dedo (eventos de toque do Chromium), da direita para a esquerda. */
async function swipeLeft(cdp: CDPSession, x0: number, x1: number, y: number): Promise<void> {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
  const steps = 12;
  for (let k = 1; k <= steps; k++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * k) / steps, y }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Toque num botão depois de um deslize: o reconhecedor de gestos do Chromium precisa de fechar o anterior. */
async function tapAfterGesture(page: Page, selector: string): Promise<void> {
  await page.waitForTimeout(800);
  await page.locator(selector).tap();
  await expect(page.locator(selector)).toHaveAttribute('aria-pressed', 'true');
}

test('telemóvel 390 com toque: Mover desliza a mesa, Pintar pinta com toques', async ({ page }) => {
  await page.goto('/#calculator');
  await page.evaluate(() => localStorage.removeItem('slc.draw'));
  await page.reload();
  await page.goto('/#draw');
  await expect(page.locator('.dw-cell')).toHaveCount(288);
  await page.evaluate(() => document.fonts.ready);

  const wrap = page.locator('.dw-wrap');
  await wrap.scrollIntoViewIfNeeded();
  const box = await wrap.boundingBox();
  if (!box) throw new Error('mesa sem caixa');
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);

  // Pintar (defeito): o deslize pinta tiles e a mesa não desliza (`touch-action: none`).
  await expect(page.locator('[data-tool="paint"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.dw-table')).not.toHaveClass(/is-move/);
  await swipeLeft(cdp, box.x + box.width - 30, box.x + 30, y);
  await expect.poll(() => page.locator('.dw-cell.is-on').count()).toBeGreaterThan(5);
  const painted = await page.locator('.dw-cell.is-on').count();
  expect(await wrap.evaluate((n) => n.scrollLeft)).toBe(0);

  // Mover: o mesmo deslize leva a mesa para a direita e não pinta nada.
  await tapAfterGesture(page, '[data-tool="move"]');
  await expect(page.locator('.dw-table')).toHaveClass(/is-move/);
  await swipeLeft(cdp, box.x + box.width - 30, box.x + 30, y);
  await expect.poll(() => wrap.evaluate((n) => n.scrollLeft)).toBeGreaterThan(0);
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(painted);
  await page.screenshot({ path: 'tmp/screens/draw-390-mover.png', fullPage: true });

  // Pintar: dois toques pintam duas células da primeira linha (as últimas colunas, agora visíveis).
  await tapAfterGesture(page, '[data-tool="paint"]');
  await expect(page.locator('.dw-table')).not.toHaveClass(/is-move/);
  for (const i of [22, 23]) {
    const b = await cell(page, i).boundingBox();
    if (!b) throw new Error(`célula ${i} sem caixa`);
    expect(b.x + b.width).toBeLessThanOrEqual(390);
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  }
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(painted + 2);
  await expect(cell(page, 22)).toHaveClass(/is-on/);
  await expect(cell(page, 23)).toHaveClass(/is-on/);
});
