import 'fake-indexeddb/auto';
import { afterEach, expect, test } from 'vitest';
import { compute } from '../src/core/compute';
import { pickingItems } from '../src/core/picking';
import { getCatalog } from '../src/data/catalog';
import { newProject, type Project } from '../src/storage/projects';
import { openProjectForm } from '../src/ui/setup/form';

const catalog = getCatalog();
const tick = () => new Promise((r) => setTimeout(r, 0));
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll(s)] as T[];

afterEach(() => {
  document.body.replaceChildren();
  document.body.className = '';
});

function type(input: HTMLInputElement, v: string): void {
  input.value = v;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function blur(input: HTMLInputElement): void {
  input.dispatchEvent(new Event('blur'));
}

function track<T>(p: Promise<T>) {
  const s: { done: boolean; value?: T } = { done: false };
  void p.then((v) => {
    s.done = true;
    s.value = v;
  });
  return s;
}

const save = () => $<HTMLButtonElement>('#pf-save');

test('copy PT-PT: título, campos e ações', () => {
  void openProjectForm();
  expect($('[role="dialog"] .sheet__title').textContent).toBe('Novo projeto');
  const labels = $$('[role="dialog"] .label').map((l) => l.textContent);
  for (const l of ['Nome do projeto', 'Cliente', 'Data do evento', 'Montagem', 'Redundância', 'Controladora', 'Marca', 'Ecrãs']) expect(labels).toContain(l);
  expect($$('[data-mount]').map((b) => b.textContent)).toEqual(['Chão', 'Suspenso']);
  expect($$('[data-red]').map((b) => b.textContent)).toEqual(['Nenhuma', 'Por portas', 'Por unidade']);
  expect($$('#pf-ctrl option').length).toBe(catalog.controllers.length);
  expect($$('.brand-btn').length).toBe(4);
  expect(save().textContent).toBe('Guardar projeto');
  expect($('#pf-cancel').textContent).toBe('Cancelar');
  expect($('#pf-add').textContent).toContain('Adicionar ecrã');
  expect($<HTMLInputElement>('#pf-date').type).toBe('date');
  expect(document.body.innerHTML).not.toMatch(/ on\w+=/);
  expect($$('.sheet-scrim [style]').length).toBe(0);
});

test('submeter sem nome mostra erro inline e não resolve', async () => {
  const s = track(openProjectForm());
  save().click();
  await tick();
  const err = $('#pf-name-err');
  expect(err.textContent).toBe('Indica um nome');
  expect(err.hidden).toBe(false);
  expect($('#pf-name').getAttribute('aria-invalid')).toBe('true');
  expect(document.activeElement).toBe($('#pf-name'));
  expect(s.done).toBe(false);
  // O erro desaparece ao escrever.
  type($('#pf-name'), 'Gala');
  expect(err.hidden).toBe(true);
});

test('5,3 m é arredondado para 5,5 na perda de foco', () => {
  void openProjectForm();
  const w = $<HTMLInputElement>('.scr-row [data-dim="w"]');
  type(w, '5,3');
  blur(w);
  expect(w.value).toBe('5,5');
  const h = $<HTMLInputElement>('.scr-row [data-dim="h"]');
  type(h, '0,1');
  blur(h);
  expect(h.value).toBe('0,5');
  type(h, 'abc');
  blur(h);
  expect(h.value).toBe('0,5');
});

test('± ajusta 0,5 m e não desce abaixo de 0,5', () => {
  void openProjectForm();
  const w = $<HTMLInputElement>('.scr-row [data-dim="w"]');
  expect(w.value).toBe('5,0');
  $<HTMLButtonElement>('.scr-row [data-step="w+"]').click();
  expect(w.value).toBe('5,5');
  type(w, '0,5');
  blur(w);
  $<HTMLButtonElement>('.scr-row [data-step="w-"]').click();
  expect(w.value).toBe('0,5');
});

test('remover o único ecrã desativa "Guardar projeto"; adicionar volta a ativar', () => {
  void openProjectForm();
  expect($$('.scr-row').length).toBe(1);
  expect(save().disabled).toBe(false);
  $<HTMLButtonElement>('.scr-row [data-act="remove"]').click();
  expect($$('.scr-row').length).toBe(0);
  expect(save().disabled).toBe(true);
  $<HTMLButtonElement>('#pf-add').click();
  expect($$('.scr-row').length).toBe(1);
  expect(save().disabled).toBe(false);
});

test('adicionar, reordenar e numerar E1, E2…', () => {
  void openProjectForm();
  $<HTMLButtonElement>('#pf-add').click();
  const rows = () => $$('.scr-row');
  const w2 = rows()[1]!.querySelector('[data-dim="w"]') as HTMLInputElement;
  type(w2, '8');
  blur(w2);
  expect(rows().map((r) => r.querySelector('.scr-row__id')!.textContent)).toEqual(['E1', 'E2']);
  (rows()[1]!.querySelector('[data-act="up"]') as HTMLButtonElement).click();
  expect((rows()[0]!.querySelector('[data-dim="w"]') as HTMLInputElement).value).toBe('8,0');
  expect(rows().map((r) => r.querySelector('.scr-row__id')!.textContent)).toEqual(['E1', 'E2']);
  expect((rows()[0]!.querySelector('[data-act="up"]') as HTMLButtonElement).disabled).toBe(true);
  expect((rows()[1]!.querySelector('[data-act="down"]') as HTMLButtonElement).disabled).toBe(true);
});

test('guardar devolve o projeto normalizado', async () => {
  const p = openProjectForm();
  type($('#pf-name'), '  Gala Porto ');
  type($('#pf-client'), 'Smartchoice');
  type($('#pf-date'), '2027-01-22');
  $<HTMLButtonElement>('[data-mount="suspenso"]').click();
  $<HTMLButtonElement>('[data-red="unit"]').click();
  const sel = $<HTMLSelectElement>('#pf-ctrl');
  sel.value = 'mx40pro';
  sel.dispatchEvent(new Event('change'));
  $<HTMLButtonElement>('.brand-btn[data-brand="omega"]').click();
  expect($('.brand-btn[data-brand="omega"]').getAttribute('aria-pressed')).toBe('true');
  const w = $<HTMLInputElement>('.scr-row [data-dim="w"]');
  type(w, '4.2'); // sem blur: o guardar também arredonda
  save().click();
  const r = (await p)!;
  expect(r.name).toBe('Gala Porto');
  expect(r.client).toBe('Smartchoice');
  expect(r.eventDate).toBe('2027-01-22');
  expect(r.mount).toBe('suspenso');
  expect(r.redundancy).toBe('unit');
  expect(r.controllerId).toBe('mx40pro');
  expect(r.brandId).toBe('omega');
  expect(r.screens).toEqual([{ wM: 4, hM: 3 }]);
  expect(r.schema).toBe(1);
  expect(r.source?.kind).toBe('manual');
  await new Promise((res) => setTimeout(res, 300));
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});

test('Cancelar e Esc devolvem null', async () => {
  const a = openProjectForm();
  $<HTMLButtonElement>('#pf-cancel').click();
  expect(await a).toBeNull();
  await new Promise((res) => setTimeout(res, 300)); // a folha anterior sai do DOM
  const b = openProjectForm();
  $('#pf-name').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(await b).toBeNull();
});

test('editar: campos preenchidos, mesmo id, picking revalidado ao mudar a montagem', async () => {
  const base = newProject({ name: 'Feira', client: 'CNEMA', eventDate: '2027-01-09', screens: [{ wM: 2, hM: 4 }], brandId: 'reto' });
  const items = pickingItems(compute(base, catalog), catalog);
  const done = Object.fromEntries(items.filter((i) => !i.warn).map((i) => [i.key, { status: 'done' as const }]));
  const edit: Project = { ...base, picking: { items: done, checkedBy: 'Rui', checkedAt: '2027-01-01T00:00:00Z' } };
  const p = openProjectForm(edit);
  expect($('.sheet__title').textContent).toBe('Editar projeto');
  expect($<HTMLInputElement>('#pf-name').value).toBe('Feira');
  expect($<HTMLInputElement>('#pf-client').value).toBe('CNEMA');
  expect($('[data-mount="chao"]').getAttribute('aria-pressed')).toBe('true');
  $<HTMLButtonElement>('[data-mount="suspenso"]').click();
  save().click();
  const r = (await p)!;
  expect(r.id).toBe(base.id);
  expect(r.mount).toBe('suspenso');
  expect(r.picking.checkedBy).toBeNull();
  expect(r.picking.items['est:stacks']).toBeUndefined();
  expect(r.picking.items['est:spens']).toEqual({ status: 'todo' });
  expect(r.picking.items['scr:tiles']).toEqual({ status: 'done' });
});
