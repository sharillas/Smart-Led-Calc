import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';

// Telemóvel com ecrã tátil (Pixel 5), largura 390. `defaultBrowserType` não pode ir num `test.use` de grupo.
const { defaultBrowserType, ...pixel5 } = devices['Pixel 5'];
test.use({ ...pixel5, viewport: { width: 390, height: 844 } });

const cell = (page: Page, i: number) => page.locator(`.dw-cell[data-i="${i}"]`);
type Pt = { x: number; y: number };

/** Topo da barra de separadores fixa (lida do DOM: 64 px, mais a área segura quando existe). */
async function navTop(page: Page): Promise<number> {
  const b = await page.locator('nav.tabs').boundingBox();
  if (!b) throw new Error('barra de separadores sem caixa');
  return b.y;
}

async function freshTouchDraw(page: Page): Promise<void> {
  await page.goto('/#calculator');
  await page.evaluate(() => {
    localStorage.removeItem('slc.draw');
    localStorage.setItem('slc.draw.hint', '1');
    localStorage.setItem('slc.draw.hint2', '1');
    localStorage.setItem('slc.draw.more', '1');
  });
  await page.reload();
  await page.goto('/#draw');
  await expect(page.locator('.dw-cell')).toHaveCount(288);
  await page.evaluate(() => document.fonts.ready);
}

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

/** Toque num botão de ação com retry: repete até `done()` ser verdade (a ação só pode correr uma vez, daí a condição). */
async function tapUntil(page: Page, selector: string, done: () => Promise<boolean>): Promise<void> {
  await page.waitForTimeout(800);
  await expect(async () => {
    if (!(await done())) await page.locator(selector).tap();
    expect(await done()).toBe(true);
  }).toPass({ timeout: 10000 });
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

  // Task 3b: sem scroll a mesa toda está acima da barra de separadores (64 px) e marca/porta/vista estão fechadas.
  const vp = page.locator('.dw-viewport');
  const first = await vp.boundingBox();
  if (!first) throw new Error('viewport sem caixa');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(first.y).toBeGreaterThan(0);
  expect(first.y + first.height).toBeLessThanOrEqual(await navTop(page));
  // Sem deslize horizontal da página.
  expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])).toEqual([390, 390]);
  expect(await page.locator('main').evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(true);
  await expect(page.locator('details.dw-more')).not.toHaveAttribute('open', '');
  await expect(page.locator('details.dw-more > summary')).toHaveText('Marca, controladora, porta e vista');
  await expect(page.locator('.dw-bar--compact [data-brand]')).toHaveCount(0);
  await page.screenshot({ path: 'tmp/screens/draw-touch-390-vazia.png' });

  // Abre em Mover e ajustado: um dedo sobre a mesa não pinta.
  await expect(vp).toHaveClass(/is-coarse/);
  await expect(vp).toHaveClass(/is-move/);
  await expect(vp).toHaveClass(/is-fit/);
  await expect(page.locator('[data-tool="move"]')).toHaveAttribute('aria-pressed', 'true');
  // Em toque a mesa é sempre dos gestos do motor (a página puxa-se fora dela).
  expect(await touchAction(page)).toBe('none');
  await vp.scrollIntoViewIfNeeded();
  const cdp = await page.context().newCDPSession(page);
  const box0 = await vp.boundingBox();
  if (!box0) throw new Error('viewport sem caixa');
  expect(box0.width).toBeGreaterThan(300);
  await finger(cdp, [{ x: box0.x + 60, y: box0.y + box0.height / 2 }, { x: box0.x + 200, y: box0.y + box0.height / 2 }]);
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(0);
  // Um toque simples (sem arrasto) em Mover também não pinta.
  const tc = await center(page, 4 * 24 + 12);
  await page.touchscreen.tap(tc.x, tc.y);
  await page.waitForTimeout(300);
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(0);

  // Dois dedos em Mover ajustado (o estado em que o telemóvel abre): pinch horizontal e depois vertical fazem zoom.
  const sFit = await scale(page);
  const cx0 = box0.x + box0.width / 2;
  const cy0 = box0.y + box0.height / 2;
  await twoFingers(cdp, { x: cx0 - 40, y: cy0 }, { x: cx0 + 40, y: cy0 }, { x: cx0 - 100, y: cy0 }, { x: cx0 + 100, y: cy0 });
  await expect.poll(() => scale(page)).toBeGreaterThan(sFit * 1.3);
  await tapUntil(page, '#dw-fit', async () => Math.abs((await scale(page)) - sFit) < 1e-3);
  // Mesa bem acima da barra de separadores fixa (os dedos não podem cair sobre ela).
  await page.evaluate(() => {
    const r = document.querySelector('.dw-viewport')!.getBoundingClientRect();
    window.scrollBy(0, r.top - 120);
  });
  await page.waitForTimeout(300);
  const box1 = await vp.boundingBox();
  if (!box1) throw new Error('viewport sem caixa');
  const cy1 = box1.y + box1.height / 2;
  await twoFingers(cdp, { x: cx0, y: cy1 - 25 }, { x: cx0, y: cy1 + 25 }, { x: cx0, y: cy1 - 60 }, { x: cx0, y: cy1 + 60 });
  await expect.poll(() => scale(page)).toBeGreaterThan(sFit * 1.3);
  await tapUntil(page, '#dw-fit', async () => Math.abs((await scale(page)) - sFit) < 1e-3);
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
  await tapUntil(page, '#dw-undo', async () => (await page.locator('.dw-cell.is-on').count()) === 4);
  await finger(cdp, [await center(page, 5 * 24 + 3), await center(page, 5 * 24 + 4), await center(page, 5 * 24 + 5), await center(page, 5 * 24 + 6)]);
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(7);

  // Dois dedos: pinch para fora faz zoom e não pinta.
  const s0 = await scale(page);
  const box = await vp.boundingBox(); // a página pode ter deslizado com os toques nos botões
  if (!box) throw new Error('viewport sem caixa');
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
  await tapUntil(page, '#dw-fit', async () => (await vp.getAttribute('class'))?.includes('is-fit') ?? false);
  await page.waitForTimeout(400);
  expect(await scale(page)).toBeGreaterThan(s0 * 1.5);
  // Só a janela, com a mesa à vista e sem a dica (some aos 4 s): é o que o dedo vê.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(4200);
  const last = await vp.boundingBox();
  if (!last) throw new Error('viewport sem caixa');
  expect(last.y + last.height).toBeLessThanOrEqual(await navTop(page));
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

test('telemóvel 390: Cablagem com o dedo — a barra fica na P1; o pilar acrescentado ao ecrã é cablado à mão na P3', async ({ page }) => {
  await freshTouchDraw(page);
  await pickTool(page, 'paint');
  const cdp = await page.context().newCDPSession(page);
  // Barra na linha 3 (colunas 3 a 6).
  const bar = [2 * 24 + 2, 2 * 24 + 3, 2 * 24 + 4, 2 * 24 + 5];
  await finger(cdp, await Promise.all(bar.map((i) => center(page, i))));
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(4);
  // Criar: coordenada pequena em cada tile e réguas.
  await expect(cell(page, bar[0]!)).toHaveText('C3');
  await expect(page.locator('.dw-ruler--left')).toBeVisible();

  // Cablagem: o painel de portas abre (details) e os tiles mostram porta.ordem; sem réguas.
  await pickTool(page, 'link');
  await expect(page.locator('.dw-ports-wrap.is-compact')).toBeVisible();
  await expect(page.locator('.dw-ruler--left')).toBeHidden();
  await expect(page.locator('.dw-wires .dw-wire')).toHaveCount(3);
  const path = (await cell(page, bar[0]!).textContent()) === 'P1.1' ? bar : [...bar].reverse();
  // Sem porta escolhida, arrastar a partir do início da barra fixa-a à mão na P1 (a mesma imagem).
  await page.locator('.dw-viewport').scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await finger(cdp, await Promise.all(path.map((i) => center(page, i))));
  await expect(page.locator('.dw-hint')).toContainText('ligações manuais em E1');
  await expect(page.locator('.dw-chip[data-port="0"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.dw-chip[data-port="0"]')).toHaveClass(/is-manual/);
  await expect(cell(page, path[3]!)).toHaveText(/^P1\.4/); // mesa nova em Portas: o ultimo tile leva tambem a etiqueta do backup (<- P9)

  // Criar: pilar por baixo do fim da barra (mesmo ecrã) — os 3 tiles novos ficam por ligar.
  await pickTool(page, 'paint');
  const pillar = [3 * 24 + 5, 4 * 24 + 5, 5 * 24 + 5];
  await page.locator('.dw-viewport').scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await finger(cdp, await Promise.all(pillar.map((i) => center(page, i))));
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(7);
  await pickTool(page, 'link');
  await expect(page.locator('.dw-cell.is-unlinked')).toHaveCount(3);

  // P3 e o cabo do pilar, de cima para baixo.
  await tapUntil(page, '.dw-chip[data-port="2"]', async () => (await page.locator('.dw-chip[data-port="2"]').getAttribute('aria-pressed')) === 'true');
  await page.locator('.dw-viewport').scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await finger(cdp, await Promise.all(pillar.map((i) => center(page, i))));
  await expect(page.locator('.dw-cell.is-unlinked')).toHaveCount(0);
  await expect(cell(page, pillar[0]!)).toHaveText('P3.1');
  await expect(cell(page, pillar[0]!)).toHaveClass(/is-start/);
  await expect(cell(page, pillar[2]!)).toHaveText(/^P3\.3/);
  await expect(page.locator('.dw-chip[data-port="2"]')).toHaveText('P3 · 19 %');
  // Com Portas as backups ficam fixas na metade superior (P9 ← P1, P10 ← P3); a P2 continua livre.
  await expect(page.locator('.dw-chip[data-port="1"]')).toHaveClass(/is-free/);
  await expect(page.locator('.dw-chip[data-port="8"]')).toHaveText('P9 ← P1');
  await expect(page.locator('.dw-chip[data-port="8"]')).toHaveClass(/is-backup/);
  await expect(page.locator('.dw-chip[data-port="9"]')).toHaveText('P10 ← P3');
  await expect(page.locator('.dw-ports [role="tab"]')).toHaveText(['Ctrl 1 · 4/16 portas']);
  await expect(page.locator('.dw-wires .dw-wire')).toHaveCount(5);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'tmp/screens/draw-cablagem-touch-390.png', fullPage: true });
});

test.describe('Safari com a barra de URL (390×664)', () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test('a mesa e a linha de resumo ficam acima da barra de separadores; o painel «Marca» ocupa a largura toda', async ({ page }) => {
    await freshTouchDraw(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    const vp = await page.locator('.dw-viewport').boundingBox();
    const hint = await page.locator('.dw-hint').boundingBox();
    const top = await navTop(page);
    if (!vp || !hint) throw new Error('sem caixa');
    expect(vp.y + vp.height).toBeLessThanOrEqual(top);
    expect(hint.y + hint.height).toBeLessThanOrEqual(top);

    const board = await page.locator('.dw-board').boundingBox();
    const more = await page.locator('details.dw-more').boundingBox();
    if (!board || !more) throw new Error('sem caixa');
    expect(Math.abs(more.width - board.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(more.x - board.x)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: 'tmp/screens/draw-touch-390x664.png' });
  });

  test('Cablagem: a faixa das portas (≤ 112 px) não empurra a mesa nem o resumo para baixo da barra de separadores', async ({ page }) => {
    await page.goto('/#calculator');
    await page.evaluate(() => {
      localStorage.setItem('slc.draw.hint', '1');
      localStorage.setItem('slc.draw.hint2', '1');
      localStorage.removeItem('slc.draw.more');
      const cells: number[] = [];
      for (let r = 2; r < 5; r++) for (let c = 2; c < 10; c++) cells.push(r * 24 + c);
      const bottom = Array.from({ length: 8 }, (_, k) => 4 * 24 + 2 + k);
      localStorage.setItem(
        'slc.draw',
        JSON.stringify({ layout: { cols: 24, rows: 12, cells, maxPort: 16, pack: 'h', manual: [bottom], manualPorts: [2] }, brandId: 'reto', tool: 'link', view: 'sinal', name: '' }),
      );
    });
    await page.reload();
    await page.goto('/#draw');
    await expect(page.locator('.dw-cell.is-on')).toHaveCount(24);
    await page.evaluate(() => document.fonts.ready);
    await pickTool(page, 'link');
    const strip = page.locator('.dw-ports-wrap.is-compact');
    await expect(strip).toBeVisible();
    await expect(strip.locator('[data-ctrl]')).toHaveCount(0);
    // Escolher a Cablagem desce a página só o necessário: a faixa fica visível e a mesa e o resumo acima da navegação.
    await page.waitForTimeout(300);
    await tapUntil(page, '.dw-chip[data-port="4"]', async () => (await page.locator('.dw-chip[data-port="4"]').getAttribute('aria-pressed')) === 'true');
    const sb = await strip.boundingBox();
    const vp = await page.locator('.dw-viewport').boundingBox();
    const hint = await page.locator('.dw-hint').boundingBox();
    const top = await navTop(page);
    if (!sb || !vp || !hint) throw new Error('sem caixa');
    expect(sb.y).toBeGreaterThanOrEqual(0);
    expect(sb.height).toBeLessThanOrEqual(112);
    expect(vp.y + vp.height).toBeLessThanOrEqual(top);
    expect(hint.y + hint.height).toBeLessThanOrEqual(top);
    await expect(page.locator('.dw-wires .dw-wire')).toHaveCount(7);
    await page.screenshot({ path: 'tmp/screens/draw-cablagem-390.png' });
  });
});

test('telemóvel 390: faixa das portas por cima da mesa; Controladora e Redundância dentro do details; R5 dá 8 chips', async ({ page }) => {
  await freshTouchDraw(page);
  await pickTool(page, 'paint');
  const cdp = await page.context().newCDPSession(page);
  await finger(cdp, await Promise.all([2 * 24 + 2, 2 * 24 + 3, 2 * 24 + 4].map((i) => center(page, i))));
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(3);
  await pickTool(page, 'link');
  const strip = page.locator('.dw-ports-wrap.is-compact');
  await expect(strip).toBeVisible();
  const sb = await strip.boundingBox();
  const vp = await page.locator('.dw-viewport').boundingBox();
  if (!sb || !vp) throw new Error('sem caixa');
  // Faixa (separadores + chips + Repor) acima da mesa; sem os segmentados dentro dela.
  expect(sb.y + sb.height).toBeLessThanOrEqual(vp.y + 1);
  await expect(strip.locator('[data-ctrl], [data-red]')).toHaveCount(0);
  await expect(strip.locator('.dw-ports [role="tab"]')).toHaveCount(1);
  await expect(strip.locator('#dw-link-reset')).toBeVisible();
  // Controladora e Redundância vivem no details inferior.
  const more = page.locator('details.dw-more');
  await expect(more.locator('[data-ctrl]')).toHaveCount(3);
  await expect(more.locator('[data-red]')).toHaveCount(3);
  await page.locator('[data-ctrl="r5"]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await expect(page.locator('[data-ctrl="r5"]')).toBeVisible();
  await tapUntil(page, '[data-ctrl="r5"]', async () => (await page.locator('[data-ctrl="r5"]').getAttribute('aria-pressed')) === 'true');
  await expect(page.locator('.dw-chip')).toHaveCount(8);
  await expect(strip.locator('.dw-chip')).toHaveCount(8);
});
