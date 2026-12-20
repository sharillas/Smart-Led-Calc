import 'fake-indexeddb/auto';
import { clear } from 'idb-keyval';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { layoutToScreens } from '../src/core/layout';
import type { Layout } from '../src/core/types';
import { brandById, defaultController, getCatalog } from '../src/data/catalog';
import { projectStore } from '../src/storage/db';
import { projectItems } from '../src/storage/project-input';
import { getProject, newProject, saveProject, type Project } from '../src/storage/projects';
import { openSendToSetup } from '../src/ui/draw/send-sheet';
import { createDrawStore, DRAW_KEY } from '../src/ui/draw/store';
import { mountDraw } from '../src/ui/draw/view';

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

function memStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

function type(input: HTMLInputElement, v: string): void {
  input.value = v;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Forma do artboard: L (60 tiles, caixa 12 × 9) + pilar 2 × 8 → 76 tiles, ecrãs 6 × 4,5 m e 1 × 4 m. */
const ARTBOARD: number[] = (() => {
  const on: number[] = [];
  for (let r = 2; r < 5; r++) for (let c = 2; c < 14; c++) on.push(r * 24 + c);
  for (let r = 5; r < 11; r++) for (let c = 2; c < 6; c++) on.push(r * 24 + c);
  for (let r = 3; r < 11; r++) for (let c = 18; c < 20; c++) on.push(r * 24 + c);
  return on.sort((a, b) => a - b);
})();
const layoutOf = (cells: number[]): Layout => ({ cols: 24, rows: 12, cells: [...cells], maxPort: 16, pack: 'h' });
/** Os 4 tiles da coluna 13 (fim do braço do L). */
const ERASE = [2 * 24 + 13, 3 * 24 + 13, 4 * 24 + 13, 2 * 24 + 12];
const reto = brandById(catalog, 'reto').short;

let root: HTMLElement;
let storage: Storage;
let view: { destroy(): void } | null = null;

beforeEach(async () => {
  await clear(projectStore);
  storage = memStorage();
  location.hash = '';
  root = document.createElement('div');
  document.body.append(root);
});
afterEach(() => {
  view?.destroy();
  view = null;
  document.body.replaceChildren();
  document.body.className = '';
});

function store(cells: number[] = ARTBOARD, name = 'IAPMEI Batalha') {
  return createDrawStore({ layout: layoutOf(cells), brandId: 'reto', name }, storage, catalog);
}

/** Projeto feito no Draw, com tudo separado (✓). */
async function drawProject(cells: number[] = ARTBOARD): Promise<Project> {
  const layout = layoutOf(cells);
  const p = newProject({ name: 'Feira', client: 'CNEMA', brandId: 'reto', layout, screens: layoutToScreens(layout), createdBy: 'draw', routing: 4, source: { kind: 'draw', at: '2026-12-17T10:00:00.000Z' } });
  const done = Object.fromEntries(projectItems(p, catalog).filter((i) => !i.warn).map((i) => [i.key, { status: 'done' as const }]));
  return saveProject({ ...p, picking: { items: done, checkedBy: null, checkedAt: null } });
}

test('folha "Enviar para o Setup": campos, resumo, Criar projeto e CSP limpa', () => {
  void openSendToSetup(store().get(), null);
  expect($('.sheet__title').textContent).toBe('Enviar para o Setup');
  const labels = $$('[role="dialog"] .label').map((l) => l.textContent);
  for (const l of ['Nome do projeto', 'Cliente', 'Data do evento', 'Montagem']) expect(labels).toContain(l);
  // 2.2: a redundância (e a controladora) escolhem-se na Cablagem do Draw; a folha já não as pergunta.
  expect(labels).not.toContain('Redundância');
  expect($('[data-red]')).toBeNull();
  expect($('#sd-red-fld')).toBeNull();
  expect($<HTMLInputElement>('#sd-name').value).toBe('IAPMEI Batalha');
  expect($('#sd-summary').textContent).toBe(`2 ecrãs · 76 tiles · ${reto}`);
  expect($('[data-mount="chao"]').getAttribute('aria-pressed')).toBe('true');
  expect($('#sd-go').textContent).toBe('Criar projeto');
  expect($('#sd-note')).toBeNull();
  expect(document.body.innerHTML).not.toMatch(/ on\w+=/);
  expect($$('.sheet-scrim [style]').length).toBe(0);
});

test('erro a preparar o projeto: toast "Não foi possível guardar o projeto", erro na consola e a folha fica aberta', async () => {
  const existing = await drawProject();
  const err = vi.spyOn(console, 'error').mockImplementation(() => {});
  // Registo danificado: sem picking, a revalidação falha dentro de build().
  const s = openSendToSetup(store().get(), { ...existing, picking: null as unknown as Project['picking'] });
  $<HTMLButtonElement>('#sd-go').click();
  expect($('.toast__msg').textContent).toBe('Não foi possível guardar o projeto');
  expect(err).toHaveBeenCalled();
  expect($('#sd-go')).not.toBeNull();
  err.mockRestore();
  $<HTMLButtonElement>('#sd-cancel').click();
  expect(await s).toBeNull();
});

test('nome obrigatório; Cancelar devolve null', async () => {
  const s = openSendToSetup(store([0, 1], '').get(), null);
  expect($('#sd-summary').textContent).toBe(`1 ecrã · 2 tiles · ${reto}`);
  $<HTMLButtonElement>('#sd-go').click();
  expect($('#sd-name-err').hidden).toBe(false);
  expect($('#sd-name-err').textContent).toBe('Indica um nome');
  $<HTMLButtonElement>('#sd-cancel').click();
  expect(await s).toBeNull();
});

test('criar pelo Draw: projeto com layout e ecrãs derivados, toast, #setup/<id> e rascunho limpo', async () => {
  const st = store();
  // 2.2: a controladora e a redundância escolhidas na Cablagem seguem para o projeto (e ficam no layout).
  st.setController('r5');
  st.setRedundancy('ports');
  view = mountDraw(root, { catalog, store: st });
  const send = root.querySelector<HTMLButtonElement>('#dw-send')!;
  expect(send.textContent).toBe('Enviar para o Setup');
  send.click();
  send.click(); // duplo toque: uma folha só
  await until(() => !!$('#sd-go'));
  await new Promise((r) => setTimeout(r, 20));
  expect($$('[role="dialog"]').length).toBe(1);
  type($('#sd-client'), 'IAPMEI');
  type($('#sd-date'), '2027-01-14');
  $<HTMLButtonElement>('[data-mount="suspenso"]').click();
  $<HTMLButtonElement>('#sd-go').click();
  await until(() => location.hash.startsWith('#setup/'));
  const id = decodeURIComponent(location.hash.slice('#setup/'.length));
  const p = (await getProject(id))!;
  expect(p.name).toBe('IAPMEI Batalha');
  expect(p.client).toBe('IAPMEI');
  expect(p.eventDate).toBe('2027-01-14');
  expect(p.mount).toBe('suspenso');
  expect(p.redundancy).toBe('ports');
  expect(p.brandId).toBe('reto');
  expect(p.controllerId).toBe('r5');
  expect(p.layout?.controllerId).toBe('r5');
  expect(p.layout?.redundancy).toBe('ports');
  expect(p.layout?.cells).toEqual(ARTBOARD);
  expect(p.screens).toEqual([
    { wM: 6, hM: 4.5 },
    { wM: 1, hM: 4 },
  ]);
  expect(p.createdBy).toBe('draw');
  expect(p.routing).toBe(4);
  expect(p.schema).toBe(2);
  expect(p.source?.kind).toBe('draw');
  expect($('.toast__msg').textContent).toBe('Projeto criado');
  expect(st.get().layout.cells).toEqual([]);
  expect(st.get().name).toBe('');
  expect(storage.getItem(DRAW_KEY)).toBeNull();
});

test('atualizar: quantidade igual mantém ✓, quantidade nova volta a "por separar" (changed)', async () => {
  const existing = await drawProject();
  const cells = ARTBOARD.filter((c) => !ERASE.includes(c));
  const s = openSendToSetup(store(cells, '').get(), existing);
  expect($('.sheet__title').textContent).toBe('Atualizar no Setup');
  expect($<HTMLInputElement>('#sd-name').value).toBe('Feira');
  expect($<HTMLInputElement>('#sd-client').value).toBe('CNEMA');
  expect($('#sd-go').textContent).toBe('Atualizar projeto');
  expect($('#sd-note').textContent).toBe("Mantém o que já está separado; os itens cuja quantidade mudar voltam a 'por separar'.");
  $<HTMLButtonElement>('#sd-go').click();
  const p = (await s)!;
  expect(p.id).toBe(existing.id);
  expect(p.createdAt).toBe(existing.createdAt);
  expect(p.layout?.cells.length).toBe(72);
  expect(p.screens).toEqual(layoutToScreens(p.layout!));
  expect(p.picking.items['scr:tiles']).toEqual({ status: 'todo', changed: true });
  expect(Object.values(p.picking.items).some((e) => e.status === 'done')).toBe(true);
});

test('atualizar: a controladora e a redundância do layout vão para o projeto, sem a folha as perguntar', async () => {
  const existing = await drawProject();
  expect(existing.redundancy).toBe('ports');
  const st = store();
  st.setController('r5');
  st.setRedundancy('none');
  const s = openSendToSetup(st.get(), existing);
  expect($('[data-red]')).toBeNull();
  $<HTMLButtonElement>('#sd-go').click();
  const p = (await s)!;
  expect(p.controllerId).toBe('r5');
  expect(p.redundancy).toBe('none');
  expect(p.layout?.controllerId).toBe('r5');
  expect(p.layout?.redundancy).toBe('none');
  expect(p.routing).toBe(4);
});

test('atualizar sem escolha no layout: mantém a controladora e a redundância do projeto', async () => {
  const base = await drawProject();
  const existing = { ...base, controllerId: 'r5', redundancy: 'unit' as const };
  const s = openSendToSetup(store().get(), existing);
  $<HTMLButtonElement>('#sd-go').click();
  const p = (await s)!;
  expect(p.controllerId).toBe('r5');
  expect(p.redundancy).toBe('unit');
  expect(p.layout?.redundancy).toBe('unit');
});

test('#draw/<id>: traz a controladora e a redundância do projeto quando o desenho não as tem; o desenho manda se as tem', async () => {
  const base = await drawProject();
  const p = await saveProject({ ...base, controllerId: 'r5', redundancy: 'unit' });
  const st = createDrawStore({}, storage, catalog);
  view = mountDraw(root, { catalog, store: st, projectId: p.id });
  await until(() => st.get().layout.cells.length === 76);
  expect(st.get().layout.controllerId).toBe('r5');
  expect(st.get().layout.redundancy).toBe('unit');
  view.destroy();
  view = null;
  document.body.replaceChildren();
  root = document.createElement('div');
  document.body.append(root);

  const q = await saveProject({ ...base, id: 'outro', controllerId: 'r5', redundancy: 'unit', layout: { ...base.layout!, controllerId: 'mctrl4k', redundancy: 'none' } });
  const st2 = createDrawStore({}, memStorage(), catalog);
  view = mountDraw(root, { catalog, store: st2, projectId: q.id });
  await until(() => st2.get().layout.cells.length === 76);
  expect(st2.get().layout.controllerId).toBe('mctrl4k');
  expect(st2.get().layout.redundancy).toBe('none');
});

test('atualizar sem mudanças mantém tudo separado', async () => {
  const existing = await drawProject();
  const s = openSendToSetup(store().get(), existing);
  $<HTMLButtonElement>('#sd-go').click();
  const p = (await s)!;
  expect(p.picking.items).toEqual(existing.picking.items);
});

test('#draw/<id>: carrega a mesa do projeto, "a editar" e "Atualizar no Setup"; o rascunho fica', async () => {
  const existing = await drawProject();
  const st = createDrawStore({}, storage, catalog);
  view = mountDraw(root, { catalog, store: st, projectId: existing.id });
  await until(() => root.querySelectorAll('.dw-cell.is-on').length === 76);
  expect(root.querySelector('#dw-editing')!.textContent).toBe('Projeto Feira · a editar');
  const send = root.querySelector<HTMLButtonElement>('#dw-send')!;
  expect(send.textContent).toBe('Atualizar no Setup');
  expect(st.get().brandId).toBe('reto');
  expect(st.get().name).toBe('Feira');
  // Apagar 4 tiles e atualizar.
  for (const c of ERASE) st.paint(c, false);
  send.click();
  await until(() => !!$('#sd-go'));
  $<HTMLButtonElement>('#sd-go').click();
  await until(() => location.hash === `#setup/${existing.id}`);
  const p = (await getProject(existing.id))!;
  expect(p.layout?.cells.length).toBe(72);
  expect(p.picking.items['scr:tiles']).toEqual({ status: 'todo', changed: true });
  expect($('.toast__msg').textContent).toBe('Projeto atualizado');
  expect(st.get().layout.cells.length).toBe(72);
});

test('#draw/<id> de um projeto sem layout: toast e volta a #draw', async () => {
  const p = await saveProject(newProject({ name: 'Manual', screens: [{ wM: 2, hM: 2 }] }));
  view = mountDraw(root, { catalog, store: createDrawStore({}, storage, catalog), projectId: p.id });
  await until(() => location.hash === '#draw');
  expect($('.toast__msg').textContent).toBe('Este projeto não foi feito no Draw');
  expect(root.querySelector<HTMLElement>('#dw-editing')!.hidden).toBe(true);
});

test('#draw/<id> com outro rascunho na mesa: pergunta; Cancelar mantém a mesa', async () => {
  const existing = await drawProject();
  const st = store([0, 1, 2], 'Outro');
  view = mountDraw(root, { catalog, store: st, projectId: existing.id });
  await until(() => !!$('#dw-replace-go'));
  expect($('.sheet__title').textContent).toBe('Substituir a mesa atual?');
  expect($('[role="dialog"] .sheet__text').textContent).toBe('A mesa tem 3 tiles pintados que não foram enviados.');
  $<HTMLButtonElement>('#dw-replace-cancel').click();
  await until(() => location.hash === '#draw');
  expect(st.get().layout.cells).toEqual([0, 1, 2]);
  expect(st.get().name).toBe('Outro');
});

test('#draw/<id> com outro rascunho: Substituir carrega o projeto', async () => {
  const existing = await drawProject();
  const st = store([0, 1, 2], 'Outro');
  view = mountDraw(root, { catalog, store: st, projectId: existing.id });
  await until(() => !!$('#dw-replace-go'));
  $<HTMLButtonElement>('#dw-replace-go').click();
  await until(() => st.get().layout.cells.length === 76);
  expect(root.querySelector('#dw-editing')!.textContent).toBe('Projeto Feira · a editar');
});

test('#draw/<id> com a mesma mesa não pergunta', async () => {
  const existing = await drawProject();
  const st = store();
  view = mountDraw(root, { catalog, store: st, projectId: existing.id });
  await until(() => !root.querySelector<HTMLElement>('#dw-editing')!.hidden);
  expect($('#dw-replace-go')).toBeNull();
});

test('depois de Atualizar, #draw (sem id) repõe "a editar" e "Atualizar no Setup" a partir do rascunho', async () => {
  const existing = await drawProject();
  const st = createDrawStore({}, storage, catalog);
  view = mountDraw(root, { catalog, store: st, projectId: existing.id });
  await until(() => root.querySelectorAll('.dw-cell.is-on').length === 76);
  expect(st.get().editing).toEqual({ id: existing.id, name: 'Feira' });
  for (const c of ERASE) st.paint(c, false);
  root.querySelector<HTMLButtonElement>('#dw-send')!.click();
  await until(() => !!$('#sd-go'));
  type($('#sd-name'), 'Feira 2027');
  $<HTMLButtonElement>('#sd-go').click();
  await until(() => location.hash === `#setup/${existing.id}`);
  view.destroy();
  view = null;
  root.replaceChildren();
  document.body.querySelectorAll('.sheet-scrim').forEach((n) => n.remove());

  // Recarregar e ir a #draw: o rascunho traz a mesa e o projeto em edição (com o nome atualizado).
  const again = createDrawStore({}, storage, catalog);
  expect(again.get().editing).toEqual({ id: existing.id, name: 'Feira 2027' });
  view = mountDraw(root, { catalog, store: again });
  expect(root.querySelectorAll('.dw-cell.is-on')).toHaveLength(72);
  expect(root.querySelector<HTMLElement>('#dw-editing')!.hidden).toBe(false);
  expect(root.querySelector('#dw-editing')!.textContent).toBe('Projeto Feira 2027 · a editar');
  const send = root.querySelector<HTMLButtonElement>('#dw-send')!;
  expect(send.textContent).toBe('Atualizar no Setup');
  // O botão continua a atualizar o mesmo projeto.
  send.click();
  await until(() => !!$('#sd-go'));
  expect($('.sheet__title').textContent).toBe('Atualizar no Setup');
});

test('Limpar mesa apaga o contexto de edição (volta a "Enviar para o Setup")', async () => {
  const existing = await drawProject();
  const st = createDrawStore({ layout: layoutOf(ARTBOARD), brandId: 'reto', name: 'Feira', editing: { id: existing.id, name: 'Feira' } }, storage, catalog);
  view = mountDraw(root, { catalog, store: st });
  expect(root.querySelector('#dw-send')!.textContent).toBe('Atualizar no Setup');
  root.querySelector<HTMLButtonElement>('#dw-clear')!.click();
  $<HTMLButtonElement>('#dw-clear-go').click();
  expect(st.get().editing).toBeNull();
  expect(root.querySelector<HTMLElement>('#dw-editing')!.hidden).toBe(true);
  expect(root.querySelector('#dw-send')!.textContent).toBe('Enviar para o Setup');
});

test('#draw/<id> de outro projeto que o do rascunho pergunta, mesmo com a mesma mesa', async () => {
  const a = await drawProject();
  const b = await drawProject();
  const st = createDrawStore({ layout: layoutOf(ARTBOARD), brandId: 'reto', name: 'Feira', editing: { id: a.id, name: 'Feira' } }, storage, catalog);
  view = mountDraw(root, { catalog, store: st, projectId: b.id });
  await until(() => !!$('#dw-replace-go'));
  $<HTMLButtonElement>('#dw-replace-cancel').click();
  await until(() => location.hash === '#draw');
  // Cancelar: fica a mesa e o projeto do rascunho.
  expect(st.get().editing).toEqual({ id: a.id, name: 'Feira' });
});

test('projeto em edição apagado no Setup: Enviar cria um novo e limpa o contexto', async () => {
  const st = createDrawStore({ layout: layoutOf(ARTBOARD), brandId: 'reto', name: 'Feira', editing: { id: 'nao-existe', name: 'Feira' } }, storage, catalog);
  view = mountDraw(root, { catalog, store: st });
  root.querySelector<HTMLButtonElement>('#dw-send')!.click();
  await until(() => !!$('#sd-go'));
  expect($('.sheet__title').textContent).toBe('Enviar para o Setup');
  expect(st.get().editing).toBeNull();
});

test('ao abrir #draw: projeto em edição apagado no Setup → toast, mesa fica, sem "a editar"', async () => {
  const st = createDrawStore({ layout: layoutOf(ARTBOARD), brandId: 'reto', name: 'Feira', editing: { id: 'nao-existe', name: 'Feira' } }, storage, catalog);
  view = mountDraw(root, { catalog, store: st });
  await until(() => st.get().editing === null);
  expect($('.toast__msg').textContent).toBe('O projeto deixou de existir');
  expect(st.get().layout.cells).toHaveLength(76);
  expect(root.querySelector<HTMLElement>('#dw-editing')!.hidden).toBe(true);
  expect(root.querySelector('#dw-send')!.textContent).toBe('Enviar para o Setup');
  expect(JSON.parse(storage.getItem(DRAW_KEY)!).editing).toBeNull();
});

test('ao abrir #draw: projeto em edição renomeado no Setup → "a editar" com o nome atual', async () => {
  const existing = await drawProject();
  const st = createDrawStore({ layout: layoutOf(ARTBOARD), brandId: 'reto', name: 'Feira', editing: { id: existing.id, name: 'Nome antigo' } }, storage, catalog);
  view = mountDraw(root, { catalog, store: st });
  expect(root.querySelector('#dw-editing')!.textContent).toBe('Projeto Nome antigo · a editar');
  await until(() => root.querySelector('#dw-editing')!.textContent === 'Projeto Feira · a editar');
  expect(st.get().editing).toEqual({ id: existing.id, name: 'Feira' });
});

test('#draw/<id> com desenho danificado: "O projeto tem um desenho inválido" (não "não foi feito no Draw")', async () => {
  const p = await saveProject(newProject({ name: 'Danificado', layout: { ...layoutOf([0, 1]), cells: [999] }, createdBy: 'draw' }));
  view = mountDraw(root, { catalog, store: createDrawStore({}, storage, catalog), projectId: p.id });
  await until(() => location.hash === '#draw');
  expect($('.toast__msg').textContent).toBe('O projeto tem um desenho inválido');
});

test('#draw/<id> inexistente: "Projeto não encontrado"', async () => {
  view = mountDraw(root, { catalog, store: createDrawStore({}, storage, catalog), projectId: 'nao-existe' });
  await until(() => location.hash === '#draw');
  expect($('.toast__msg').textContent).toBe('Projeto não encontrado');
});

test('#draw/<id> com erro da base de dados: "Não foi possível abrir o projeto"', async () => {
  const projects = await import('../src/storage/projects');
  const spy = vi.spyOn(projects, 'getProject').mockRejectedValue(new Error('IDB indisponível'));
  const err = vi.spyOn(console, 'error').mockImplementation(() => {});
  view = mountDraw(root, { catalog, store: createDrawStore({}, storage, catalog), projectId: 'qualquer' });
  await until(() => location.hash === '#draw');
  expect($('.toast__msg').textContent).toBe('Não foi possível abrir o projeto');
  expect(err).toHaveBeenCalled();
  spy.mockRestore();
  err.mockRestore();
});

test('atualizar: checkedBy mantém-se com itens inalterados e limpa-se quando algum item muda', async () => {
  const base = await drawProject();
  const existing = await saveProject({ ...base, picking: { ...base.picking, checkedBy: 'Rui', checkedAt: '2026-12-17T11:00:00.000Z' } });
  expect((await getProject(existing.id))?.picking.checkedBy).toBe('Rui');

  // Nada mudou na mesa: continua conferido.
  const same = openSendToSetup(store().get(), existing);
  $<HTMLButtonElement>('#sd-go').click();
  const kept = (await same)!;
  expect(kept.picking.items).toEqual(existing.picking.items);
  expect(kept.picking.checkedBy).toBe('Rui');
  expect(kept.picking.checkedAt).toBe('2026-12-17T11:00:00.000Z');

  // A folha anterior sai do DOM depois da transição de saída.
  await until(() => !$('#sd-go'));
  // Mudaram quantidades: o item volta a "por separar" e a conferência cai.
  const cells = ARTBOARD.filter((c) => !ERASE.includes(c));
  const changed = openSendToSetup(store(cells, '').get(), existing);
  $<HTMLButtonElement>('#sd-go').click();
  const cleared = (await changed)!;
  expect(cleared.picking.items['scr:tiles']).toEqual({ status: 'todo', changed: true });
  expect(cleared.picking.checkedBy).toBeNull();
  expect(cleared.picking.checkedAt).toBeNull();
});

test('mesa nova sem tocar na redundancia: arranca em Portas e o projeto enviado fica com Portas', async () => {
  const st = createDrawStore({}, storage, catalog);
  expect(st.get().layout.redundancy).toBe('ports');
  for (const c of ARTBOARD) st.paint(c, true);
  const s = openSendToSetup(st.get(), null);
  type($('#sd-name'), 'Nova');
  $<HTMLButtonElement>('#sd-go').click();
  const p = (await s)!;
  expect(p.redundancy).toBe('ports');
  expect(p.layout?.redundancy).toBe('ports');
});

test('rascunho 2.1.2 (sem redundancy) restaurado: Enviar cria o projeto com Portas', async () => {
  storage.setItem(
    DRAW_KEY,
    JSON.stringify({ layout: { cols: 24, rows: 12, cells: ARTBOARD, maxPort: 16, pack: 'h' }, brandId: 'reto', tool: 'link', view: 'sinal', name: 'Velho', editing: null }),
  );
  const st = createDrawStore({}, storage, catalog);
  expect(st.get().layout.redundancy).toBe('ports');
  const s = openSendToSetup(st.get(), null);
  type($('#sd-name'), 'Velho');
  $<HTMLButtonElement>('#sd-go').click();
  const p = (await s)!;
  expect(p.redundancy).toBe('ports');
  expect(p.layout?.redundancy).toBe('ports');
});
