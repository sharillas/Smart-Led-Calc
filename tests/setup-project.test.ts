import 'fake-indexeddb/auto';
import { clear, set } from 'idb-keyval';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { compute } from '../src/core/compute';
import { pickingItems } from '../src/core/picking';
import type { PickingItem } from '../src/core/types';
import { getCatalog } from '../src/data/catalog';
import { projectStore } from '../src/storage/db';
import { getProject, newProject, pickingRows, saveProject, type Project } from '../src/storage/projects';
import { faltasText, mountSetupProject, type SetupProject } from '../src/ui/setup/project';
import { originText, projectCard, summarize } from '../src/ui/setup/cards';
import { layoutToScreens } from '../src/core/layout';
import { projectInput, projectResult } from '../src/storage/project-input';
import type { Layout } from '../src/core/types';

// O PDF (jsPDF) é testado em pdf-project.test.ts; aqui só a ligação do botão.
const savePdf = vi.hoisted(() => vi.fn(async (_p: unknown, _r: unknown) => undefined));
vi.mock('../src/pdf/project', () => ({ saveProjectPdf: savePdf }));

const catalog = getCatalog();
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll(s)] as T[];

async function until(cond: () => boolean, ms = 3000): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 10));
  }
}

function itemsOf(p: Project): PickingItem[] {
  const input = { screens: p.screens, brandId: p.brandId, controllerId: p.controllerId, redundancy: p.redundancy, mount: p.mount, gapM: p.gapM };
  return pickingItems(compute(input, catalog), catalog);
}

const row = (key: string) => $(`.item[data-key="${key}"]`);
const btn = (key: string, act: string) => row(key).querySelector<HTMLButtonElement>(`[data-act="${act}"]`)!;
const progress = () => $('.pl-prog__txt').textContent;

let root: HTMLElement;
let view: SetupProject | null = null;
let shared: string[] = [];

async function open(p: Project): Promise<SetupProject> {
  view = mountSetupProject(root, p.id, { catalog, share: async (t) => (shared.push(t), 'copied') });
  await view.ready;
  return view;
}

/** Projeto composto (2 ecrãs, chão): 14 linhas de picking e sem avisos. */
async function composite(partial: Partial<Project> = {}): Promise<Project> {
  // routing 4: já com a regra de redundância da 2.2 (senão o Setup revalidava o picking ao abrir, ver `upgradeRouting`).
  return saveProject(newProject({ name: 'IAPMEI Batalha', client: 'IAPMEI', eventDate: '2027-01-14', screens: [{ wM: 5, hM: 3 }, { wM: 3, hM: 2 }], routing: 4, ...partial }));
}

beforeEach(async () => {
  await clear(projectStore);
  shared = [];
  localStorage.clear();
  root = document.createElement('div');
  root.id = 'app';
  document.body.append(root);
});
afterEach(() => {
  view?.destroy();
  view = null;
  document.body.replaceChildren();
  document.body.className = '';
});

test('render: cabeçalho, separadores, grupos e 14 itens com progresso 0 de 14', async () => {
  const p = await composite();
  const items = itemsOf(p);
  expect(items.filter((i) => i.warn)).toEqual([]);
  await open(p);

  expect($('.pl-back').getAttribute('href')).toBe('#setup');
  expect($('.pl-back').textContent).toBe('‹ Setup');
  expect($('.pl-title').textContent).toBe('IAPMEI Batalha');
  const brand = catalog.brands.find((b) => b.id === p.brandId)!.short;
  expect($('.pl-meta').textContent).toBe(`14/01/2027 · 2 ecrãs · 84 tiles · ${brand} · Chão`);
  expect($('#pl-edit').textContent).toBe('Editar');

  expect($('[role="tablist"]')).not.toBeNull();
  const tabs = $$<HTMLButtonElement>('[role="tab"]');
  expect(tabs.map((t) => t.textContent)).toEqual(['Lista', 'Plano', 'Sinal', 'Power']);
  expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false']);

  expect($$('.pl-group__label').map((g) => g.textContent)).toEqual(['SCR · ECRÃS', 'EST · ESTRUTURA', 'CAB · CABOS', 'PWR · QUADRO', 'CTRL · CONTROLADORAS']);
  const rows = $$('.item');
  expect(rows.length).toBe(14);
  expect(rows.map((r) => r.dataset.key)).toEqual(items.map((i) => i.key));
  const tiles = items[0]!;
  expect(row('scr:tiles').querySelector('.item__name')!.textContent).toBe(tiles.name);
  expect(row('scr:tiles').querySelector('.item__rule')!.textContent).toBe(tiles.rule);
  expect(row('scr:tiles').querySelector('.item__qty')!.textContent).toBe('84 un');
  expect(btn('scr:tiles', 'done').getAttribute('aria-label')).toBe(`Marcar ${tiles.name} como separado`);
  expect(btn('scr:tiles', 'done').getAttribute('aria-pressed')).toBe('false');
  expect(btn('scr:tiles', 'falta').getAttribute('aria-label')).toBe(`Marcar ${tiles.name} em falta`);
  expect(progress()).toBe('separados 0 de 14');

  // CSP: sem handlers inline; o único estilo escrito por JS são custom properties.
  expect(root.innerHTML).not.toMatch(/ on\w+=/);
  for (const n of root.querySelectorAll('[style]')) expect(n.getAttribute('style')).toMatch(/^(--[\w-]+: [^;]+;\s*)+$/);
});

test('✓ marca separado, risca, atualiza o progresso e persiste (relido da DB)', async () => {
  const p = await composite();
  const v = await open(p);
  btn('scr:tiles', 'done').click();
  expect(progress()).toBe('separados 1 de 14');
  expect(row('scr:tiles').classList.contains('item--done')).toBe(true);
  expect(btn('scr:tiles', 'done').getAttribute('aria-pressed')).toBe('true');
  expect($<HTMLElement>('.pl-prog__bar').style.getPropertyValue('--p')).toBe(String(1 / 14));
  await v.settled();
  expect((await getProject(p.id))!.picking.items['scr:tiles']).toEqual({ status: 'done' });

  // Reabrir a partir da DB mostra o mesmo estado.
  v.destroy();
  await open(p);
  expect(progress()).toBe('separados 1 de 14');
  // Desmarcar volta a todo.
  btn('scr:tiles', 'done').click();
  expect(progress()).toBe('separados 0 de 14');
  await view!.settled();
  expect((await getProject(p.id))!.picking.items['scr:tiles']).toEqual({ status: 'todo' });
});

test('⚠ abre a linha de faltas; + até qty; − até 0 volta a todo', async () => {
  const p = await composite();
  const v = await open(p);
  const key = 'scr:caixas';
  const qty = itemsOf(p).find((i) => i.key === key)!.qty;
  expect(qty).toBeGreaterThan(1);

  btn(key, 'falta').click();
  expect(row(key).classList.contains('item--falta')).toBe(true);
  expect(btn(key, 'falta').getAttribute('aria-pressed')).toBe('true');
  expect(row(key).querySelector('.item__flabel')!.textContent).toBe('Em falta');
  expect(row(key).querySelector('.item__miss')!.textContent).toBe('1');
  expect(row(key).querySelector('.item__fsep')!.textContent).toBe(`separados ${qty - 1} de ${qty}`);
  expect(progress()).toBe('separados 0 de 14 · 1 em falta');

  for (let i = 0; i < qty + 3; i++) {
    const more = btn(key, 'more');
    if (!more.disabled) more.click();
  }
  expect(row(key).querySelector('.item__miss')!.textContent).toBe(String(qty));
  expect(btn(key, 'more').disabled).toBe(true);
  expect(row(key).querySelector('.item__fsep')!.textContent).toBe(`separados 0 de ${qty}`);
  await v.settled();
  expect((await getProject(p.id))!.picking.items[key]).toEqual({ status: 'falta', missing: qty });

  for (let i = 0; i < qty; i++) btn(key, 'less').click();
  expect(row(key).classList.contains('item--falta')).toBe(false);
  expect(row(key).querySelector('.item__falta')).toBeNull();
  expect(progress()).toBe('separados 0 de 14');
  await v.settled();
  expect((await getProject(p.id))!.picking.items[key]).toEqual({ status: 'todo' });
});

test('Conferir: desativado até tudo separado; confere; desmarcar depois limpa checkedBy', async () => {
  const p = await composite();
  const v = await open(p);
  const conferir = () => $<HTMLButtonElement>('#pl-conferir');
  expect(conferir().disabled).toBe(true);

  const keys = itemsOf(p).map((i) => i.key);
  keys.slice(0, -1).forEach((k) => btn(k, 'done').click());
  expect(conferir().disabled).toBe(true);
  // Uma falta também bloqueia.
  btn(keys.at(-1)!, 'falta').click();
  expect(conferir().disabled).toBe(true);
  btn(keys.at(-1)!, 'done').click();
  expect(progress()).toBe('separados 14 de 14');
  expect(conferir().disabled).toBe(false);

  conferir().click();
  await until(() => !!$('[role="dialog"]'));
  expect($('.sheet__title').textContent).toBe('Conferir projeto');
  expect($('label[for="pc-name"]').textContent).toBe('O teu nome');
  // Nome vazio: erro inline, não confere.
  $<HTMLButtonElement>('#pc-go').click();
  expect($<HTMLElement>('#pc-name-err').hidden).toBe(false);
  const name = $<HTMLInputElement>('#pc-name');
  name.value = '  Rui ';
  name.dispatchEvent(new Event('input', { bubbles: true }));
  $<HTMLButtonElement>('#pc-go').click();

  expect($('#pl-conferir')).toBeNull();
  expect($('.pl-confirmed').textContent).toBe('Conferido ✓ por Rui');
  await v.settled();
  const saved = (await getProject(p.id))!;
  expect(saved.picking.checkedBy).toBe('Rui');
  expect(saved.picking.checkedAt).not.toBeNull();

  // Review Focus 4: qualquer alteração depois de conferido retira o Pronto e limpa checkedBy.
  btn('scr:tiles', 'done').click();
  expect($('.pl-confirmed')).toBeNull();
  expect(conferir().disabled).toBe(true);
  await v.settled();
  const after = (await getProject(p.id))!;
  expect(after.picking.checkedBy).toBeNull();
  expect(after.picking.checkedAt).toBeNull();
  expect(after.picking.items['scr:tiles']).toEqual({ status: 'todo' });

  // O nome fica lembrado para a próxima vez.
  btn('scr:tiles', 'done').click();
  conferir().click();
  // A folha anterior sai do DOM só depois da transição de saída: lê a do topo.
  await until(() => $$('.sheet-scrim:not(.sheet-scrim--out) #pc-name').length === 1);
  expect($<HTMLInputElement>('.sheet-scrim:not(.sheet-scrim--out) #pc-name').value).toBe('Rui');
});

test('conferido: marcar em falta também retira o Pronto', async () => {
  const p0 = newProject({ name: 'Pronto', screens: [{ wM: 5, hM: 3 }, { wM: 3, hM: 2 }], routing: 4 });
  const all = Object.fromEntries(itemsOf(p0).map((i) => [i.key, { status: 'done' as const }]));
  const p = await saveProject({ ...p0, picking: { items: all, checkedBy: 'Ana', checkedAt: '2026-12-16T10:00:00.000Z' } });
  const v = await open(p);
  expect($('.pl-confirmed').textContent).toBe('Conferido ✓ por Ana');
  btn('cab:rede20', 'falta').click();
  expect($('.pl-confirmed')).toBeNull();
  await v.settled();
  expect((await getProject(p.id))!.picking.checkedBy).toBeNull();
});

test('Enviar faltas: desativado sem faltas; texto com uma falta', async () => {
  const p = await composite();
  await open(p);
  const send = $<HTMLButtonElement>('#pl-faltas');
  expect(send.textContent).toBe('Enviar faltas');
  expect(send.disabled).toBe(true);

  const it = itemsOf(p).find((i) => i.key === 'cab:rede20')!;
  btn('cab:rede20', 'falta').click();
  btn('cab:rede20', 'more').click();
  expect(send.disabled).toBe(false);
  send.click();
  await until(() => shared.length === 1);
  expect(shared[0]).toBe(`Faltas — IAPMEI Batalha\n- ${it.name}: 2 de ${it.qty}`);
  await until(() => $('.toast__msg')?.textContent === 'Faltas copiadas');
});

test('faltasText: uma linha por falta, na ordem da lista', () => {
  const p0 = newProject({ name: 'X', screens: [{ wM: 5, hM: 3 }] });
  const items = itemsOf(p0);
  const p = { ...p0, picking: { ...p0.picking, items: { 'scr:caixas': { status: 'falta' as const, missing: 3 }, 'scr:tiles': { status: 'falta' as const, missing: 1 } } } };
  expect(faltasText(p, items)).toBe(`Faltas — X\n- Tiles 500×500mm: 1 de 60\n- Caixas de tiles: 3 de 8`);
});

test('separadores: setas, Home e End mudam de separador e de painel', async () => {
  const p = await composite();
  await open(p);
  const tab = (id: string) => $<HTMLButtonElement>(`#pl-tab-${id}`);
  tab('lista').focus();
  tab('lista').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(tab('plano').getAttribute('aria-selected')).toBe('true');
  expect(document.activeElement).toBe(tab('plano'));
  expect(tab('plano').tabIndex).toBe(0);
  expect(tab('lista').tabIndex).toBe(-1);
  expect($<HTMLElement>('#pl-panel-lista').hidden).toBe(true);
  expect($<HTMLElement>('#pl-panel-plano').hidden).toBe(false);
  expect($('#pl-panel-plano .plan2d--plan')).not.toBeNull();
  tab('plano').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  expect(tab('power').getAttribute('aria-selected')).toBe('true');
  tab('power').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(tab('lista').getAttribute('aria-selected')).toBe('true');
  tab('lista').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  expect(tab('power').getAttribute('aria-selected')).toBe('true');
  tab('power').dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  expect(tab('lista').getAttribute('aria-selected')).toBe('true');
  tab('sinal').click();
  expect($<HTMLElement>('#pl-panel-sinal').hidden).toBe(false);
  expect($('[role="tabpanel"]:not([hidden])').getAttribute('aria-labelledby')).toBe('pl-tab-sinal');
});

test('Editar: muda um ecrã; quantidades alteradas perdem o ✓ e o Pronto; o resto mantém', async () => {
  const p0 = newProject({ name: 'Editar', screens: [{ wM: 5, hM: 3 }, { wM: 3, hM: 2 }], routing: 4 });
  const all = Object.fromEntries(itemsOf(p0).map((i) => [i.key, { status: 'done' as const }]));
  const p = await saveProject({ ...p0, picking: { items: all, checkedBy: 'Rui', checkedAt: '2026-12-16T10:00:00.000Z' } });
  const v = await open(p);
  $<HTMLButtonElement>('#pl-edit').click();
  await until(() => !!$('[role="dialog"]'));
  const w = $<HTMLInputElement>('.scr-row [data-dim="w"]');
  w.value = '5,5';
  w.dispatchEvent(new Event('input', { bubbles: true }));
  w.dispatchEvent(new Event('blur'));
  $<HTMLButtonElement>('#pf-save').click();
  await until(() => $('.pl-meta')?.textContent?.includes('90 tiles') ?? false);
  await v.settled();
  const saved = (await getProject(p.id))!;
  expect(saved.screens[0]).toEqual({ wM: 5.5, hM: 3 });
  expect(saved.picking.checkedBy).toBeNull();
  expect(saved.picking.items['scr:tiles']).toEqual({ status: 'todo', changed: true });
  expect(saved.picking.items['ctrl:unidades']).toEqual({ status: 'done' });
  expect(row('scr:tiles').querySelector('.item__changed')!.textContent).toBe('quantidade alterada');
  expect(btn('ctrl:unidades', 'done').getAttribute('aria-pressed')).toBe('true');
  expect($('#pl-conferir')).not.toBeNull();
});

test('Plano/Sinal/Power: desenhados ao abrir o separador e redesenhados depois de Editar', async () => {
  const p = await composite();
  const v = await open(p);
  // Só a Lista é desenhada ao abrir.
  expect($$('.plan2d')).toHaveLength(0);
  $<HTMLButtonElement>('#pl-tab-plano').click();
  expect($$('#pl-panel-plano .plan2d')).toHaveLength(1);
  expect($$('#pl-panel-plano rect.scr')).toHaveLength(2);
  expect($$('#pl-panel-sinal .plan2d')).toHaveLength(0);
  $<HTMLButtonElement>('#pl-tab-sinal').click();
  // 5×3 + 3×2 → 60 + 24 tiles; circuitos 0..(n−1) em ordem global.
  expect($$('#pl-panel-sinal rect.tile')).toHaveLength(84);
  $<HTMLButtonElement>('#pl-tab-power').click();
  expect($$('#pl-panel-power rect.tile.ph-0').length).toBeGreaterThan(0);
  // Voltar ao Plano não duplica.
  $<HTMLButtonElement>('#pl-tab-plano').click();
  expect($$('#pl-panel-plano .plan2d')).toHaveLength(1);

  $<HTMLButtonElement>('#pl-edit').click();
  await until(() => !!$('[role="dialog"]'));
  const w = $<HTMLInputElement>('.scr-row [data-dim="w"]');
  w.value = '5,5';
  w.dispatchEvent(new Event('input', { bubbles: true }));
  w.dispatchEvent(new Event('blur'));
  $<HTMLButtonElement>('#pf-save').click();
  await until(() => $('.pl-meta')?.textContent?.includes('90 tiles') ?? false);
  await v.settled();
  // Continua no Plano, já com a largura nova.
  expect($<HTMLElement>('#pl-panel-plano').hidden).toBe(false);
  expect($$('#pl-panel-plano .lbl-w').map((t) => t.textContent)).toEqual(['5,5 m', '3 m']);
  $<HTMLButtonElement>('#pl-tab-sinal').click();
  expect($$('#pl-panel-sinal rect.tile')).toHaveLength(90);
});

test('registo danificado: não rebenta, mostra "Projeto inválido" e Voltar', async () => {
  const broken = { ...newProject({ name: 'Danificado', screens: [{ wM: 2, hM: 1 }] }), picking: { items: null } };
  await set(broken.id, broken, projectStore);
  view = mountSetupProject(root, broken.id, { catalog });
  await view.ready;
  expect($('.pl-title').textContent).toBe('Danificado');
  expect($('.pl-notice__title').textContent).toBe('Projeto inválido');
  const back = $$<HTMLAnchorElement>('a[href="#setup"]').map((a) => a.textContent);
  expect(back).toContain('Voltar');
  expect($('.item')).toBeNull();
});

test('projeto inexistente: aviso e Voltar', async () => {
  view = mountSetupProject(root, 'nao-existe', { catalog });
  await view.ready;
  expect($('.pl-notice__title').textContent).toBe('Projeto não encontrado');
  expect($('.pl-notice a').getAttribute('href')).toBe('#setup');
});

test('Partilhar no cabeçalho abre a folha "Partilhar projeto"; link grande não copia', async () => {
  const p = await composite({ name: 'X'.repeat(10) });
  const writeText = async (_t: string) => {
    shared.push(_t);
  };
  view = mountSetupProject(root, p.id, { catalog, shareSheet: { baseUrl: 'https://led.smartvideo.tech/', nav: { clipboard: { writeText } as unknown as Clipboard } as Pick<Navigator, 'share' | 'clipboard'> } });
  await view.ready;
  const btn = $<HTMLButtonElement>('#pl-share');
  expect(btn.getAttribute('aria-label')).toBe('Partilhar');
  expect(btn.closest('.pl-head')).not.toBeNull();
  btn.click();
  await until(() => !!document.querySelector('#sh-copy'));
  expect($('.sheet__title').textContent).toBe('Partilhar projeto');
  $<HTMLButtonElement>('#sh-copy').click();
  await until(() => shared.length === 1);
  expect(shared[0]!.startsWith('https://led.smartvideo.tech/#p=')).toBe(true);
});

test('PDF projeto: gera com o projeto e o estado atuais; erro → aviso', async () => {
  savePdf.mockClear();
  const p = await composite();
  await open(p);
  btn('scr:tiles', 'done').click();
  const pdf = $<HTMLButtonElement>('#pl-pdf');
  expect(pdf.disabled).toBe(false);
  pdf.click();
  pdf.click(); // duplo clique: um só PDF
  await until(() => $('.toast__msg')?.textContent === 'PDF gerado');
  expect(savePdf).toHaveBeenCalledTimes(1);
  const [proj, res] = savePdf.mock.calls[0]! as [Project, { tt: number }];
  expect(proj.id).toBe(p.id);
  expect(proj.picking.items['scr:tiles']?.status).toBe('done');
  expect(res.tt).toBe(itemsOf(p).find((i) => i.key === 'scr:tiles')!.qty);

  savePdf.mockRejectedValueOnce(new Error('falhou'));
  pdf.click();
  await until(() => $('.toast__msg')?.textContent === 'Não foi possível gerar o PDF');
});

test('PDF projeto: desativado num projeto sem ecrãs', async () => {
  const p = await saveProject(newProject({ name: 'Vazio', screens: [] }));
  await open(p);
  expect($<HTMLButtonElement>('#pl-pdf').disabled).toBe(true);
});

test('faltasText: projeto sem nome usa "Sem nome"', () => {
  const p0 = newProject({ name: '', screens: [{ wM: 5, hM: 3 }] });
  const items = itemsOf(p0);
  const p = { ...p0, picking: { ...p0.picking, items: { 'scr:tiles': { status: 'falta' as const, missing: 2 } } } };
  expect(faltasText(p, items).split('\n')[0]).toBe('Faltas — Sem nome');
});

test('Conferido só aparece com checkedBy E o projeto ainda Pronto', async () => {
  // checkedBy gravado mas com itens por separar (registo antigo/importado): não mostra "Conferido".
  const p0 = newProject({ name: 'Meio', screens: [{ wM: 5, hM: 3 }] });
  const p = await saveProject({ ...p0, picking: { items: {}, checkedBy: 'Ana', checkedAt: '2026-12-16T10:00:00.000Z' } });
  await open(p);
  expect($('.pl-confirmed')).toBeNull();
  expect($<HTMLButtonElement>('#pl-conferir').disabled).toBe(true);
  expect($('.pl-prog').classList.contains('pl-prog--ok')).toBe(false);
});

test('onChange: avisa depois de gravar cada alteração (o painel largo atualiza a lista)', async () => {
  const p = await composite();
  const onChange = vi.fn();
  view = mountSetupProject(root, p.id, { catalog, onChange });
  await view.ready;
  btn('scr:tiles', 'done').click();
  await view.settled();
  await until(() => onChange.mock.calls.length === 1);
  expect((await getProject(p.id))!.picking.items['scr:tiles']).toEqual({ status: 'done' });
});

test('Apagar projeto: confirmação com o nome; Apagar apaga, avisa e volta ao Setup', async () => {
  const p = await composite();
  window.location.hash = '#setup/' + p.id;
  await open(p);
  const del = $<HTMLButtonElement>('#pl-delete');
  expect(del.getAttribute('aria-label')).toBe('Apagar projeto');
  del.click();
  await until(() => !!$('[role="dialog"]'));
  expect($('.sheet__title').textContent).toBe('Apagar «IAPMEI Batalha»?');
  expect($('.sheet__body').textContent).toBe('Esta ação não pode ser anulada.');
  expect($$('.sheet__act').map((b) => b.textContent)).toEqual(['Cancelar', 'Apagar']);
  expect($('#pd-go').classList.contains('btn-danger')).toBe(true);
  $<HTMLButtonElement>('#pd-go').click();
  await until(() => window.location.hash === '#setup');
  expect(await getProject(p.id)).toBeUndefined();
  expect(document.body.textContent).toContain('Projeto apagado');
  window.location.hash = '';
});

test('Apagar projeto: Cancelar mantém o projeto', async () => {
  const p = await composite();
  window.location.hash = '#setup/' + p.id;
  await open(p);
  $<HTMLButtonElement>('#pl-delete').click();
  await until(() => !!$('[role="dialog"]'));
  $<HTMLButtonElement>('#pd-cancel').click();
  await until(() => !document.body.classList.contains('sheet-open'));
  expect(window.location.hash).toBe('#setup/' + p.id);
  expect((await getProject(p.id))?.name).toBe('IAPMEI Batalha');
  // Continua a dar para marcar itens (a página não ficou presa em "ocupada").
  btn('scr:tiles', 'done').click();
  await view!.settled();
  expect((await getProject(p.id))!.picking.items['scr:tiles']?.status).toBe('done');
  window.location.hash = '';
});

// ---- Projetos feitos no Draw (layout)
/** L 3 × 2 + 1 (5 tiles) e um tile solto: 2 ecrãs, 6 tiles reais. */
const L_LAYOUT: Layout = { cols: 24, rows: 12, cells: [0, 1, 2, 24, 25, 30], maxPort: 16, pack: 'h' };

async function drawProject(): Promise<Project> {
  return saveProject(
    newProject({ name: 'Draw L', brandId: 'reto', layout: L_LAYOUT, screens: layoutToScreens(L_LAYOUT), createdBy: 'draw', source: { kind: 'draw', at: '2026-12-17T10:00:00.000Z' } }),
  );
}

test('projeto do Draw: "Abrir no Draw" leva a #draw/<id> e a meta diz "forma livre"', async () => {
  const p = await drawProject();
  await open(p);
  expect($('.pl-meta').textContent).toContain('6 tiles · forma livre');
  const go = $<HTMLButtonElement>('#pl-draw');
  expect(go.textContent).toContain('Abrir no Draw');
  // Telemóvel: o mesmo destino no fim da lista (alvo de 44 px), como "Apagar projeto".
  expect($('#pl-draw-foot').textContent).toBe('Abrir no Draw');
  go.click();
  expect(window.location.hash).toBe('#draw/' + p.id);
  window.location.hash = '';
});

test('projeto sem layout não tem "Abrir no Draw" nem "forma livre"', async () => {
  const p = await composite();
  await open(p);
  expect($('#pl-draw')).toBeNull();
  expect($('#pl-draw-foot')).toBeNull();
  expect($('.pl-meta').textContent).not.toContain('forma livre');
});

test('cartão: origem "criado no Draw" e tiles reais do layout', async () => {
  const p = await drawProject();
  expect(originText(p)).toBe('criado no Draw');
  expect(originText({ ...p, source: undefined })).toBe('criado no Draw');
  const card = projectCard(summarize(p, catalog));
  expect(card.querySelector('.pcard__note')!.textContent).toBe('criado no Draw');
  expect(card.querySelector('.pcard__meta')!.textContent).toContain('2 ecrãs · 6 tiles');
});

test('Apagar projeto: Esc durante a eliminação em curso não liberta o botão (busy mantém-se até terminar)', async () => {
  const projects = await import('../src/storage/projects');
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const spy = vi.spyOn(projects, 'deleteProject').mockImplementation(() => gate);
  try {
    const p = await drawProject();
    window.location.hash = '#setup/' + p.id;
    await open(p);
    $<HTMLButtonElement>('#pl-delete').click();
    await until(() => !!$('[role="dialog"]'));
    $<HTMLButtonElement>('#pd-go').click();
    await until(() => spy.mock.calls.length === 1);
    // Esc com a eliminação ainda a decorrer: a folha fecha, a página continua "ocupada".
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await until(() => !$('[role="dialog"]'));
    $<HTMLButtonElement>('#pl-draw').click();
    expect(window.location.hash).toBe('#setup/' + p.id);
    $<HTMLButtonElement>('#pl-delete').click();
    await new Promise((r) => setTimeout(r, 20));
    expect($('[role="dialog"]')).toBeNull();
    // Terminada a eliminação, a página volta a responder.
    release();
    await until(() => window.location.hash === '#setup');
    await until(() => document.body.textContent?.includes('Projeto apagado') ?? false);
    $<HTMLButtonElement>('#pl-draw').click();
    expect(window.location.hash).toBe('#draw/' + p.id);
  } finally {
    release();
    spy.mockRestore();
    window.location.hash = '';
  }
});

test('projeto do Draw com ligações manuais incompletas: aviso "tiles por ligar" no cabeçalho (is-warn)', async () => {
  const layout: Layout = { ...L_LAYOUT, manual: [[0, 1, 2]] };
  const p = await saveProject(
    newProject({ name: 'Draw manual', brandId: 'reto', layout, screens: layoutToScreens(layout), createdBy: 'draw', source: { kind: 'draw', at: '2026-12-17T10:00:00.000Z' } }),
  );
  await open(p);
  const warn = $('#pl-unlinked');
  expect(warn.textContent).toBe('2 tiles por ligar — sem circuito nem porta');
  expect(warn.classList.contains('is-warn')).toBe(true);
  // A meta (primeira linha) não muda.
  expect($('.pl-meta').textContent).toContain('6 tiles · forma livre');
  window.location.hash = '';
});

test('projeto do Draw sem manual, ou com todos os tiles ligados: sem aviso', async () => {
  const p = await drawProject();
  await open(p);
  expect($('#pl-unlinked')).toBeNull();
  const full: Layout = { ...L_LAYOUT, cells: [0, 1, 2], manual: [[0, 1, 2]] };
  const q = await saveProject(newProject({ name: 'Cheio', brandId: 'reto', layout: full, screens: layoutToScreens(full), createdBy: 'draw' }));
  await open(q);
  expect($('#pl-unlinked')).toBeNull();
  window.location.hash = '';
});

// ---- Ecrã sem circuitos no Setup (ligações manuais incompletas)
test.each([
  ['parcial no 1.º ecrã', [[25, 24]], 0],
  ['parcial no 2.º ecrã (o 1.º fica em serpentina)', [[10, 11]], 1],
])('Setup abre projeto do Draw com tiles por ligar (%s): sem rebentar, com aviso e linha de picking', async (_n, manual, linked) => {
  const layout: Layout = { cols: 24, rows: 12, cells: [0, 1, 10, 11, 24, 25, 34, 35], maxPort: 16, pack: 'h', manual };
  const p = await saveProject(newProject({ name: 'Parcial', brandId: 'reto', layout, screens: layoutToScreens(layout), createdBy: 'draw', routing: 3 }));
  const r = projectResult(p, catalog);
  expect(r.unlinked).toBe(2);
  expect(r.screens[1 - linked]!.circuits).toBe(1);
  expect(r.circuits.length).toBe(2);
  await open(p);
  expect($('#pl-unlinked').textContent).toBe('2 tiles por ligar — sem circuito nem porta');
  // Aviso na picking list (não conta para o progresso) e as três vistas 2D desenham sem erro.
  const warn = $('.item--warn[data-key="layout:porligar"]');
  expect(warn.textContent).toContain('Tiles por ligar');
  expect(warn.textContent).toContain('sem circuito nem porta — liga-os no Draw');
  expect(warn.textContent).toContain('2 tiles');
  expect(progress()).toBe(`separados 0 de ${pickingRows(pickingItems(r, catalog)).length}`);
  for (const tab of ['plano', 'sinal', 'power']) $<HTMLButtonElement>(`#pl-tab-${tab}`).click();
  window.location.hash = '';
});

// ---- C-2: projetos do Draw guardados pela 2.1.0 mudam de quantidades ao abrir
/** Ponte por cima: braços de 4 tiles ligados pelo tile do topo. Paridade pura: 2 circuitos; com sentido por coluna: 1. */
const BRIDGE: Layout = { cols: 24, rows: 12, cells: [0, 1, 2, 24, 26, 48, 50, 72, 74], maxPort: 16, pack: 'h' };

function qtys(p: Project, legacy: boolean): Record<string, number> {
  const r = compute({ ...projectInput(p), legacyRouting: legacy }, catalog);
  return Object.fromEntries(pickingItems(r, catalog).filter((i) => !i.warn).map((i) => [i.key, i.qty]));
}

async function bridgeProject(partial: Partial<Project> = {}): Promise<Project> {
  const base = newProject({ name: 'Ponte', brandId: 'reto', layout: BRIDGE, screens: layoutToScreens(BRIDGE), createdBy: 'draw', ...partial });
  const old = qtys(base, true);
  const done = Object.fromEntries(Object.keys(old).map((k) => [k, { status: 'done' as const }]));
  return saveProject({ ...base, picking: { items: done, checkedBy: 'Ana', checkedAt: '2026-12-01T10:00:00.000Z' } });
}

test('C-2: projeto 2.1.0 (sem routing) com quantidades que mudaram: ✓ limpo nas linhas alteradas, "mudou", Pronto perde o conferido e fica marcado', async () => {
  const p = await bridgeProject();
  const oldQ = qtys(p, true);
  const newQ = qtys(p, false);
  const changed = Object.keys(oldQ).filter((k) => oldQ[k] !== newQ[k]);
  expect(changed.length).toBeGreaterThan(0);
  expect(p.routing).toBeUndefined();

  await open(p);
  await view!.settled();
  const saved = (await getProject(p.id))!;
  expect(saved.routing).toBe(4);
  expect(saved.picking.checkedBy).toBeNull();
  for (const [k, e] of Object.entries(saved.picking.items)) {
    if (changed.includes(k)) expect(e).toEqual({ status: 'todo', changed: true });
    else expect(e.status).toBe('done');
  }
  // Marcado: voltar a marcar e reabrir não volta a limpar nada.
  const k0 = changed[0]!;
  await saveProject({ ...saved, picking: { ...saved.picking, items: { ...saved.picking.items, [k0]: { status: 'done' } } } });
  view!.destroy();
  await open(p);
  await view!.settled();
  expect((await getProject(p.id))!.picking.items[k0]).toEqual({ status: 'done' });
  window.location.hash = '';
});

test('C-2: projeto já marcado (routing 4), sem desenho ou com manual completo não é revalidado', async () => {
  const marked = await bridgeProject({ routing: 4 });
  await open(marked);
  await view!.settled();
  const same = (await getProject(marked.id))!;
  expect(same.picking.checkedBy).toBe('Ana');
  expect(Object.values(same.picking.items).every((e) => e.status === 'done')).toBe(true);
  view!.destroy();

  // redundancy 'none': com 'ports' a regra de backups da 2.2 muda a controladora (1 unidade em vez de 2) e revalidaria o picking.
  const manual = await bridgeProject({ redundancy: 'none', layout: { ...BRIDGE, manual: [[0, 24, 48, 72], [1, 2, 26, 50, 74]] } });
  await open(manual);
  await view!.settled();
  const m = (await getProject(manual.id))!;
  expect(m.routing).toBe(4);
  expect(m.picking.checkedBy).toBe('Ana');
  window.location.hash = '';
});

test('2.2: projeto Calculator (sem desenho) com redundância Portas e 8 cadeias: 2 unidades → 1, revalida e grava routing 4', async () => {
  // 8 × 3 m = 16 colunas de 6 tiles, 2 colunas por circuito (≤ 16 tiles) → 8 circuitos numa MCTRL 4K (16 portas):
  // 2.1.2 = 1 main + 1 backup unit; 2.2 = backups nas portas livres da mesma unidade.
  const base = newProject({ name: 'Calc 8 cadeias', brandId: 'reto', controllerId: 'mctrl4k', redundancy: 'ports', screens: [{ wM: 8, hM: 3 }] });
  expect(projectResult(base, catalog).circuits).toHaveLength(8);
  const old = pickingRows(pickingItems(compute({ ...projectInput(base), legacyRouting: 3 }, catalog), catalog));
  const oldUnits = old.find((i) => i.key === 'ctrl:unidades')!.qty;
  const done = Object.fromEntries(old.map((i) => [i.key, { status: 'done' as const }]));
  const p = await saveProject({ ...base, picking: { items: done, checkedBy: 'Ana', checkedAt: '2026-12-01T10:00:00.000Z' } });
  expect(p.routing).toBeUndefined();
  expect(oldUnits).toBe(2);

  await open(p);
  await view!.settled();
  const saved = (await getProject(p.id))!;
  expect(saved.routing).toBe(4);
  expect(saved.picking.items['ctrl:unidades']).toEqual({ status: 'todo', changed: true });
  expect(saved.picking.checkedBy).toBeNull();
  expect(row('ctrl:unidades').querySelector('.item__qty')!.textContent).toBe('1 un');
  window.location.hash = '';
});

test('2.2: projeto do Draw com controllerId r5 mostra MCTRL R5 na picking list e a regra com portas livres; splitter com unidade backup', async () => {
  // 3 colunas de 16 tiles (3 circuitos) numa MCTRL R5 (8 portas): 8 − 3 ≥ 3 → backups nas portas livres da mesma unidade.
  const rect = (n: number) => Array.from({ length: n * 16 }, (_, i) => Math.floor(i / 16) * 24 + (i % 16));
  const mk = (n: number): Layout => ({ cols: 24, rows: 12, cells: rect(n), maxPort: 16, pack: 'h', controllerId: 'r5', redundancy: 'ports' });
  const small = await saveProject(newProject({ name: 'R5', brandId: 'reto', layout: mk(3), screens: layoutToScreens(mk(3)), createdBy: 'draw', routing: 4 }));
  await open(small);
  expect(row('ctrl:unidades').querySelector('.item__name')!.textContent).toBe('Controladoras NovaStar MCTRL R5');
  expect(row('ctrl:unidades').querySelector('.item__rule')!.textContent).toBe('8 portas · 3 main + 3 backup na mesma unidade');
  expect($$('.item[data-key="ctrl:splitter"]')).toHaveLength(0);
  view!.destroy();
  // 5 circuitos: 8 − 5 < 5 → unidade backup 1:1 e splitter na lista.
  const big = await saveProject(newProject({ name: 'R5 grande', brandId: 'reto', layout: mk(5), screens: layoutToScreens(mk(5)), createdBy: 'draw', routing: 4 }));
  await open(big);
  expect(row('ctrl:splitter').querySelector('.item__name')!.textContent).toBe('Splitter HDMI/DP');
  expect(row('ctrl:splitter').querySelector('.item__qty')!.textContent).toBe('1 un');
  window.location.hash = '';
});
