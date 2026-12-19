import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';

// Telemóvel com ecrã tátil (Pixel 5), largura 390. `defaultBrowserType` não pode ir num `test.use` de grupo.
const { defaultBrowserType, ...pixel5 } = devices['Pixel 5'];
test.use({ ...pixel5, viewport: { width: 390, height: 844 } });

const cell = (page: Page, i: number) => page.locator(`.dw-cell[data-i="${i}"]`);
type Pt = { x: number; y: number };

async function center(page: Page, i: number): Promise<Pt> {
  const b = await cell(page, i).boundingBox();
  if (!b) throw new Error(`célula ${i} sem caixa`);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Dedo único (eventos de toque do Chromium) por uma lista de pontos. */
async function finger(cdp: CDPSession, pts: Pt[]): Promise<void> {
  const [first, ...rest] = pts;
  if (!first) return;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first] });
  for (const p of rest) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Dois dedos: do par inicial ao final em 8 passos. */
async function twoFingers(cdp: CDPSession, a0: Pt, b0: Pt, a1: Pt, b1: Pt): Promise<void> {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...a0, id: 1 }, { ...b0, id: 2 }] });
  const n = 8;
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: a0.x + (a1.x - a0.x) * t, y: a0.y + (a1.y - a0.y) * t, id: 1 },
        { x: b0.x + (b1.x - b0.x) * t, y: b0.y + (b1.y - b0.y) * t, id: 2 },
      ],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

const scale = (page: Page) => page.locator('.dw-table').evaluate((n) => Number((n as HTMLElement).style.getPropertyValue('--dw-s')));
const tx = (page: Page) => page.locator('.dw-table').evaluate((n) => parseFloat((n as HTMLElement).style.getPropertyValue('--dw-x')));
const touchAction = (page: Page) => page.locator('.dw-viewport').evaluate((n) => getComputedStyle(n).touchAction);

/** Toque num botão depois de um gesto: o reconhecedor de gestos do Chromium precisa de fechar o anterior. */
async function tap(page: Page, selector: string): Promise<void> {
  await page.waitForTimeout(800);
  await page.locator(selector).tap();
}

/** Escolhe uma ferramenta com toque; repete se o 1.º toque depois de um gesto se perder (idempotente). */
async function pickTool(page: Page, tool: string): Promise<void> {
  await page.waitForTimeout(800);
  await expect(async () => {
    await page.locator(`[data-tool="${tool}"]`).tap();
    await expect(page.locator(`[data-tool="${tool}"]`)).toHaveAttribute('aria-pressed', 'true', { timeout: 1500 });
  }).toPass({ timeout: 10000 });
}

test('telemóvel 390: abre em Mover e ajustado; Pintar pinta com o dedo; dois dedos fazem zoom; Anular', async ({ page }) => {
  await page.goto('/#calculator');
  await page.evaluate(() => {
    localStorage.removeItem('slc.draw');
    localStorage.removeItem('slc.draw.hint');
  });
  await page.reload();
  await page.goto('/#draw');
  await expect(page.locator('.dw-cell')).toHaveCount(288);
  await page.evaluate(() => document.fonts.ready);

  // Abre em Mover e ajustado: o dedo sobre a mesa é da página (pan-y), nada se pinta.
  const vp = page.locator('.dw-viewport');
  await expect(vp).toHaveClass(/is-coarse/);
  await expect(vp).toHaveClass(/is-move/);
  await expect(vp).toHaveClass(/is-fit/);
  await expect(page.locator('[data-tool="move"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await touchAction(page)).toBe('pan-y');
  await vp.scrollIntoViewIfNeeded();
  const cdp = await page.context().newCDPSession(page);
  const box = await vp.boundingBox();
  if (!box) throw new Error('viewport sem caixa');
  expect(box.width).toBeGreaterThan(300);
  await finger(cdp, [{ x: box.x + 60, y: box.y + box.height / 2 }, { x: box.x + 200, y: box.y + box.height / 2 }]);
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(0);

  // Pintar: dica única; a mesa deixa de deixar a página puxar (touch-action: none).
  await pickTool(page, 'paint');
  await expect(page.locator('.toast.toast--on')).toContainText('Um dedo pinta · dois dedos deslizam e fazem zoom');
  expect(await page.evaluate(() => localStorage.getItem('slc.draw.hint'))).toBe('1');
  expect(await touchAction(page)).toBe('none');

  // Um L: coluna 3 (linhas 2 a 5) e linha 5 (colunas 3 a 6), cada um com um traço.
  const y0 = await page.evaluate(() => window.scrollY);
  await finger(cdp, [await center(page, 2 * 24 + 3), await center(page, 3 * 24 + 3), await center(page, 4 * 24 + 3), await center(page, 5 * 24 + 3)]);
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(4);
  await finger(cdp, [await center(page, 5 * 24 + 3), await center(page, 5 * 24 + 4), await center(page, 5 * 24 + 5), await center(page, 5 * 24 + 6)]);
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(7);
  expect(await page.evaluate(() => window.scrollY)).toBe(y0);

  // Anular o último traço (a barra do L) e voltar a desenhá-la.
  await expect(page.locator('#dw-undo')).toBeEnabled();
  await tap(page, '#dw-undo');
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(4);
  await finger(cdp, [await center(page, 5 * 24 + 3), await center(page, 5 * 24 + 4), await center(page, 5 * 24 + 5), await center(page, 5 * 24 + 6)]);
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(7);

  // Dois dedos: pinch para fora faz zoom e não pinta.
  const s0 = await scale(page);
  const my = box.y + box.height / 2;
  await twoFingers(cdp, { x: box.x + 150, y: my }, { x: box.x + 240, y: my }, { x: box.x + 90, y: my }, { x: box.x + 300, y: my });
  await expect.poll(() => scale(page)).toBeGreaterThan(s0 * 1.5);
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(7);
  await expect(vp).not.toHaveClass(/is-fit/);

  // Mover com zoom: um dedo desliza a mesa; nada se pinta.
  await pickTool(page, 'move');
  const x0 = await tx(page);
  await finger(cdp, [{ x: box.x + 200, y: my }, { x: box.x + 170, y: my }, { x: box.x + 140, y: my }]);
  await expect.poll(() => tx(page)).toBeLessThan(x0);
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(7);

  // Ajustar: enquadra o L e volta a ser da página.
  await tap(page, '#dw-fit');
  await expect(vp).toHaveClass(/is-fit/);
  await page.waitForTimeout(400);
  expect(await scale(page)).toBeGreaterThan(s0 * 1.5);
  // Só a janela, com a mesa à vista e sem a dica (some aos 4 s): é o que o dedo vê.
  await page.locator('.dw-board').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -20));
  await page.waitForTimeout(4200);
  await page.screenshot({ path: 'tmp/screens/draw-touch-390.png' });
});

test.describe('largo, com rato', () => {
  test.use({ viewport: { width: 1280, height: 820 }, hasTouch: false, isMobile: false, deviceScaleFactor: 1 });

  test('1280: rato pinta, roda com Ctrl faz zoom, Ctrl+Z anula', async ({ page }) => {
    await page.goto('/#calculator');
    await page.evaluate(() => localStorage.removeItem('slc.draw'));
    await page.reload();
    await page.goto('/#draw');
    await expect(page.locator('.dw-cell')).toHaveCount(288);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.dw-viewport')).not.toHaveClass(/is-coarse/);
    await expect(page.locator('[data-tool="paint"]')).toHaveAttribute('aria-pressed', 'true');

    // Um L com o rato.
    const drag = async (a: number, b: number) => {
      const p = await center(page, a);
      const q = await center(page, b);
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
      await page.mouse.move(q.x, q.y, { steps: 12 });
      await page.mouse.up();
    };
    await drag(2 * 24 + 3, 6 * 24 + 3);
    await drag(6 * 24 + 3, 6 * 24 + 8);
    await expect(page.locator('.dw-cell.is-on')).toHaveCount(10);
    await expect(page.locator('#dw-undo')).toBeEnabled();

    // Roda com Ctrl: zoom no cursor.
    const s0 = await scale(page);
    const c = await center(page, 4 * 24 + 5);
    await page.mouse.move(c.x, c.y);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -300);
    await page.keyboard.up('Control');
    await expect.poll(() => scale(page)).toBeGreaterThan(s0);
    await page.locator('#dw-fit').click();

    // Ctrl+Z com foco na mesa anula a barra horizontal e depois a vertical.
    await cell(page, 6 * 24 + 8).focus();
    await page.keyboard.press('Control+z');
    await expect(page.locator('.dw-cell.is-on')).toHaveCount(5);
    await page.keyboard.press('Control+z');
    await expect(page.locator('.dw-cell.is-on')).toHaveCount(0);
    await expect(page.locator('#dw-undo')).toBeDisabled();

    // Depois de Ajustar a mesa anima 200 ms: esperar antes de medir células.
    await page.waitForTimeout(400);
    await drag(2 * 24 + 3, 6 * 24 + 3);
    await drag(6 * 24 + 3, 6 * 24 + 8);
    await page.locator('#dw-fit').click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'tmp/screens/draw-touch-1280.png', fullPage: true });
  });
});
