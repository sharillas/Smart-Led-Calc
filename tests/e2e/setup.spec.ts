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

/** Grava 3 projetos (um por estado) pelos módulos da própria app (dev server serve /src). */
async function seedProjects(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const imp = (p: string) => import(/* @vite-ignore */ p);
    const { compute } = await imp('/src/core/compute.ts');
    const { pickingItems } = await imp('/src/core/picking.ts');
    const { getCatalog } = await imp('/src/data/catalog.ts');
    const { newProject, saveProject } = await imp('/src/storage/projects.ts');
    const cat = getCatalog();
    const keysOf = (p: { screens: unknown }) =>
      pickingItems(compute(p, cat), cat)
        .filter((i: { warn?: boolean }) => !i.warn)
        .map((i: { key: string }) => i.key);
    const wait = () => new Promise((r) => setTimeout(r, 5));
    const traulux = cat.brands[0].id;
    const flex = (cat.brands.find((b: { name: string }) => /flex/i.test(b.name)) ?? cat.brands[1]).id;

    const pronto = newProject({ name: 'Feira Nacional — Santarém', client: 'CNEMA', eventDate: '2027-01-09', brandId: flex, screens: [{ wM: 4, hM: 2 }, { wM: 3, hM: 2 }], routing: 4, source: { kind: 'file', at: '2026-12-10T10:00:00Z' } });
    const all = Object.fromEntries(keysOf(pronto).map((k: string) => [k, { status: 'done' }]));
    await saveProject({ ...pronto, picking: { items: all, checkedBy: 'Rui', checkedAt: '2026-12-11T10:00:00Z' } });
    await wait();
    await saveProject(newProject({ name: 'Gala Smartchoice — Porto', client: 'Smartchoice', eventDate: '2027-01-22', brandId: traulux, screens: [{ wM: 5, hM: 3 }], routing: 4, source: { kind: 'calculator', at: '2026-12-15T10:00:00Z' } }));
    await wait();
    const curso = newProject({ name: 'IAPMEI Batalha 2026', client: 'IAPMEI', eventDate: '2027-01-14', brandId: traulux, screens: [{ wM: 6, hM: 3.5 }, { wM: 3, hM: 2 }, { wM: 3, hM: 2 }], routing: 4, source: { kind: 'link', at: '2026-12-16T10:00:00Z' } });
    const ks = keysOf(curso);
    const items: Record<string, unknown> = {};
    ks.slice(0, 8).forEach((k: string) => (items[k] = { status: 'done' }));
    items[ks[8]] = { status: 'falta', missing: 1 };
    await saveProject({ ...curso, picking: { items, checkedBy: null, checkedAt: null } });
  });
}

test('lista de projetos 390×844: estado vazio, cartões, filtros e pesquisa', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#setup');
  await expect(page.locator('.setup-empty')).toBeVisible();
  await expect(page.locator('.setup-empty__title')).toHaveText('Ainda não há projetos');
  await expect(page.locator('.setup-head__count')).toHaveText('0 projetos');
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/setup-empty-390.png' });

  await seedProjects(page);
  await page.reload();
  await expect(page.locator('.pcard')).toHaveCount(3);
  await expect(page.locator('.setup-head__count')).toHaveText('3 projetos');
  await expect(page.locator('.pcard .chip')).toHaveText(['Em curso', 'Por separar', 'Pronto']);
  await expect(page.locator('.pcard').first().locator('.pcard__note')).toHaveText('1 em falta');
  // Nada sai da largura do ecrã.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  for (const b of await page.locator('.setup-head button, [data-filter]').all()) {
    const box = (await b.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(38);
  }
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/setup-list-390.png' });

  await page.locator('[data-filter="prontos"]').click();
  await expect(page.locator('.pcard')).toHaveCount(1);
  await expect(page.locator('[data-filter="prontos"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-filter="todos"]').click();
  await page.locator('#setup-q').fill('santarem');
  await expect(page.locator('.pcard .pcard__name')).toHaveText(['Feira Nacional — Santarém']);
  await page.locator('#setup-q').fill('');
  await page.locator('.pcard').first().click();
  await expect(page).toHaveURL(/#setup\/[0-9a-f-]{36}$/);
  await expect(page.locator('.pl-title')).toHaveText('IAPMEI Batalha 2026');
});

test('picking list 390×844: lista, falta com 2, persistência e rodapé acima da navegação', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#setup');
  await expect(page.locator('.setup-empty')).toBeVisible();
  await seedProjects(page);
  await page.reload();
  await page.locator('.pcard', { hasText: 'IAPMEI Batalha 2026' }).click();
  await expect(page.locator('.pl-title')).toHaveText('IAPMEI Batalha 2026');
  await expect(page.locator('.pl-meta')).toHaveText(/^14\/01\/2027 · 3 ecrãs · \d+ tiles · .+ · Chão$/);
  await expect(page.locator('[role="tab"][aria-selected="true"]')).toHaveText('Lista');
  await expect(page.locator('.item:not(.item--warn)')).toHaveCount(15);
  await expect(page.locator('.pl-prog__txt')).toHaveText('separados 8 de 15 · 1 em falta');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  // Alvos de toque ≥ 44 px.
  // (No telemóvel o "Apagar" do cabeçalho está escondido; conta o do fim da lista.)
  for (const b of await page.locator('.item__check, .item__warn, .pl-tab, .pl-back, .pl-edit:visible, .pl-del-foot, .pl-foot__btn').all()) {
    const box = (await b.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  // Rodapé colado por cima da navegação.
  const foot = (await page.locator('.pl-foot').boundingBox())!;
  const nav = (await page.locator('nav.tabs').boundingBox())!;
  expect(Math.abs(foot.y + foot.height - nav.y)).toBeLessThanOrEqual(1);
  await expect(page.locator('#pl-faltas')).toBeEnabled();
  await expect(page.locator('#pl-pdf')).toBeEnabled();
  await expect(page.locator('#pl-conferir')).toBeDisabled();
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/setup-list-tab-390.png' });

  // Caixas de tiles (já separadas) passam a "em falta" com 2.
  const caixas = page.locator('.item[data-key="scr:caixas"]');
  await caixas.locator('[data-act="falta"]').click();
  await caixas.locator('[data-act="more"]').click();
  await expect(caixas).toHaveClass(/item--falta/);
  await expect(caixas.locator('.item__miss')).toHaveText('2');
  await expect(caixas.locator('.item__fsep')).toHaveText(/^separados \d+ de \d+$/);
  await expect(page.locator('.pl-prog__txt')).toHaveText('separados 7 de 15 · 2 em falta');
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/setup-falta-390.png' });

  // Persistência: recarregar mantém o estado.
  await page.reload();
  await expect(page.locator('.item[data-key="scr:caixas"] .item__miss')).toHaveText('2');
  await expect(page.locator('.pl-prog__txt')).toHaveText('separados 7 de 15 · 2 em falta');

  // Separadores com teclado.
  await page.locator('#pl-tab-lista').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#pl-tab-plano')).toBeFocused();
  await expect(page.locator('#pl-panel-plano')).toBeVisible();
  await expect(page.locator('#pl-panel-lista')).toBeHidden();
});

test('picking list 1280×800 e conferir', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/#setup');
  await expect(page.locator('.setup-empty')).toBeVisible();
  await seedProjects(page);
  await page.reload();
  await page.locator('.pcard', { hasText: 'IAPMEI Batalha 2026' }).click();
  await expect(page.locator('.item:not(.item--warn)')).toHaveCount(15);
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/setup-list-tab-1280.png' });

  // Tudo separado → Conferir → nome → "Conferido ✓ por …".
  const pending = page.locator('.item:not(.item--warn):not(.item--done) [data-act="done"]');
  while ((await pending.count()) > 0) await pending.first().click();
  await expect(page.locator('.pl-prog__txt')).toHaveText('separados 15 de 15');
  await page.locator('#pl-conferir').click();
  await expect(dialog(page)).toBeVisible();
  await page.locator('#pc-name').fill('Rui');
  await page.locator('#pc-go').click();
  await expect(page.locator('.pl-confirmed')).toHaveText('Conferido ✓ por Rui');
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/setup-conferido-1280.png' });
  // Desmarcar um item retira o Pronto.
  await page.locator('.item[data-key="scr:tiles"] [data-act="done"]').click();
  await expect(page.locator('.pl-confirmed')).toHaveCount(0);
  await expect(page.locator('#pl-conferir')).toBeDisabled();
});

async function openIapmei(page: Page): Promise<void> {
  await page.goto('/#setup');
  await expect(page.locator('.setup-empty')).toBeVisible();
  await seedProjects(page);
  await page.reload();
  await page.locator('.pcard', { hasText: 'IAPMEI Batalha 2026' }).click();
  await expect(page.locator('.pl-title')).toHaveText('IAPMEI Batalha 2026');
}

test('Setup largo 1280×800: painel dividido, selecionar um projeto sem remontar a lista', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/#setup');
  await expect(page.locator('.setup-empty')).toBeVisible();
  await seedProjects(page);
  await page.reload();
  await expect(page.locator('.pcard')).toHaveCount(3);
  await expect(page.locator('.setup-pick__title')).toHaveText('Escolhe um projeto');
  await expect(page.locator('.setup-pick__text')).toHaveText('Seleciona um projeto na lista ou cria um novo.');
  await expect(page.locator('.pcard[aria-current="page"]')).toHaveCount(0);

  // Lista de 360 px à esquerda, alinhada com o cabeçalho; os dois painéis começam por baixo dele.
  const hdr = (await page.locator('.hdr').boundingBox())!;
  const nav = (await page.locator('nav.tabs').boundingBox())!;
  const listPane = (await page.locator('.setup-split__list').boundingBox())!;
  const mainPane = (await page.locator('.setup-split__main').boundingBox())!;
  expect(listPane.width).toBeCloseTo(360, 0);
  expect(listPane.x).toBeCloseTo(28, 0);
  expect(listPane.y).toBeCloseTo(hdr.y + hdr.height, 0);
  expect(mainPane.y).toBeCloseTo(listPane.y, 0);
  expect(mainPane.x + mainPane.width).toBeCloseTo(1280 - 28, 0);
  expect(nav.y + nav.height).toBeLessThanOrEqual(hdr.y + hdr.height);
  // A página não desloca: cada painel tem o seu scroll.
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(800);
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/setup-1280.png' });

  const cardsBefore = await page.locator('.pcard').evaluateAll((ns) => ns.map((n) => n.getBoundingClientRect().toJSON()));
  await page.locator('.setup-split__list .setup').evaluate((n) => n.setAttribute('data-mark', '1'));
  await page.locator('.pcard', { hasText: 'IAPMEI Batalha 2026' }).click();
  await expect(page).toHaveURL(/#setup\/[0-9a-f-]{36}$/);
  const id = page.url().split('#setup/')[1]!;
  await expect(page.locator('.setup-split__main .pl-title')).toHaveText('IAPMEI Batalha 2026');
  await expect(page.locator('.setup-pick')).toHaveCount(0);
  // A lista continua montada (o mesmo nó) e o cartão aberto fica marcado.
  await expect(page.locator('.setup-split__list .setup[data-mark="1"]')).toHaveCount(1);
  await expect(page.locator('.pcard[aria-current="page"]')).toHaveAttribute('data-id', id);
  // Sem saltos na lista ao selecionar.
  const cardsAfter = await page.locator('.pcard').evaluateAll((ns) => ns.map((n) => n.getBoundingClientRect().toJSON()));
  expect(cardsAfter).toEqual(cardsBefore);
  // Rodapé dentro do painel direito, colado ao fundo.
  const foot = (await page.locator('.pl-foot').boundingBox())!;
  expect(foot.x).toBeGreaterThanOrEqual(mainPane.x);
  expect(foot.x + foot.width).toBeLessThanOrEqual(mainPane.x + mainPane.width + 1);
  expect(Math.abs(foot.y + foot.height - (mainPane.y + mainPane.height))).toBeLessThanOrEqual(1);
  // Marcar um item atualiza o cartão na lista sem a remontar.
  await page.locator('.item:not(.item--warn):not(.item--done):not(.item--falta) [data-act="done"]').first().click();
  await expect(page.locator(`.pcard[data-id="${id}"] .pcard__done`)).toHaveText('Separado 9 / 15');
  await expect(page.locator('.setup-split__list .setup[data-mark="1"]')).toHaveCount(1);
  await expect(page.locator('.pcard[aria-current="page"]')).toHaveAttribute('data-id', id);
  // Pesquisa com 44 px de altura na lista estreita.
  expect((await page.locator('.setup-search').boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.locator('.setup-split__main').evaluate((n) => n.scrollTo(0, 0));
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/setup-1280-selected.png' });

  // O painel direito desloca sozinho; o cabeçalho e a navegação não tapam o conteúdo.
  await page.locator('.setup-split__main').evaluate((n) => n.scrollTo(0, n.scrollHeight));
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect((await page.locator('.hdr').boundingBox())!.y).toBe(0);

  // Outro projeto: a lista continua a mesma; Voltar → "Escolhe um projeto".
  await page.locator('.pcard', { hasText: 'Gala Smartchoice — Porto' }).click();
  await expect(page.locator('.setup-split__main .pl-title')).toHaveText('Gala Smartchoice — Porto');
  await expect(page.locator('.setup-split__list .setup[data-mark="1"]')).toHaveCount(1);
  await page.goBack();
  await expect(page.locator('.setup-split__main .pl-title')).toHaveText('IAPMEI Batalha 2026');
  await page.goBack();
  await expect(page.locator('.setup-pick__title')).toHaveText('Escolhe um projeto');
  await expect(page.locator('.pcard[aria-current="page"]')).toHaveCount(0);
});

test('Apagar projeto 1280×800: confirmação, painel direito vazio e lista sem o cartão', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/#setup');
  await seedProjects(page);
  await page.reload();
  await expect(page.locator('.pcard')).toHaveCount(3);
  await page.locator('.pcard', { hasText: 'Gala Smartchoice — Porto' }).click();
  await expect(page.locator('.setup-split__main .pl-title')).toHaveText('Gala Smartchoice — Porto');
  const del = page.locator('#pl-delete');
  expect((await del.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await del.click();
  await expect(page.locator('.sheet__title')).toHaveText('Apagar «Gala Smartchoice — Porto»?');
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/delete-1280.png' });
  // Cancelar: fica tudo igual.
  await page.locator('#pd-cancel').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('.pcard')).toHaveCount(3);
  await del.click();
  await page.locator('#pd-go').click();
  await expect(page.getByText('Projeto apagado')).toBeVisible();
  await expect(page).toHaveURL(/#setup$/);
  await expect(page.locator('.setup-pick__title')).toHaveText('Escolhe um projeto');
  await expect(page.locator('.pcard')).toHaveCount(2);
  await expect(page.locator('.pcard', { hasText: 'Gala Smartchoice — Porto' })).toHaveCount(0);
});

test('Apagar projeto 390×844: no fim da lista (o cabeçalho fica com Partilhar e Editar)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openIapmei(page);
  await expect(page.locator('#pl-delete')).toBeHidden();
  const foot = page.locator('#pl-delete-foot');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(foot).toBeVisible();
  const box = (await foot.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  // Não fica por baixo do rodapé fixo (Enviar faltas / PDF / Conferir).
  const bar = (await page.locator('.pl-foot').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/delete-390.png' });
  await foot.click();
  await expect(page.locator('.sheet__title')).toHaveText('Apagar «IAPMEI Batalha 2026»?');
  await page.locator('#pd-cancel').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('.pl-title')).toHaveText('IAPMEI Batalha 2026');
});

test('Voltar com uma folha aberta fecha a folha', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#calculator');
  await page.goto('/#setup');
  await page.locator('#setup-new').click();
  await expect(dialog(page)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/#calculator$/);
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('#app')).not.toHaveAttribute('inert', '');
  await expect(page.locator('#calc-tiles')).toHaveText('60');
});

test('plano, sinal e power 390×844', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openIapmei(page);

  await page.locator('#pl-tab-plano').click();
  const plano = page.locator('#pl-panel-plano');
  await expect(plano.locator('rect.scr')).toHaveCount(3);
  await expect(plano.locator('.lbl-scr')).toHaveText(['E1', 'E2', 'E3']);
  await expect(plano.locator('.lbl-w')).toHaveText(['6 m', '3 m', '3 m']);
  // 12 m de ecrãs + 2 × 0,5 m.
  await expect(plano.locator('.lbl-total')).toHaveText('◂ 13 m largura total ▸');
  // Bases alinhadas.
  const bottoms = await plano.locator('rect.scr').evaluateAll((rs) => rs.map((r) => Math.round(r.getBoundingClientRect().bottom)));
  expect(new Set(bottoms).size).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  for (const b of await plano.locator('.plan2d__zbtn').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // Texto do SVG legível (≥ 10 px no ecrã) com zoom 1.
  const minFont = await plano.locator('svg.plan2d__svg text').evaluateAll((ts) => Math.min(...ts.map((t) => (t as SVGTextElement).getBoundingClientRect().height)));
  expect(minFont).toBeGreaterThanOrEqual(10);
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/setup-plano-390.png' });

  // Zoom: + aumenta a largura do desenho e permite deslocar; Ajustar volta ao início.
  const svgW = () => plano.locator('svg.plan2d__svg').evaluate((s) => s.getBoundingClientRect().width);
  const w1 = await svgW();
  await plano.locator('[data-zoom="in"]').click();
  expect(await svgW()).toBeCloseTo(w1 * 1.25, 0);
  await plano.locator('[data-zoom="fit"]').click();
  expect(await svgW()).toBeCloseTo(w1, 0);

  await page.locator('#pl-tab-sinal').click();
  const sinal = page.locator('#pl-panel-sinal');
  const r = await page.evaluate(async () => {
    const imp = (p: string) => import(/* @vite-ignore */ p);
    const { compute } = await imp('/src/core/compute.ts');
    const { getCatalog } = await imp('/src/data/catalog.ts');
    const { getProject } = await imp('/src/storage/projects.ts');
    const p = await getProject(location.hash.split('/')[1] ?? '');
    const res = compute(p, getCatalog());
    return { tt: res.tt as number, circuits: res.circuits as number[], phases: res.electrical.phases as number[], ports: res.ports as { port: number; backupOf?: number }[] };
  });
  await expect(sinal.locator('rect.tile')).toHaveCount(r.tt);
  await expect(sinal.locator('.mk--start')).toHaveCount(r.circuits.length);
  await expect(sinal.locator('.lbl-c')).toHaveText(r.ports.filter((p) => p.backupOf === undefined).map((p) => 'P' + (p.port + 1)));
  await expect(sinal.locator('.plan2d__key')).toHaveText(r.circuits.map((n, i) => `P${i + 1} · C${i + 1} · ${n} tiles`));
  const minTile = await sinal.locator('rect.tile').first().evaluate((t) => t.getBoundingClientRect().width);
  expect(minTile).toBeGreaterThanOrEqual(14);
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/setup-sinal-390.png' });

  await page.locator('#pl-tab-power').click();
  const power = page.locator('#pl-panel-power');
  await expect(power.locator('.lbl-ce')).toHaveText(r.circuits.map((_, i) => `CE${i + 1}`));
  const tilePh = await power.locator('rect.tile').evaluateAll((ts) => ts.map((t) => [Number(t.getAttribute('data-circuit')), Number(t.getAttribute('data-phase'))]));
  for (const [c, ph] of tilePh) expect(ph).toBe(r.phases[c!]);
  await expect(power.locator('.plan2d__key')).toHaveText([/^L1 · \d+,\d A$/, /^L2 · \d+,\d A$/, /^L3 · \d+,\d A$/]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/setup-power-390.png' });
});

test('plano 1280×800', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openIapmei(page);
  await page.locator('#pl-tab-plano').click();
  await expect(page.locator('#pl-panel-plano rect.scr')).toHaveCount(3);
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/setup-plano-1280.png' });
});

test('PDF projeto: chão e suspenso descarregam Smart-Led-Calc_Project_*.pdf', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openIapmei(page);
  const [chao] = await Promise.all([page.waitForEvent('download'), page.locator('#pl-pdf').click()]);
  expect(chao.suggestedFilename()).toBe('Smart-Led-Calc_Project_iapmei-batalha-2026.pdf');
  await chao.saveAs('tmp/pdf/project.pdf');
  await expect(page.getByText('PDF gerado')).toBeVisible();

  // Mesmo projeto suspenso e com redundância de unidade (Spens/Manilhas, unidades backup).
  const id = await page.evaluate(async () => {
    const imp = (p: string) => import(/* @vite-ignore */ p);
    const { getProject, saveProject } = await imp('/src/storage/projects.ts');
    const p = await getProject(location.hash.split('/')[1] ?? '');
    const s = await saveProject({ ...p, id: crypto.randomUUID(), name: 'IAPMEI Batalha 2026 — suspenso', mount: 'suspenso', redundancy: 'unit' });
    return s.id as string;
  });
  await page.goto('/#setup/' + id);
  await expect(page.locator('.pl-meta')).toHaveText(/Suspenso$/);
  const [susp] = await Promise.all([page.waitForEvent('download'), page.locator('#pl-pdf').click()]);
  expect(susp.suggestedFilename()).toBe('Smart-Led-Calc_Project_iapmei-batalha-2026-suspenso.pdf');
  await susp.saveAs('tmp/pdf/project-suspenso.pdf');
  await expect(page.getByText('PDF gerado')).toBeVisible();
});

test('lista de projetos 1280×800 e importar por link', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/#setup');
  await expect(page.locator('.setup-empty')).toBeVisible();
  await seedProjects(page);
  await page.reload();
  await expect(page.locator('.pcard')).toHaveCount(3);
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/setup-list-1280.png' });

  const url = await page.evaluate(async () => {
    const imp = (p: string) => import(/* @vite-ignore */ p);
    const { newProject } = await imp('/src/storage/projects.ts');
    const { encodeShareLink } = await imp('/src/storage/share.ts');
    const p = newProject({ name: 'Congresso Médico — Lisboa', client: 'Ordem dos Médicos', screens: [{ wM: 4, hM: 2.5 }] });
    return (await encodeShareLink(p, location.origin + '/')).url as string;
  });
  await page.locator('#setup-import').click();
  await expect(dialog(page)).toBeVisible();
  await page.locator('[data-tab="link"]').click();
  await expect(page.locator('#imp-go')).toBeDisabled();
  await page.locator('#imp-link').fill('isto não é um link');
  await page.locator('#imp-go').click();
  await expect(page.getByText('Link inválido')).toBeVisible();
  await expect(dialog(page)).toBeVisible();
  await page.locator('#imp-link').fill(url);
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/import-1280.png' });
  await page.locator('#imp-go').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Projeto importado')).toBeVisible();
  await expect(page).toHaveURL(/#setup\/[0-9a-f-]{36}$/);
  await page.goto('/#setup');
  await expect(page.locator('.pcard')).toHaveCount(4);
  await expect(page.locator('.pcard').first().locator('.pcard__note')).toHaveText(/^recebido por link em \d{2}\/\d{2}\/\d{4}$/);
});

test('partilhar 390×844: copiar link, QR e abrir o link noutro dispositivo', async ({ page, context, browser }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // Sem a folha de partilha do sistema: o link vai para a área de transferência.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: undefined }));
  await page.setViewportSize({ width: 390, height: 844 });
  await openIapmei(page);

  // Partilhar fica ao lado de Editar, 44 × 44, sem empurrar o título para fora.
  const share = page.locator('#pl-share');
  const box = (await share.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await share.click();
  await expect(dialog(page)).toBeVisible();
  await expect(page.locator('.sheet__title')).toHaveText('Partilhar projeto');
  await page.locator('#sh-qr').click();
  await expect(page.locator('img.sh-qr__img')).toBeVisible();
  await settle(page);
  await page.screenshot({ path: 'tmp/screens/share-sheet-390.png' });

  await page.locator('#sh-copy').click();
  await expect(page.getByText('Link copiado')).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  // Fora de https (dev em localhost) o link aponta para o endereço de produção; aqui abre-se o mesmo hash no servidor local.
  expect(copied).toMatch(/^https:\/\/led\.smartvideo\.tech\/#p=[A-Za-z0-9_-]+$/);
  const url = copied.replace('https://led.smartvideo.tech/', 'http://localhost:5173/');
  const id = page.url().split('#setup/')[1]!;

  // Outro dispositivo (contexto novo, sem projetos): abrir o link → folha → Guardar → projeto.
  const other = await browser.newContext({ locale: 'pt-PT', viewport: { width: 390, height: 844 } });
  const phone = await other.newPage();
  await phone.goto(url);
  await expect(dialog(phone)).toBeVisible();
  await expect(phone.locator('.sheet__title')).toHaveText('Guardar nos meus projetos');
  await expect(phone.locator('.ol-sum')).toContainText('IAPMEI Batalha 2026');
  await expect(phone.locator('.ol-sum')).toContainText('3 ecrãs · 6 × 3,5 m, 3 × 2 m, 3 × 2 m');
  await expect(phone.locator('#ol-go')).toHaveText('Guardar');
  // O payload sai do URL logo à entrada (recarregar não volta a abrir a folha).
  await expect(phone).toHaveURL(/\/#setup$/);
  await settle(phone);
  await phone.screenshot({ path: 'tmp/screens/open-link-390.png' });
  await phone.locator('#ol-go').click();
  await expect(phone.getByText('Projeto guardado')).toBeVisible();
  await expect(phone).toHaveURL(new RegExp(`#setup/${id}$`));
  await expect(phone.locator('.pl-title')).toHaveText('IAPMEI Batalha 2026');
  await phone.reload();
  await expect(phone.locator('.pl-title')).toHaveText('IAPMEI Batalha 2026');
  await expect(dialog(phone)).toHaveCount(0);

  // Mesmo link outra vez: atualizar (mantém o que já está separado).
  await phone.goto(url);
  await expect(phone.locator('.ol-intro')).toHaveText('Atualizar o projeto IAPMEI Batalha 2026 (mantém o que já está separado)');
  await expect(phone.locator('#ol-go')).toHaveText('Atualizar');
  await phone.locator('#ol-cancel').click();
  await expect(phone).toHaveURL(/\/#setup$/);

  // Link estragado: aviso e lista de projetos.
  await phone.goto(url.replace('#p=', '#p=xx'));
  await expect(phone.getByText('Link inválido')).toBeVisible();
  await expect(phone).toHaveURL(/\/#setup$/);
  await expect(dialog(phone)).toHaveCount(0);
  await other.close();
});

test('partilhar: link acima de 2 000 caracteres não é copiado', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: undefined }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#setup');
  const id = await page.evaluate(async () => {
    const imp = (p: string) => import(/* @vite-ignore */ p);
    const { newProject, saveProject } = await imp('/src/storage/projects.ts');
    let seed = 3;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const noise = (n: number) => Array.from({ length: n }, () => chars[rnd() % chars.length]).join('');
    const p = newProject({ name: noise(1200), client: noise(1200), screens: Array.from({ length: 12 }, (_, i) => ({ wM: 2 + i * 0.5, hM: 3 })) });
    await saveProject(p);
    await navigator.clipboard.writeText('antes');
    return p.id as string;
  });
  await page.goto('/#setup/' + id);
  await page.locator('#pl-share').click();
  await expect(page.locator('.sh-warn')).toContainText('limite de 2 000');
  await page.locator('#sh-copy').click();
  await expect(page.getByText('Link demasiado grande — use o ficheiro .ledcalc')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('antes');
  await page.screenshot({ path: 'tmp/screens/share-too-long-390.png' });
  // O .ledcalc continua disponível.
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#sh-file').click()]);
  expect(dl.suggestedFilename()).toMatch(/\.ledcalc$/);
});

test.describe('CSP (build de produção)', () => {
  test.use({ baseURL: 'http://localhost:4173', serviceWorkers: 'block' });

  test('folhas sem violações de CSP', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: undefined }));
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
    // Página do projeto: ✓, ⚠ e + (barra de progresso via custom property).
    await expect(page).toHaveURL(/#setup\/[0-9a-f-]{36}$/);
    await page.locator('.item[data-key="scr:tiles"] [data-act="done"]').click();
    await page.locator('.item[data-key="scr:caixas"] [data-act="falta"]').click();
    await page.locator('.item[data-key="scr:caixas"] [data-act="more"]').click();
    await expect(page.locator('.pl-prog__txt')).toHaveText(/separados 1 de \d+ · 1 em falta/);
    // Plano / Sinal / Power em SVG e zoom (--zoom via custom property).
    for (const t of ['plano', 'sinal', 'power']) {
      await page.locator(`#pl-tab-${t}`).click();
      await expect(page.locator(`#pl-panel-${t} .plan2d`)).toBeVisible();
      await page.locator(`#pl-panel-${t} [data-zoom="in"]`).click();
    }
    // PDF do projeto (chunk do jsPDF, logos e QR) no build de produção.
    const [pdf] = await Promise.all([page.waitForEvent('download'), page.locator('#pl-pdf').click()]);
    expect(pdf.suggestedFilename()).toMatch(/^Smart-Led-Calc_Project_/);
    await expect(page.getByText('PDF gerado')).toBeVisible();
    // Partilhar: QR em data: URL (img-src 'self' data: blob:) e abrir o link recebido.
    await page.locator('#pl-share').click();
    await page.locator('#sh-qr').click();
    await expect(page.locator('img.sh-qr__img')).toBeVisible();
    await page.locator('#sh-copy').click();
    await expect(page.getByText('Link copiado')).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toMatch(/^https:\/\/led\.smartvideo\.tech\/#p=/);
    const link = copied.replace('https://led.smartvideo.tech/', 'http://localhost:4173/');
    await page.locator('#sh-close').click();
    await expect(dialog(page)).toHaveCount(0);
    await page.goto(link);
    await expect(page.locator('.sheet__title')).toHaveText('Guardar nos meus projetos');
    await expect(page.locator('#ol-go')).toHaveText('Atualizar');
    await page.locator('#ol-cancel').click();
    await expect(dialog(page)).toHaveCount(0);
    // Lista com cartões (barra via custom property) e folha Importar.
    await page.goto('/#setup');
    await expect(page.locator('.pcard').first()).toBeVisible();
    await page.locator('#setup-import').click();
    await expect(dialog(page)).toBeVisible();
    await page.locator('[data-tab="link"]').click();
    const bad = messages.filter((m) => /Content Security Policy|Refused to/i.test(m));
    expect(bad).toEqual([]);
  });
});
