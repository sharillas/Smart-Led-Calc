import 'fake-indexeddb/auto';
import { afterEach, expect, test } from 'vitest';
import { compute } from '../src/core/compute';
import { pickingItems } from '../src/core/picking';
import { getCatalog } from '../src/data/catalog';
import { newProject, type Project } from '../src/storage/projects';
import { openProjectForm } from '../src/ui/setup/form';
import { layoutToScreens } from '../src/core/layout';
import type { Layout } from '../src/core/types';
import { projectInput, projectItems } from '../src/storage/project-input';
import { upgradeRouting } from '../src/storage/picking-state';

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

// ---- Projetos feitos no Draw
const L_LAYOUT: Layout = { cols: 24, rows: 12, cells: [0, 1, 2, 24, 25, 30], maxPort: 16, pack: 'h' };

function drawProject(): Project {
  const p = newProject({ name: 'Draw L', brandId: 'reto', layout: L_LAYOUT, screens: layoutToScreens(L_LAYOUT), createdBy: 'draw' });
  const done = Object.fromEntries(projectItems(p, catalog).filter((i) => !i.warn).map((i) => [i.key, { status: 'done' as const }]));
  return { ...p, picking: { items: done, checkedBy: null, checkedAt: null } };
}

test('layout: Ecrãs só de leitura com nota e "Abrir no Draw"; o resto editável', async () => {
  const base = drawProject();
  const s = openProjectForm(base);
  expect($('#pf-scr-note').textContent).toBe('Ecrãs definidos no Draw — abre no Draw para os alterar');
  expect($('#pf-add')).toBeNull();
  expect($$('[data-dim]').length).toBe(0);
  expect($$('.scr-row__act').length).toBe(0);
  expect($$('.scr-row .scr-row__id').map((n) => n.textContent)).toEqual(['E1', 'E2']);
  expect($$('.scr-row .scr-row__meta').map((n) => n.textContent)).toEqual(['3 × 2 · 5 tiles', '1 × 1 · 1 tile']);
  expect($('#pf-draw').textContent).toBe('Abrir no Draw');
  expect(save().disabled).toBe(false);
  $<HTMLButtonElement>('[data-mount="suspenso"]').click();
  type($('#pf-client'), 'CNEMA');
  save().click();
  const r = (await s)!;
  expect(r.client).toBe('CNEMA');
  expect(r.mount).toBe('suspenso');
  expect(r.layout).toEqual(L_LAYOUT);
  expect(r.screens).toEqual(layoutToScreens(L_LAYOUT));
  // Picking revalidado pelo caminho do layout: os tiles não mudam, ficam ✓.
  expect(r.picking.items['scr:tiles']).toEqual({ status: 'done' });
});

test('layout: "Abrir no Draw" fecha a folha sem gravar e vai para #draw/<id>', async () => {
  const base = drawProject();
  const s = openProjectForm(base);
  $<HTMLButtonElement>('#pf-draw').click();
  expect(await s).toBeNull();
  expect(window.location.hash).toBe('#draw/' + base.id);
  window.location.hash = '';
});

// ---- 2.2: controladora escolhida no Draw (só leitura) e redundância sincronizada com o desenho
function r5Project(): Project {
  const p = drawProject();
  return { ...p, layout: { ...L_LAYOUT, controllerId: 'r5', redundancy: 'none' }, controllerId: 'mctrl4k', redundancy: 'ports' };
}

test('layout com controllerId r5: a controladora mostra MCTRL R5, só de leitura, com a nota "Escolhida no Draw"', async () => {
  const s = openProjectForm(r5Project());
  expect($('#pf-ctrl-ro').textContent).toBe('MCTRL R5');
  expect($('#pf-ctrl-note').textContent).toBe('Escolhida no Draw');
  expect($('#pf-ctrl')).toBeNull();
  expect($$('#pf-ctrl option').length).toBe(0);
  save().click();
  const out = (await s)!;
  // O projeto fica alinhado com a controladora do desenho.
  expect(out.controllerId).toBe('r5');
  expect(out.layout?.controllerId).toBe('r5');
});

test('layout: a redundância mostra a do desenho, é editável e escreve project.redundancy e layout.redundancy', async () => {
  const s = openProjectForm(r5Project());
  // O desenho manda: 'none' (não a 'ports' do projeto).
  expect($('[data-red="none"]').getAttribute('aria-pressed')).toBe('true');
  expect($('[data-red="ports"]').getAttribute('aria-pressed')).toBe('false');
  $<HTMLButtonElement>('[data-red="ports"]').click();
  save().click();
  const out = (await s)!;
  expect(out.redundancy).toBe('ports');
  expect(out.layout?.redundancy).toBe('ports');
  expect(out.layout?.controllerId).toBe('r5');
});

test('sem desenho a controladora continua a ser um seletor editável', async () => {
  const s = openProjectForm();
  expect($('#pf-ctrl-ro')).toBeNull();
  expect($('#pf-ctrl-note')).toBeNull();
  type($('#pf-name'), 'Gala');
  $<HTMLSelectElement>('#pf-ctrl').value = 'r5';
  $<HTMLSelectElement>('#pf-ctrl').dispatchEvent(new Event('change'));
  save().click();
  const out = (await s)!;
  expect(out.controllerId).toBe('r5');
  expect(out.routing).toBe(4);
});

test('sem desenho, "Nenhuma" marcado ao abrir; passar a "Portas" no formulario e reabrir nao volta a revalidar', async () => {
  const base = newProject({ name: 'Calc', brandId: 'reto', controllerId: 'mctrl4k', redundancy: 'none', screens: [{ wM: 8, hM: 3 }] });
  const old = projectItems(base, catalog).filter((i) => !i.warn);
  const aberto = upgradeRouting({ ...base, picking: { items: Object.fromEntries(old.map((i) => [i.key, { status: 'done' as const }])), checkedBy: null, checkedAt: null } }, catalog)!;
  expect(aberto.routing).toBe(4);
  const s = openProjectForm(aberto);
  $<HTMLButtonElement>('[data-red="ports"]').click();
  save().click();
  const guardado = (await s)!;
  expect(guardado.redundancy).toBe('ports');
  expect(guardado.routing).toBe(4);
  // O picking e conferido sob a regra 2.2 (1 unidade) e o projeto e reaberto: nada volta a "por separar".
  const feito: Project = { ...guardado, picking: { items: Object.fromEntries(projectItems(guardado, catalog).map((i) => [i.key, { status: 'done' as const }])), checkedBy: null, checkedAt: null } };
  expect(compute(projectInput(feito), catalog).controller.units).toBe(1);
  const reaberto = upgradeRouting(feito, catalog);
  expect(reaberto).toBeNull();
});
