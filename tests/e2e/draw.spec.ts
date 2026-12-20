import { expect, test, type Page } from '@playwright/test';

const cell = (page: Page, i: number) => page.locator(`.dw-cell[data-i="${i}"]`);
const idx = (row: number, col: number) => row * 24 + col;

async function center(page: Page, i: number): Promise<{ x: number; y: number }> {
  const loc = cell(page, i);
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  if (!b) throw new Error(`célula ${i} sem caixa`);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Arrasto real com o rato entre duas células (passa por todas as do caminho). */
async function drag(page: Page, from: number, to: number): Promise<void> {
  const a = await center(page, from);
  const b = await center(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 16 });
  await page.mouse.up();
}

async function freshDraw(page: Page): Promise<void> {
  // Fora do Draw (ao sair, o Draw gravaria o rascunho dele por cima).
  await page.goto('/#calculator');
  await page.evaluate(() => {
    localStorage.removeItem('slc.draw');
    // A 390 marca/porta/vista vivem num <details> (fechado por defeito): abre-o para os testes que as usam.
    localStorage.setItem('slc.draw.more', '1');
  });
  await page.reload();
  await page.goto('/#draw');
  await expect(page.locator('.dw-cell')).toHaveCount(288);
  await page.evaluate(() => document.fonts.ready);
}

const SIZES = [
  { name: '1280', width: 1280, height: 820 },
  { name: '390', width: 390, height: 844 },
];

for (const s of SIZES) {
  test(`pintar por arrasto, trocar vistas e recarregar (${s.width}×${s.height})`, async ({ page }) => {
    await page.setViewportSize({ width: s.width, height: s.height });
    await freshDraw(page);
    await expect(page.locator('.dw-hint')).toHaveText('Mesa vazia — escolhe Criar e clica nos quadrados.');
    await expect(page.locator('#dw-send')).toBeDisabled();

    // Retângulo 8 × 4: uma passagem por linha.
    for (let r = 2; r < 6; r++) await drag(page, idx(r, 2), idx(r, 9));
    await expect(page.locator('.dw-cell.is-on')).toHaveCount(32);
    await expect(page.locator('.dw-hint')).toHaveText(
      '1 ecrã · 2 circuitos · 1× NovaStar MCTRL 4K · cada ecrã é um conjunto de tiles ligados entre si',
    );
    await expect(page.locator('#dw-send')).toBeEnabled();
    // 2.2: em Criar o tile mostra a coordenada (C6) e as réguas aparecem; o 1.º tile do circuito tem o anel no Sinal.
    await expect(cell(page, idx(5, 2))).toHaveText('C6');
    await expect(page.locator('.dw-viewport')).toHaveClass(/is-create/);
    await expect(page.locator('.dw-ruler--top')).toBeVisible();
    await expect(cell(page, idx(5, 2))).toHaveAttribute('aria-label', 'Tile pintado · coluna 3 linha 6 · circuito 1 · P1.1 · início');

    await page.locator('[data-view="power"]').click();
    await expect(cell(page, idx(2, 2))).toHaveText('L1');
    await page.locator('[data-view="plano"]').click();
    await expect(page.locator('.dw-legend')).toHaveText('branco = tile em stock · vermelho = acima do stock');
    await page.locator('[data-brand="uni"]').click();
    await page.locator('[data-step="max-"]').click();
    await page.locator('#dw-name').fill('IAPMEI Batalha 2026');

    // Apagar por arrasto.
    await page.locator('[data-tool="erase"]').click();
    await drag(page, idx(2, 9), idx(5, 9));
    await expect(page.locator('.dw-cell.is-on')).toHaveCount(28);

    // Recarregar a meio: tudo volta igual (Review Focus 3).
    await page.waitForTimeout(300);
    await page.reload();
    await expect(page.locator('.dw-cell.is-on')).toHaveCount(28);
    await expect(page.locator('[data-view="plano"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-brand="uni"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-tool="erase"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#dw-maxport')).toHaveText('15');
    await expect(page.locator('#dw-name')).toHaveValue('IAPMEI Batalha 2026');

    // Limpar mesa com confirmação.
    await page.locator('#dw-clear').click();
    await expect(page.locator('.sheet__title')).toHaveText('Limpar a mesa?');
    await expect(page.locator('.sheet__text')).toHaveText('Os 28 tiles pintados são apagados.');
    await page.locator('#dw-clear-go').click();
    await expect(page.locator('.dw-cell.is-on')).toHaveCount(0);

    if (s.width < 900) {
      // Telemóvel: a mesa cabe no viewport (zoom/pan por transform) e a página não ganha scroll horizontal.
      const vp = await page.locator('.dw-viewport').boundingBox();
      expect(vp?.width).toBeLessThanOrEqual(s.width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(s.width);
    }
  });
}

test('dois ecrãs e uma ponte → um ecrã (Review Focus 1)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await freshDraw(page);
  // Duas colunas de 4 tiles separadas por uma coluna vazia.
  await drag(page, idx(3, 2), idx(6, 2));
  await drag(page, idx(3, 4), idx(6, 4));
  await expect(page.locator('.dw-hint')).toHaveText(/^2 ecrãs · 2 circuitos ·/);
  // Ponte: um clique no meio junta-os num só ecrã (E2 desaparece).
  await cell(page, idx(6, 3)).click();
  // U (3 × 4): a serpentina sobe a 1.ª coluna e o tile seguinte (fundo da do meio) não é vizinho → 2 circuitos.
  await expect(page.locator('.dw-hint')).toHaveText(/^1 ecrã · 2 circuitos ·/);
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(9);
  // Tile só na diagonal: ecrã à parte.
  await cell(page, idx(7, 5)).click();
  await expect(page.locator('.dw-hint')).toHaveText(/^2 ecrãs ·/);
});

/** Forma do artboard (L + pilar) gravada como rascunho, para as capturas. */
const ARTBOARD: number[] = (() => {
  const on: number[] = [];
  for (let r = 2; r < 5; r++) for (let c = 2; c < 14; c++) on.push(r * 24 + c);
  for (let r = 5; r < 11; r++) for (let c = 2; c < 6; c++) on.push(r * 24 + c);
  for (let r = 3; r < 11; r++) for (let c = 18; c < 20; c++) on.push(r * 24 + c);
  return on.sort((a, b) => a - b);
})();

/** Rascunho semeado no `localStorage` (o mesmo formato que o Draw grava). */
async function seed(page: Page, view: string, cells: number[] = ARTBOARD, brandId = 'reto'): Promise<void> {
  // Fora do Draw: ao sair, o Draw grava o rascunho dele (pagehide) e apagaria o que se semeia aqui.
  await page.goto('/#calculator');
  await page.evaluate(
    ([c, v, b]) =>
      localStorage.setItem(
        'slc.draw',
        JSON.stringify({ layout: { cols: 24, rows: 12, cells: c, maxPort: 16, pack: 'h' }, brandId: b, tool: 'paint', view: v, name: '' }),
      ),
    [cells, view, brandId] as const,
  );
  await page.reload();
  await page.goto('/#draw');
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(cells.length);
  await page.evaluate(() => document.fonts.ready);
}

test('capturas 1280 (Plano e Sinal) e 390', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await seed(page, 'plano');
  await expect(page.locator('.dw-hint')).toContainText('2 ecrãs ·');
  // Células quadradas.
  const box = await cell(page, 0).boundingBox();
  expect(box && Math.abs(box.width - box.height)).toBeLessThan(1);
  await page.screenshot({ path: 'tmp/screens/draw-1280.png' });
  await page.locator('[data-view="sinal"]').click();
  await page.mouse.move(0, 0);
  await page.screenshot({ path: 'tmp/screens/draw-sinal-1280.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(100);
  await page.locator('.dw-board').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tmp/screens/draw-390.png', fullPage: true });
});

test('painel: totais, pixel map (H/V, cópia) e ecrãs detetados', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 1280, height: 820 });
  await seed(page, 'sinal');
  const panel = page.locator('aside.dw-panel');
  await expect(panel.locator('#dw-tt')).toHaveText('76');
  await expect(panel.locator('#dw-screens')).toHaveText('2 ecrã(s)');
  await expect(panel.locator('#dw-kg')).toHaveText('684 kg');
  await expect(panel.locator('#dw-stock')).toHaveText('stock 440 ✓');
  await expect(panel.locator('#dw-canvas')).toHaveText('2688 × 1728 px');
  await expect(panel.locator('.dw-pm__row')).toHaveText(['E1 · 60 tilesx 0 · y 0 · 2304 × 1728 px', 'E2 · 16 tilesx 2304 · y 0 · 384 × 1536 px']);
  await expect(panel.locator('.dw-scr__row')).toHaveCount(2);
  // L: o salto da coluna 4 para a 5 fecha um circuito → 5 circuitos (16+16+4 | 16+8).
  await expect(panel.locator('.dw-scr__row').first()).toContainText('60 tiles · 5 circ. · 6,0 × 4,5 m');
  await expect(panel.locator('.pm__q.is-on')).toHaveCount(76);
  // Pré-visualização com quadrados (sem deformar) e dentro do cartão.
  const pm = await panel.locator('.pm').boundingBox();
  const q0 = await panel.locator('.pm__q').first().boundingBox();
  expect(pm && pm.height).toBeLessThanOrEqual(152);
  expect(q0 && Math.abs(q0.width - q0.height)).toBeLessThan(1);
  const copy = panel.locator('#dw-copy');
  await expect(copy).toBeEnabled();
  await copy.click();
  await expect(page.locator('.toast__msg')).toHaveText('Pixel map copiado');
  // A área de transferência do Windows guarda \r\n; o texto escrito é com \n (ver o teste unitário).
  expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n')).toBe(
    [
      'Smart Led Calc · pixel map (Horizontal) · canvas 2688 × 1728 px',
      'E1 · x 0 · y 0 · 2304 × 1728 px · 12 × 9 tiles · 60 tiles',
      'E2 · x 2304 · y 0 · 384 × 1536 px · 2 × 8 tiles · 16 tiles',
    ].join('\n'),
  );
  await page.mouse.move(0, 0);
  await page.screenshot({ path: 'tmp/screens/draw-panel-1280.png', fullPage: true });
  await panel.locator('[data-pack="v"]').click();
  await expect(panel.locator('#dw-canvas')).toHaveText('2304 × 3264 px');
  await expect(panel.locator('[data-pack="v"]')).toHaveAttribute('aria-pressed', 'true');
  // O pack fica no rascunho.
  await page.waitForTimeout(300);
  await page.reload();
  await expect(page.locator('#dw-canvas')).toHaveText('2304 × 3264 px');
  // Mesa vazia: cópia desativada e frase de começo.
  await page.locator('#dw-clear').click();
  await page.locator('#dw-clear-go').click();
  await expect(page.locator('#dw-copy')).toBeDisabled();
  await expect(page.locator('#dw-clear')).toBeDisabled();
  await expect(page.locator('.dw-scr__empty')).toHaveText('Pinta tiles na mesa para começar.');
  await expect(page.locator('#dw-plug-main')).toHaveText('—');
});

test('mesa cheia com Unillumin: faltam 208, vermelho a partir do 81.º tile, ficha sem sobreposição (Review Focus 5)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await seed(page, 'plano', Array.from({ length: 288 }, (_, i) => i), 'uni');
  await expect(page.locator('[data-brand="uni"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#dw-tt')).toHaveText('288');
  await expect(page.locator('#dw-stock')).toHaveText('faltam 208');
  await expect(page.locator('#dw-plug')).toHaveClass(/box--err/);
  // Ordem de cablagem: coluna a coluna em serpentina; 6 colunas (72) + 8 tiles da coluna 7, de baixo para cima.
  await expect(page.locator('.dw-cell.is-over')).toHaveCount(208);
  await expect(cell(page, idx(4, 6))).not.toHaveClass(/is-over/);
  await expect(cell(page, idx(3, 6))).toHaveClass(/is-over/);
  await expect(cell(page, idx(0, 5))).not.toHaveClass(/is-over/);
  await expect(cell(page, idx(11, 7))).toHaveClass(/is-over/);

  /** Texto da ficha e stock não se sobrepõem e ficam dentro da caixa. */
  const noOverlap = async (): Promise<void> => {
    const box = (await page.locator('#dw-plug').boundingBox())!;
    const txt = (await page.locator('#dw-plug .box__txt').boundingBox())!;
    const sub = (await page.locator('#dw-plug-sub').boundingBox())!;
    const stock = (await page.locator('#dw-stock').boundingBox())!;
    expect(Math.max(txt.x + txt.width, sub.x + sub.width)).toBeLessThanOrEqual(stock.x + 0.5);
    expect(stock.x + stock.width).toBeLessThanOrEqual(box.x + box.width);
    const sw = await page.locator('#dw-plug-sub').evaluate((n) => n.scrollWidth - n.clientWidth);
    expect(sw).toBeLessThanOrEqual(0);
  };
  await noOverlap();
  await page.mouse.move(0, 0);
  await page.screenshot({ path: 'tmp/screens/draw-full-unillumin-1280.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(100);
  await noOverlap();
  await page.screenshot({ path: 'tmp/screens/draw-full-unillumin-390.png', fullPage: true });
});

// CSP real: build de produção (vite preview, com o <meta> da CSP).
test.describe('CSP (build de produção)', () => {
  test.use({ baseURL: 'http://localhost:4173', serviceWorkers: 'allow' });

  test('Draw sem violações de CSP', async ({ page }) => {
    const messages: string[] = [];
    page.on('console', (m) => messages.push(`[${m.type()}] ${m.text()}`));
    page.on('pageerror', (e) => messages.push(`[pageerror] ${e.message}`));
    await page.setViewportSize({ width: 1280, height: 820 });
    await freshDraw(page);
    await drag(page, idx(2, 2), idx(2, 9));
    await drag(page, idx(3, 2), idx(3, 9));
    for (const v of ['plano', 'power', 'sinal']) await page.locator(`[data-view="${v}"]`).click();
    await page.locator('[data-brand="omega"]').click();
    await page.locator('[data-pack="v"]').click();
    await expect(page.locator('.pm__scr')).toHaveCount(1);
    await page.locator('#dw-clear').click();
    await page.locator('#dw-clear-go').click();
    await expect(page.locator('.dw-cell.is-on')).toHaveCount(0);
    const bad = messages.filter((m) => /Content Security Policy|Refused to/i.test(m));
    expect(bad).toEqual([]);
  });
});

test('Enviar para o Setup → Abrir no Draw → apagar 4 tiles → Atualizar no Setup', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await seed(page, 'sinal');
  await page.locator('#dw-name').fill('IAPMEI Batalha 2026');
  await expect(page.locator('#dw-send')).toHaveText('Enviar para o Setup');
  await page.locator('#dw-send').click();
  await expect(page.locator('.sheet__title')).toHaveText('Enviar para o Setup');
  await expect(page.locator('#sd-summary')).toHaveText(/^2 ecrãs · 76 tiles · /);
  await expect(page.locator('#sd-name')).toHaveValue('IAPMEI Batalha 2026');
  await page.locator('#sd-client').fill('IAPMEI');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'tmp/screens/draw-send-1280.png' });
  await page.locator('#sd-go').click();

  // Setup: o projeto com os 76 tiles reais na picking list.
  await expect(page).toHaveURL(/#setup\/[0-9a-f-]{36}$/);
  const id = decodeURIComponent(new URL(page.url()).hash.slice('#setup/'.length));
  await expect(page.getByText('Projeto criado')).toBeVisible();
  const tiles = page.locator('.item[data-key="scr:tiles"]');
  await expect(tiles.locator('.item__name')).toHaveText('Tiles 500×500mm');
  await expect(tiles.locator('.item__qty')).toHaveText('76 un');
  await expect(page.locator('.pl-meta')).toContainText('76 tiles · forma livre');
  await expect(page.locator(`.pcard[data-id="${id}"] .pcard__note`)).toHaveText('criado no Draw');
  // Separar os tiles e as caixas (✓).
  await tiles.locator('[data-act="done"]').click();
  await expect(tiles).toHaveAttribute('data-status', 'done');
  const caixas = page.locator('.item[data-key="scr:caixas"]');
  await caixas.locator('[data-act="done"]').click();
  await expect(caixas).toHaveAttribute('data-status', 'done');
  await expect(page.locator('#pl-draw')).toBeVisible();
  await page.mouse.move(0, 0);
  await page.screenshot({ path: 'tmp/screens/setup-draw-project-1280.png' });

  // Abrir no Draw: a mesa volta igual, em modo "a editar".
  await page.locator('#pl-draw').click();
  await expect(page).toHaveURL(new RegExp(`#draw/${id}$`));
  await expect(page.locator('#dw-editing')).toHaveText('Projeto IAPMEI Batalha 2026 · a editar');
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(76);
  const painted = await page.locator('.dw-cell.is-on').evaluateAll((ns) => ns.map((n) => Number((n as HTMLElement).dataset.i)));
  expect(painted.sort((a, b) => a - b)).toEqual(ARTBOARD);
  await expect(page.locator('#dw-send')).toHaveText('Atualizar no Setup');
  await page.screenshot({ path: 'tmp/screens/draw-editing-1280.png' });

  // Apagar 4 tiles (fim do braço do L) e atualizar.
  await page.locator('[data-tool="erase"]').click();
  for (const i of [idx(2, 13), idx(3, 13), idx(4, 13), idx(2, 12)]) await cell(page, i).click();
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(72);
  await page.locator('#dw-send').click();
  await expect(page.locator('.sheet__title')).toHaveText('Atualizar no Setup');
  await expect(page.locator('#sd-go')).toHaveText('Atualizar projeto');
  await page.locator('#sd-go').click();
  await expect(page).toHaveURL(new RegExp(`#setup/${id}$`));
  await expect(page.getByText('Projeto atualizado')).toBeVisible();
  await expect(tiles.locator('.item__qty')).toHaveText('72 un');
  await expect(tiles).toHaveAttribute('data-status', 'todo');
  await expect(tiles.locator('.item__changed')).toHaveText('quantidade alterada');
  // A mesa continua no Draw (o rascunho fica depois de atualizar).
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('slc.draw') ?? '{}').layout?.cells?.length)).toBe(72);
  // `#draw` sem id: o rascunho repõe o projeto em edição.
  await page.goto('/#draw');
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(72);
  await expect(page.locator('#dw-editing')).toHaveText('Projeto IAPMEI Batalha 2026 · a editar');
  await expect(page.locator('#dw-send')).toHaveText('Atualizar no Setup');
  await page.reload();
  await expect(page.locator('#dw-editing')).toHaveText('Projeto IAPMEI Batalha 2026 · a editar');
  await expect(page.locator('#dw-send')).toHaveText('Atualizar no Setup');
  await page.goto(`/#setup/${id}`);
  await expect(tiles.locator('.item__qty')).toHaveText('72 un');

  // Telemóvel: "Abrir no Draw" no fim da lista, alvo de 44 px.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.locator('.pl-title')).toHaveText('IAPMEI Batalha 2026');
  await expect(page.locator('#pl-draw')).toBeHidden();
  const foot = page.locator('#pl-draw-foot');
  await expect(foot).toBeVisible();
  expect((await foot.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'tmp/screens/setup-draw-project-390.png', fullPage: true });
  await foot.click();
  await expect(page).toHaveURL(new RegExp(`#draw/${id}$`));
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(72);
  await expect(page.locator('.sheet__title')).toHaveCount(0);
});

test('projeto do Draw no Setup: Plano/Sinal/Power e PDF com a forma real (Review Focus 4)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await seed(page, 'sinal');
  await page.locator('#dw-name').fill('Palco em L');
  await page.locator('#dw-send').click();
  await page.locator('#sd-go').click();
  await expect(page).toHaveURL(/#setup\/[0-9a-f-]{36}$/);
  await expect(page.locator('.item[data-key="scr:tiles"] .item__rule')).toHaveText('60 + 16 tiles (forma livre)');

  // Plano: só os tiles reais do L + caixa a tracejado; o pilar (cheio) é um retângulo.
  await page.locator('#pl-tab-plano').click();
  const plano = page.locator('#pl-panel-plano');
  await expect(plano.locator('rect.tile[data-screen="0"]')).toHaveCount(60);
  await expect(plano.locator('rect.bbox')).toHaveCount(1);
  await expect(plano.locator('rect.scr')).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tmp/screens/setup-draw-plano-1280.png' });

  // Sinal: 76 tiles (não 108 + 16), 6 circuitos (o salto do L fecha um circuito).
  await page.locator('#pl-tab-sinal').click();
  const sinal = page.locator('#pl-panel-sinal');
  await expect(sinal.locator('rect.tile')).toHaveCount(76);
  await expect(sinal.locator('.mk--start')).toHaveCount(6);

  // Power: fases 0,0,1,1,2 no E1 e 2 no E2.
  await page.locator('#pl-tab-power').click();
  const power = page.locator('#pl-panel-power');
  await expect(power.locator('rect.tile')).toHaveCount(76);
  const phases = await power.locator('rect.tile').evaluateAll((ns) => {
    const m: Record<string, string> = {};
    for (const n of ns) m[n.getAttribute('data-circuit')!] = n.getAttribute('data-phase')!;
    return [0, 1, 2, 3, 4, 5].map((c) => m[String(c)]);
  });
  expect(phases).toEqual(['0', '0', '1', '1', '2', '2']);

  // PDF pela interface.
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.locator('#pl-pdf').click()]);
  expect(pdf.suggestedFilename()).toBe('Smart-Led-Calc_Project_palco-em-l.pdf');
  await pdf.saveAs('tmp/pdf/project-draw.pdf');
  await expect(page.getByText('PDF gerado')).toBeVisible();

  // Telemóvel: Sinal a 390.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#pl-tab-sinal').click();
  await expect(page.locator('#pl-panel-sinal rect.tile')).toHaveCount(76);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.locator('#pl-panel-sinal .plan2d').scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tmp/screens/setup-draw-sinal-390.png' });
});

// ---- Ferramenta Cablagem (2.2; id `link`, era o Ligar)
for (const s of SIZES) {
  test(`Cablagem: porta escolhida, cabo arrastado tile a tile, setas, % por porta, recarregar e repor automático (${s.width}×${s.height})`, async ({ page }) => {
    await page.setViewportSize({ width: s.width, height: s.height });
    // 8 × 3 tiles (linhas 3–5, colunas 3–10); a linha de baixo já cablada à mão na P3 (porta global 2).
    const cells: number[] = [];
    for (let r = 2; r < 5; r++) for (let c = 2; c < 10; c++) cells.push(idx(r, c));
    const bottom = Array.from({ length: 8 }, (_, k) => idx(4, 2 + k));
    await page.goto('/#calculator');
    await page.evaluate(
      ([c, m]) => {
        localStorage.setItem('slc.draw.more', '1');
        localStorage.setItem('slc.draw.hint2', '1');
        localStorage.setItem(
          'slc.draw',
          JSON.stringify({ layout: { cols: 24, rows: 12, cells: c, maxPort: 16, pack: 'h', manual: [m], manualPorts: [2], redundancy: 'none' }, brandId: 'reto', tool: 'paint', view: 'plano', name: '' }),
        );
      },
      [cells, bottom] as const,
    );
    await page.reload();
    await page.goto('/#draw');
    await expect(page.locator('.dw-cell.is-on')).toHaveCount(24);
    await page.evaluate(() => document.fonts.ready);

    // Painel de portas só em Cablagem; escolher Cablagem no Plano passa a Sinal.
    await expect(page.locator('.dw-ports')).toBeHidden();
    await page.locator('[data-tool="link"]').click();
    await expect(page.locator('[data-view="sinal"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.dw-ports')).toBeVisible();
    await expect(page.locator('.dw-bar__row--link')).toHaveCount(0);
    await expect(page.locator('[data-ctrl="mctrl4k"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.dw-ports [role="tab"]')).toHaveText(['Ctrl 1 · 1/16 portas']);
    await expect(page.locator('.dw-chip')).toHaveCount(16);
    await expect(page.locator('.dw-chip[data-port="2"]')).toHaveText('P3 · 50 %');
    await expect(cell(page, idx(4, 2))).toHaveText('P3.1');
    await expect(cell(page, idx(4, 9))).toHaveText('P3.8');
    await expect(page.locator('.dw-cell.is-unlinked')).toHaveCount(16);

    // P5: o cabo da linha do meio, da direita para a esquerda.
    await page.locator('.dw-chip[data-port="4"]').click();
    await expect(page.locator('.dw-chip[data-port="4"]')).toHaveAttribute('aria-pressed', 'true');
    await drag(page, idx(3, 9), idx(3, 2));
    await expect(page.locator('.dw-chip[data-port="4"]')).toHaveText('P5 · 50 %');
    await expect(page.locator('.dw-chip[data-port="4"]')).toHaveClass(/is-manual/);
    await expect(page.locator('.dw-chip[data-port="0"]')).toHaveClass(/is-free/);
    await expect(page.locator('.dw-ports [role="tab"]')).toHaveText(['Ctrl 1 · 2/16 portas']);
    await expect(cell(page, idx(3, 9))).toHaveText('P5.1');
    await expect(cell(page, idx(3, 9))).toHaveClass(/is-start/);
    await expect(cell(page, idx(3, 2))).toHaveText('P5.8');
    await expect(page.locator('.dw-wires .dw-wire')).toHaveCount(14);
    await expect(page.locator('.dw-cell.is-unlinked')).toHaveCount(8);
    await expect(page.locator('.dw-hint .is-warn')).toHaveText(' · 8 tiles por ligar');
    await expect(page.locator('#dw-ports')).toHaveText('2 / 16');
    await expect(page.locator('#dw-send')).toBeEnabled();
    // Cabeça da seta: 0,38 célula × 18 px × escala atual ≥ 6 px.
    const s0 = Number(await page.locator('.dw-table').evaluate((n) => (n as HTMLElement).style.getPropertyValue('--dw-s')));
    expect(0.38 * 18 * s0).toBeGreaterThanOrEqual(6);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(300);
    await page.screenshot({ path: s.width === 390 ? 'tmp/screens/draw-cablagem-390x844.png' : 'tmp/screens/draw-cablagem-1280.png', fullPage: true });

    // Rótulo "em pequeno": cabe na célula e, ampliado, não passa de ~30 % da altura do tile.
    const fits = async (i: number) =>
      cell(page, i).evaluate((c) => {
        const cb = c.getBoundingClientRect();
        const lb = c.querySelector('.dw-cell__n')!.getBoundingClientRect();
        return { h: lb.height / cb.height, inside: lb.right <= cb.right + 0.5 && lb.left >= cb.left };
      });
    const big = await fits(idx(3, 2));
    expect(big.inside).toBe(true);
    if (s0 >= 2) expect(big.h).toBeLessThanOrEqual(0.36);
    // Zoom mínimo (mesa inteira): a cabeça da seta continua ≥ 7 px e o rótulo cabe na célula.
    for (let k = 0; k < 4; k++) await page.locator('#dw-zoom-out').click();
    await page.waitForTimeout(300);
    const sMin = Number(await page.locator('.dw-table').evaluate((n) => (n as HTMLElement).style.getPropertyValue('--dw-s')));
    const head = Number(await page.locator('.dw-wires marker').first().getAttribute('markerWidth'));
    expect(head * 18 * sMin).toBeGreaterThanOrEqual(7);
    expect((await fits(idx(3, 2))).inside).toBe(true);
    await page.screenshot({ path: `tmp/screens/draw-cablagem-${s.width}-min.png`, fullPage: true });
    // Pior caso de largura (o CSS de `is-l4/5/6` com 9 px de letra): todos cabem na célula.
    for (const [txt, k] of [['P20.16', 'is-l6'], ['P12.1', 'is-l5'], ['P1.12', 'is-l5'], ['P8.8', 'is-l4']] as const) {
      const ok = await cell(page, idx(3, 3)).evaluate(
        (c, [t, kk]) => {
          const n = c.querySelector('.dw-cell__n') as HTMLElement;
          const keep = [n.textContent, n.className];
          n.textContent = t;
          n.className = `dw-cell__n dw-cell__n--small ${kk}`;
          const inside = n.getBoundingClientRect().right <= c.getBoundingClientRect().right + 0.5;
          [n.textContent, n.className] = keep as [string, string];
          return inside;
        },
        [txt, k] as const,
      );
      expect(ok, txt).toBe(true);
    }
    await page.locator('#dw-fit').click();

    // Redundância "Portas": as backups ficam fixas na metade superior (P9, P10…, uma por main, pela ordem das portas)
    // e o último tile da cadeia mostra a etiqueta.
    await page.locator('[data-red="ports"]').click();
    await expect(page.locator('.dw-chip[data-port="8"]')).toHaveText('P9 ← P3');
    await expect(page.locator('.dw-chip[data-port="8"]')).toBeDisabled();
    await expect(page.locator('.dw-chip[data-port="9"]')).toHaveText('P10 ← P5');
    await expect(page.locator('.dw-chip[data-port="0"]')).toHaveClass(/is-free/);
    await expect(cell(page, idx(4, 9)).locator('.dw-cell__bk')).toHaveText('← P9');
    await expect(cell(page, idx(3, 2)).locator('.dw-cell__bk')).toHaveText('← P10');
    await page.locator('[data-red="none"]').click();
    await expect(page.locator('.dw-cell__bk:visible')).toHaveCount(0);

    // O desenho manual sobrevive ao recarregar (rascunho).
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await page.reload();
    await expect(page.locator('.dw-cell')).toHaveCount(288);
    await expect(page.locator('.dw-cell.is-unlinked')).toHaveCount(8);
    await expect(cell(page, idx(3, 9))).toHaveText('P5.1');

    // Repor automático (no painel de portas): folha de confirmação.
    await page.locator('#dw-link-reset').click();
    await expect(page.locator('.sheet__title')).toHaveText('Repor as ligações automáticas?');
    await page.locator('#dw-reset-go').click();
    await expect(page.locator('.dw-cell.is-unlinked')).toHaveCount(0);
    await expect(page.locator('#dw-link-reset')).toBeDisabled();
    await expect(page.locator('.dw-hint')).not.toContainText('ligações manuais');
  });
}

// ---- Barra de ferramentas numa linha (≥ 1200 px), com Criar e com Cablagem
for (const w of [1200, 1280]) {
  test(`barra: ferramentas, marca, tiles por porta e vista numa só linha a ${w} (Criar e Cablagem), sem separador solto`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 820 });
    await freshDraw(page);
    const tops = async () => {
      const sel = ['[aria-label="Ferramenta"]', '[aria-label="Vista"]', '#dw-maxport', '[aria-labelledby="dw-brand-lbl"]'];
      const out: number[] = [];
      for (const s of sel) out.push(Math.round((await page.locator(s).first().boundingBox())!.y));
      return out;
    };
    const sameLine = (t: number[]) => Math.max(...t) - Math.min(...t) <= 12;
    expect(sameLine(await tops())).toBe(true);
    await page.locator('.dw-bar').screenshot({ path: `tmp/screens/draw-bar-${w}-pintar.png` });
    await page.locator('[data-tool="link"]').click();
    expect(sameLine(await tops())).toBe(true);
    // Nenhum separador visível é o último filho visível da barra.
    const lastVisibleIsSep = await page.evaluate(() => {
      const kids = [...document.querySelector('.dw-bar')!.children].filter((c) => (c as HTMLElement).offsetParent !== null);
      return kids[kids.length - 1]?.classList.contains('dw-bar__sep') ?? false;
    });
    expect(lastVisibleIsSep).toBe(false);
    await page.locator('.dw-bar').screenshot({ path: `tmp/screens/draw-bar-${w}.png` });
    if (w === 1280) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: 'tmp/screens/draw-bar-390.png' });
    }
  });
}

// ---- 2.2: Cablagem completa (controladora, porta, arrasto, backups, Enviar → Setup) e Criar vs Cablagem ----
for (const s of SIZES) {
  test(`Cablagem: pilar 2×8 + bloco 4×2, MCTRL R5, P3 com 4 tiles, backups, Enviar → Setup (${s.width}×${s.height})`, async ({ page }) => {
    await page.setViewportSize({ width: s.width, height: s.height });
    await freshDraw(page);
    // Pilar 2 × 8 (colunas 3 e 4, linhas 3 a 10) e bloco 4 × 2 (colunas 9 a 12, linhas 3 e 4), separados.
    await drag(page, idx(2, 2), idx(9, 2));
    await drag(page, idx(2, 3), idx(9, 3));
    await drag(page, idx(2, 8), idx(2, 11));
    await drag(page, idx(3, 8), idx(3, 11));
    await expect(page.locator('.dw-cell.is-on')).toHaveCount(24);
    await expect(page.locator('.dw-hint')).toContainText('2 ecrãs');
    await page.locator('#dw-name').fill('Cablagem R5');

    await page.locator('[data-tool="link"]').click();
    await expect(page.locator('.dw-ports')).toBeVisible();
    await page.locator('[data-ctrl="r5"]').click();
    await page.locator('[data-red="ports"]').click();
    await expect(page.locator('[data-ctrl="r5"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-red="ports"]')).toHaveAttribute('aria-pressed', 'true');
    // R5: 8 portas, uma chip por porta; as 2 cadeias automáticas ficam nas P1 e P2.
    await expect(page.locator('.dw-chip')).toHaveCount(8);
    await expect(page.locator('.dw-ports [role="tab"]').first()).toContainText('portas');
    const maxPort = Number(await page.locator('#dw-maxport').innerText());
    const expectPct = Math.round((4 / maxPort) * 100);

    // Escolher a P3 (livre: as backups ficam na metade superior, P5–P8) e arrastar a partir do 1.º tile do bloco, ao longo da sua linha (4 tiles).
    await page.locator('.dw-chip[data-q="2"]').click();
    await expect(page.locator('.dw-chip[data-q="2"]')).toHaveAttribute('aria-pressed', 'true');
    const block = [idx(2, 8), idx(2, 9), idx(2, 10), idx(2, 11), idx(3, 8), idx(3, 9), idx(3, 10), idx(3, 11)];
    let head = -1;
    for (const i of block) if (/^P\d+\.1(?!\d)/.test((await cell(page, i).innerText()).trim())) head = i;
    expect(head).toBeGreaterThanOrEqual(0);
    const row = Math.floor(head / 24);
    const to = head % 24 === 8 ? idx(row, 11) : idx(row, 8);
    await drag(page, head, to);

    const chip3 = page.locator('.dw-chip[data-q="2"]');
    await expect(chip3).toHaveText(`P3 · ${expectPct} %`);
    await expect(chip3).toHaveClass(/is-manual/);
    const dragged = row === 2 ? [idx(2, 8), idx(2, 9), idx(2, 10), idx(2, 11)] : [idx(3, 8), idx(3, 9), idx(3, 10), idx(3, 11)];
    const ordered = head % 24 === 8 ? dragged : [...dragged].reverse();
    for (let k = 0; k < 4; k++) await expect(cell(page, ordered[k]!)).toHaveText(new RegExp(`^P3\\.${k + 1}(?!\\d)`));
    await expect(cell(page, ordered[0]!)).toHaveClass(/is-start/);
    // Setas entre tiles consecutivos (pilar 16 + P3 4 => bem mais de 3 troços).
    expect(await page.locator('.dw-wires path').count()).toBeGreaterThanOrEqual(3);
    // Backups (Portas, R5 com 8 portas, 2 cadeias main: P1 e P3 — a do bloco saiu da P2 para a P3): ficam fixas na metade
    // superior, uma por main pela ordem das portas, P5←P1 e P6←P3; P7 e P8 são lugar de backup ainda sem main.
    const backups = page.locator('.dw-chip.is-backup');
    await expect(page.locator('.dw-chip[data-q="1"]')).toHaveClass(/is-free/);
    await expect(page.locator('.dw-chip[data-q="4"]')).toHaveText('P5 ← P1');
    await expect(page.locator('.dw-chip[data-q="5"]')).toHaveText('P6 ← P3');
    await expect(page.locator('.dw-chip[data-q="6"]')).toHaveText('P7 · backup');
    await expect(backups).toHaveCount(4);
    await expect(backups.first()).toBeDisabled();
    // O último tile da cadeia P3 traz a etiqueta do backup.
    await expect(cell(page, ordered[3]!)).toHaveText(/^P3\.4\s*← P6/);

    // Enviar → Setup: controladora e unidades.
    await page.locator('#dw-send').click();
    await page.locator('#sd-client').fill('Teste');
    await page.locator('#sd-go').click();
    await expect(page).toHaveURL(/#setup\/[0-9a-f-]{36}$/);
    const unidades = page.locator('.item[data-key="ctrl:unidades"]');
    await expect(unidades.locator('.item__name')).toContainText('MCTRL R5');
    await expect(unidades.locator('.item__qty')).toHaveText(/^1 un/);
    await page.locator('#pl-tab-sinal').click();
    await expect(page.locator('#pl-panel-sinal')).toContainText('P3 · C2 · 4 tiles');
    // Formulário: controladora só de leitura, escolhida no Draw.
    await page.locator('#pl-edit').click();
    await expect(page.locator('#pf-ctrl-ro')).toHaveText('MCTRL R5');
    await expect(page.locator('#pf-ctrl-note')).toHaveText('Escolhida no Draw');
    await expect(page.locator('select#pf-ctrl')).toHaveCount(0);
  });
}

test('Criar mostra coordenadas e réguas; Cablagem mostra porta.ordem e esconde-as', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await freshDraw(page);
  await drag(page, idx(3, 4), idx(3, 7));
  await expect(page.locator('.dw-cell.is-on')).toHaveCount(4);
  await expect(page.locator('.dw-viewport')).toHaveClass(/is-create/);
  await expect(page.locator('.dw-ruler--top')).toBeVisible();
  await expect(page.locator('.dw-ruler--left')).toBeVisible();
  await expect(cell(page, idx(3, 4))).toHaveText('E4');
  await expect(cell(page, idx(3, 7))).toHaveText('H4');
  await page.locator('[data-tool="link"]').click();
  await expect(page.locator('.dw-viewport')).not.toHaveClass(/is-create/);
  await expect(page.locator('.dw-ruler--top')).toBeHidden();
  await expect(page.locator('.dw-ruler--left')).toBeHidden();
  for (const i of [idx(3, 4), idx(3, 5), idx(3, 6), idx(3, 7)]) await expect(cell(page, i)).not.toHaveText(/^[A-X]\d+$/);
  await expect(cell(page, idx(3, 4))).toHaveText(/^P1\.[14]/);
  // De volta a Criar: as coordenadas regressam.
  await page.locator('[data-tool="paint"]').click();
  await expect(cell(page, idx(3, 4))).toHaveText('E4');
  await expect(page.locator('.dw-ruler--top')).toBeVisible();
});
