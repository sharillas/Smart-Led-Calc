import 'fake-indexeddb/auto';
import { afterEach, expect, test } from 'vitest';
import { compute } from '../src/core/compute';
import { pickingItems } from '../src/core/picking';
import { getCatalog } from '../src/data/catalog';
import { revalidatePicking } from '../src/storage/picking-state';
import { newProject, type Project } from '../src/storage/projects';
import { openSaveFromCalculator } from '../src/ui/setup/save-sheet';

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

const state = { wM: 2, hM: 4, brandId: 'omega' };

function withPicking(p: Project): Project {
  const items = pickingItems(compute(p, catalog), catalog).filter((i) => !i.warn);
  return { ...p, picking: { items: Object.fromEntries(items.map((i) => [i.key, { status: 'done' as const }])), checkedBy: null, checkedAt: null } };
}

test('copy PT-PT e sem projetos não há escolha "Adicionar como ecrã a…"', () => {
  void openSaveFromCalculator(state, []);
  expect($('.sheet__title').textContent).toBe('Guardar projeto');
  expect($('#ss-summary').textContent).toBe('2,0 × 4,0 m · 32 tiles · Omegapix 26B');
  expect($$('[data-mount]').map((b) => b.textContent)).toEqual(['Chão', 'Suspenso']);
  expect($('#ss-choice').hidden).toBe(true);
  expect($('#ss-save').textContent).toBe('Guardar');
  expect(document.body.innerHTML).not.toMatch(/ on\w+=/);
  expect($$('.sheet-scrim [style]').length).toBe(0);
});

test('novo: nome obrigatório, depois devolve o projeto da Calculator', async () => {
  const s = openSaveFromCalculator(state, []);
  let done = false;
  void s.then(() => (done = true));
  $<HTMLButtonElement>('#ss-save').click();
  await tick();
  expect($('#ss-name-err').hidden).toBe(false);
  expect($('#ss-name-err').textContent).toBe('Indica um nome');
  expect(done).toBe(false);
  type($('#ss-name'), 'Gala');
  $<HTMLButtonElement>('[data-mount="suspenso"]').click();
  $<HTMLButtonElement>('#ss-save').click();
  const r = (await s)!;
  expect(r.mode).toBe('new');
  expect(r.project.name).toBe('Gala');
  expect(r.project.mount).toBe('suspenso');
  expect(r.project.brandId).toBe('omega');
  expect(r.project.screens).toEqual([{ wM: 2, hM: 4 }]);
  expect(r.project.createdBy).toBe('comercial');
  expect(r.project.source?.kind).toBe('calculator');
});

test('lista só projetos abertos (não Pronto)', () => {
  const a = newProject({ name: 'Aberto', screens: [{ wM: 2, hM: 2 }] });
  const done = withPicking(newProject({ name: 'Pronto', screens: [{ wM: 2, hM: 2 }] }));
  const b = { ...done, picking: { ...done.picking, checkedBy: 'Rui', checkedAt: 'x' } };
  void openSaveFromCalculator(state, [a, b]);
  expect($('#ss-choice').hidden).toBe(false);
  expect($$('[data-mode]').map((x) => x.textContent)).toEqual(['Novo projeto', 'Adicionar como ecrã a…']);
  $<HTMLButtonElement>('[data-mode="append"]').click();
  expect($$('.ss-proj__name').map((x) => x.textContent)).toEqual(['Aberto']);
});

test('append acrescenta o ecrã ao projeto escolhido e preserva o picking revalidado', async () => {
  const other = newProject({ name: 'Outro', screens: [{ wM: 3, hM: 2 }] });
  const target = withPicking(newProject({ name: 'Feira', screens: [{ wM: 2, hM: 4 }], brandId: 'reto' }));
  const s = openSaveFromCalculator(state, [other, target]);
  $<HTMLButtonElement>('[data-mode="append"]').click();
  expect($('#ss-name-fld').hidden).toBe(true);
  const radio = $<HTMLInputElement>(`.ss-proj input[value="${target.id}"]`);
  radio.click();
  radio.dispatchEvent(new Event('change', { bubbles: true }));
  $<HTMLButtonElement>('#ss-save').click();
  const r = (await s)!;
  expect(r.mode).toBe('append');
  expect(r.project.id).toBe(target.id);
  expect(r.project.name).toBe('Feira');
  expect(r.project.brandId).toBe('reto');
  expect(r.project.screens).toEqual([
    { wM: 2, hM: 4 },
    { wM: 2, hM: 4 },
  ]);
  const prev = pickingItems(compute(target, catalog), catalog);
  const nextP = { ...target, screens: r.project.screens };
  const next = pickingItems(compute(nextP, catalog), catalog);
  expect(r.project.picking).toEqual(revalidatePicking(nextP, prev, next).picking);
  expect(r.project.picking.items['scr:tiles']).toEqual({ status: 'todo', changed: true });
  // Pelo menos um item com a mesma quantidade mantém o ✓.
  expect(Object.values(r.project.picking.items).some((e) => e.status === 'done')).toBe(true);
});

test('Cancelar devolve null', async () => {
  const s = openSaveFromCalculator(state, []);
  $<HTMLButtonElement>('#ss-cancel').click();
  expect(await s).toBeNull();
});

test('"Adicionar como ecrã a…": um `checkedBy` antigo sem tudo separado conta como aberto (regra do Pronto)', () => {
  const base = newProject({ name: 'Antigo', screens: [{ wM: 5, hM: 3 }] });
  const stale: Project = { ...base, picking: { items: {}, checkedBy: 'Rui', checkedAt: '2026-12-16T10:00:00.000Z' } };
  const done = withPicking(newProject({ name: 'Pronto', screens: [{ wM: 3, hM: 2 }] }));
  const pronto: Project = { ...done, picking: { ...done.picking, checkedBy: 'Ana', checkedAt: '2026-12-16T10:00:00.000Z' } };
  void openSaveFromCalculator(state, [stale, pronto]);
  expect($('#ss-choice').hidden).toBe(false);
  expect($$('.ss-proj__name').map((x) => x.textContent)).toEqual(['Antigo']);
});

test('"Adicionar como ecrã a…": projetos do Draw aparecem desativados com a nota; meta com os tiles reais', async () => {
  const layout = { cols: 24, rows: 12, cells: [0, 1, 2, 24, 25, 30], maxPort: 16, pack: 'h' as const };
  const drawn = newProject({ name: 'Feito no Draw', layout, screens: [{ wM: 1.5, hM: 1 }, { wM: 0.5, hM: 0.5 }], createdBy: 'draw' });
  const open = newProject({ name: 'Aberto', screens: [{ wM: 2, hM: 2 }] });
  const s = openSaveFromCalculator(state, [drawn, open]);
  $<HTMLButtonElement>('[data-mode="append"]').click();
  expect($$('.ss-proj__name').map((x) => x.textContent)).toEqual(['Feito no Draw', 'Aberto']);
  const radio = $<HTMLInputElement>(`.ss-proj input[value="${drawn.id}"]`);
  expect(radio.disabled).toBe(true);
  expect(radio.checked).toBe(false);
  expect($<HTMLInputElement>(`.ss-proj input[value="${open.id}"]`).checked).toBe(true);
  const metas = $$('.ss-proj__meta').map((x) => x.textContent);
  // 6 tiles reais (não as caixas envolventes 3 × 2 + 1 × 1 = 7).
  expect(metas[0]).toBe('2 ecrãs · 6 tiles');
  expect($$('.ss-proj__note').map((x) => x.textContent)).toEqual(['Feito no Draw — abre-o no Draw']);
  expect(radio.closest('.ss-proj')!.classList.contains('ss-proj--off')).toBe(true);
  expect(metas[1]).toBe('1 ecrã · 16 tiles');
  $<HTMLButtonElement>('#ss-save').click();
  const r = (await s)!;
  expect(r.project.id).toBe(open.id);
});

test('só projetos do Draw abertos: "Adicionar como ecrã a…" fica desativado com a nota e Guardar cria um projeto novo', async () => {
  const layout = { cols: 24, rows: 12, cells: [0, 1], maxPort: 16, pack: 'h' as const };
  const drawn = newProject({ name: 'Feito no Draw', layout, screens: [{ wM: 1, hM: 0.5 }], createdBy: 'draw' });
  const s = openSaveFromCalculator(state, [drawn]);
  expect($('#ss-choice').hidden).toBe(false);
  const append = $<HTMLButtonElement>('[data-mode="append"]');
  expect(append.disabled).toBe(true);
  const note = $('#ss-append-note');
  expect(note.hidden).toBe(false);
  expect(note.textContent).toBe('Os projetos abertos foram feitos no Draw — abre-os no Draw para os alterar.');
  expect(append.getAttribute('aria-describedby')).toBe('ss-append-note');
  append.click();
  // Continua em "Novo projeto": o nome é pedido e Guardar nunca fica sem efeito.
  expect($('[data-mode="new"]').getAttribute('aria-pressed')).toBe('true');
  $<HTMLButtonElement>('#ss-save').click();
  expect($('#ss-name-err').hidden).toBe(false);
  $<HTMLInputElement>('#ss-name').value = 'Novo';
  $<HTMLButtonElement>('#ss-save').click();
  const r = (await s)!;
  expect(r.mode).toBe('new');
  expect(r.project.name).toBe('Novo');
});

test('com um projeto que aceita ecrãs a nota não aparece e a opção fica ativa', () => {
  void openSaveFromCalculator(state, [newProject({ name: 'Aberto', screens: [{ wM: 2, hM: 2 }] })]);
  expect($<HTMLButtonElement>('[data-mode="append"]').disabled).toBe(false);
  expect($('#ss-append-note').hidden).toBe(true);
});
