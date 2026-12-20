import { expect, test } from 'vitest';
import type { PickingItem } from '../src/core/types';
import { compute } from '../src/core/compute';
import { layoutToScreens } from '../src/core/layout';
import { pickingItems } from '../src/core/picking';
import type { Layout } from '../src/core/types';
import { getCatalog } from '../src/data/catalog';
import { checkProject, revalidatePicking, setItemStatus, setMissing, uncheckProject, upgradeRouting } from '../src/storage/picking-state';
import { projectInput, projectResult } from '../src/storage/project-input';
import { newProject, pickingRows, projectState, type Project } from '../src/storage/projects';

function it(key: string, qty: number, warn = false): PickingItem {
  return { key, group: 'scr', name: key, rule: '', qty: warn ? 0 : qty, unit: 'un', qtyText: `${qty} un`, ...(warn ? { warn: true } : {}) };
}

function withItems(items: Project['picking']['items']): Project {
  const p = newProject();
  return { ...p, picking: { ...p.picking, items } };
}

test('setItemStatus não muta e define o estado', () => {
  const p = newProject();
  const q = setItemStatus(p, 'a', 'done');
  expect(q.picking.items.a).toEqual({ status: 'done' });
  expect(p.picking.items).toEqual({});
});

test('setMissing clampa 0..qty', () => {
  const p = newProject();
  expect(setMissing(p, 'a', 9, 4).picking.items.a).toEqual({ status: 'falta', missing: 4 });
  expect(setMissing(p, 'a', -3, 4).picking.items.a).toEqual({ status: 'todo' });
  expect(setMissing(p, 'a', 2, 4).picking.items.a).toEqual({ status: 'falta', missing: 2 });
  const q = setMissing(setMissing(p, 'a', 2, 4), 'a', 0, 4);
  expect(q.picking.items.a).toEqual({ status: 'todo' });
});

test('revalidatePicking: qty igual mantém done', () => {
  const p = withItems({ a: { status: 'done' } });
  const r = revalidatePicking(p, [it('a', 4)], [it('a', 4)]);
  expect(r.picking.items.a).toEqual({ status: 'done' });
});

test('revalidatePicking: qty diferente → todo + changed', () => {
  const p = withItems({ a: { status: 'done' } });
  const r = revalidatePicking(p, [it('a', 4)], [it('a', 5)]);
  expect(r.picking.items.a).toEqual({ status: 'todo', changed: true });
  expect(p.picking.items.a).toEqual({ status: 'done' });
});

test('revalidatePicking: falta com missing 6 e nova qty 4 → missing 4', () => {
  const p = withItems({ a: { status: 'falta', missing: 6 } });
  const r = revalidatePicking(p, [it('a', 8)], [it('a', 4)]);
  expect(r.picking.items.a).toEqual({ status: 'falta', missing: 4 });
});

test('revalidatePicking: chaves removidas caem, novas começam todo, warn ignorado', () => {
  const p = withItems({ a: { status: 'done' }, b: { status: 'done' } });
  const r = revalidatePicking(p, [it('a', 1), it('b', 1)], [it('a', 1), it('c', 2), it('w', 0, true)]);
  expect(Object.keys(r.picking.items).sort()).toEqual(['a', 'c']);
  expect(r.picking.items.c).toEqual({ status: 'todo' });
});

test('revalidatePicking não toca updatedAt', () => {
  const p = withItems({ a: { status: 'done' } });
  expect(revalidatePicking(p, [it('a', 1)], [it('a', 2)]).updatedAt).toBe(p.updatedAt);
});

test('checkProject só com tudo done e zero falta', () => {
  const items = [it('a', 2), it('b', 3), it('w', 0, true)];
  expect(() => checkProject(newProject(), 'Rui', items)).toThrow('Projeto incompleto');
  const parcial = withItems({ a: { status: 'done' }, b: { status: 'falta', missing: 1 } });
  expect(() => checkProject(parcial, 'Rui', items)).toThrow('Projeto incompleto');
  const ok = withItems({ a: { status: 'done' }, b: { status: 'done' } });
  const c = checkProject(ok, 'Rui', items);
  expect(c.picking.checkedBy).toBe('Rui');
  expect(c.picking.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect(projectState(c, items)).toBe('pronto');
  expect(ok.picking.checkedBy).toBeNull();
});

test('alterar item depois de conferido limpa checkedBy', () => {
  const items = [it('a', 2)];
  const c = checkProject(withItems({ a: { status: 'done' } }), 'Rui', items);
  for (const q of [setItemStatus(c, 'a', 'todo'), setMissing(c, 'a', 1, 2)]) {
    expect(q.picking.checkedBy).toBeNull();
    expect(q.picking.checkedAt).toBeNull();
  }
  const r = revalidatePicking(c, items, [it('a', 3)]);
  expect(r.picking.checkedBy).toBeNull();
  expect(uncheckProject(c).picking.checkedBy).toBeNull();
});

test('revalidatePicking num projeto pronto: sem mudança mantém, qualquer mudança desconferida', () => {
  const items = [it('a', 2), it('b', 3)];
  const pronto = checkProject(withItems({ a: { status: 'done' }, b: { status: 'done' } }), 'Rui', items);
  expect(revalidatePicking(pronto, items, items).picking.checkedBy).toBe('Rui');
  // chave removida
  expect(revalidatePicking(pronto, items, [it('a', 2)]).picking.checkedBy).toBeNull();
  // chave nova (mesmo com prevItems vazio)
  expect(revalidatePicking(pronto, items, [...items, it('c', 1)]).picking.checkedBy).toBeNull();
  expect(revalidatePicking(pronto, [], [...items, it('c', 1)]).picking.checkedBy).toBeNull();
  // qty alterada
  const q = revalidatePicking(pronto, items, [it('a', 2), it('b', 4)]);
  expect(q.picking.checkedBy).toBeNull();
  expect(q.picking.checkedAt).toBeNull();
  expect(q.picking.items.b).toEqual({ status: 'todo', changed: true });
});

test('checkProject recusa projeto sem linhas', () => {
  expect(() => checkProject(newProject(), 'Rui', [])).toThrow('Projeto incompleto');
  expect(() => checkProject(newProject(), 'Rui', [it('w', 0, true)])).toThrow('Projeto incompleto');
});

test('revalidatePicking num projeto pronto: ordem das chaves guardadas não importa', () => {
  const items = [it('a', 2), it('b', 3)];
  const pronto = checkProject(withItems({ b: { status: 'done' }, a: { status: 'done' } }), 'Rui', items);
  expect(revalidatePicking(pronto, items, items).picking.checkedBy).toBe('Rui');
});

test("setItemStatus 'falta' sem missing define missing = 1; setMissing continua a mandar", () => {
  const p = newProject();
  expect(setItemStatus(p, 'a', 'falta').picking.items.a).toEqual({ status: 'falta', missing: 1 });
  expect(setItemStatus(p, 'a', 'done').picking.items.a).toEqual({ status: 'done' });
  const q = setMissing(p, 'a', 3, 4);
  expect(q.picking.items.a).toEqual({ status: 'falta', missing: 3 });
  expect(setItemStatus(q, 'a', 'falta').picking.items.a).toEqual({ status: 'falta', missing: 3 });
});

// ---- upgradeRouting (2.1.2: Ligar híbrido por ecrã, marcador routing 3; 2.2: redundância "Portas", marcador routing 4)
const HYBRID: Layout = { cols: 24, rows: 12, cells: [0, 1, 24, 25, 4, 5, 28, 29], maxPort: 16, pack: 'h', manual: [[4, 5]] };
const cat = getCatalog();
function hybridProject(partial: Partial<Project> = {}): Project {
  const base = newProject({ name: 'Híbrido', brandId: 'reto', layout: HYBRID, screens: layoutToScreens(HYBRID), createdBy: 'draw', ...partial });
  const old = pickingRows(pickingItems(compute({ ...projectInput(base), legacyRouting: 2 }, cat), cat));
  const done = Object.fromEntries(old.map((i) => [i.key, { status: 'done' as const }]));
  return { ...base, picking: { items: done, checkedBy: 'Ana', checkedAt: '2026-12-01T10:00:00.000Z' } };
}

test('upgradeRouting: routing 2 com manual → revalida pela semântica 2.1.1 e grava routing 4', () => {
  const p = hybridProject({ routing: 2 });
  const u = upgradeRouting(p, cat)!;
  expect(u.routing).toBe(4);
  expect(u.picking.items['cab:rede20']).toEqual({ status: 'todo', changed: true });
  expect(u.picking.checkedBy).toBeNull();
});

test('upgradeRouting: routing ausente com manual também usa a semântica 2.1.1; routing 4 → null; sem desenho nem Portas → null', () => {
  expect(upgradeRouting(hybridProject(), cat)!.picking.items['cab:rede20']).toEqual({ status: 'todo', changed: true });
  expect(upgradeRouting(hybridProject({ routing: 4 }), cat)).toBeNull();
  // Sem desenho e sem Portas: so ganha a marca (picking intacto), para uma troca futura para Portas no formulario nao revalidar.
  const empty = newProject();
  expect(upgradeRouting(empty, cat)).toEqual({ ...empty, routing: 4 });
  const none = newProject({ screens: [{ wM: 8, hM: 3 }], redundancy: 'none' });
  expect(upgradeRouting(none, cat)).toEqual({ ...none, routing: 4 });
});

test('upgradeRouting: sem manual e sem routing → paridade 2.1.0 e marcador 4', () => {
  const { manual: _m, ...plain } = HYBRID;
  // redundancy 'none': com 'ports' a regra de backups da 2.2 muda a controladora (1 unidade em vez de 2) e revalidaria o picking.
  const u = upgradeRouting(hybridProject({ layout: plain, redundancy: 'none' }), cat)!;
  expect(u.routing).toBe(4);
  expect(u.picking.checkedBy).toBe('Ana');
});

/** Mesa de 16 × `rows` tiles (circuitos de 16): `rows` circuitos, todos numa MCTRL 4K. */
const chains = (n: number): Layout => ({ cols: 24, rows: 12, cells: Array.from({ length: n * 16 }, (_, i) => Math.floor(i / 16) * 24 + (i % 16)), maxPort: 16, pack: 'h' });
/** Projeto da 2.1.2 (routing 3) com a lista antiga (`legacyRouting: 3`) toda separada e conferida. */
function ports212(n: number, partial: Partial<Project> = {}): Project {
  const layout = chains(n);
  const base = newProject({ name: 'Portas', brandId: 'reto', controllerId: 'mctrl4k', redundancy: 'ports', layout, screens: layoutToScreens(layout), createdBy: 'draw', routing: 3, ...partial });
  const old = pickingRows(pickingItems(compute({ ...projectInput(base), legacyRouting: 3 }, cat), cat)).filter((i) => i.key !== 'ctrl:splitter');
  const done = Object.fromEntries(old.map((i) => [i.key, { status: 'done' as const }]));
  return { ...base, picking: { items: done, checkedBy: 'Ana', checkedAt: '2026-12-01T10:00:00.000Z' } };
}

test('upgradeRouting 2.2: projeto 2.1.2 com redundância Portas e 8 cadeias: unidades 2 → 1, revalida e grava routing 4', () => {
  const p = ports212(8);
  expect(compute({ ...projectInput(p), legacyRouting: 3 }, cat).controller.units).toBe(2);
  expect(projectResult(p, cat).controller.units).toBe(1);
  const u = upgradeRouting(p, cat)!;
  expect(u.routing).toBe(4);
  expect(u.picking.items['ctrl:unidades']).toEqual({ status: 'todo', changed: true });
  expect(u.picking.items['scr:tiles']).toEqual({ status: 'done' });
  expect(u.picking.checkedBy).toBeNull();
});

test('upgradeRouting 2.2: 9 cadeias com Portas (unidades iguais) → o splitter novo entra por separar e o Pronto cai', () => {
  const p = ports212(9);
  const u = upgradeRouting(p, cat)!;
  expect(u.routing).toBe(4);
  expect(u.picking.items['ctrl:splitter']).toEqual({ status: 'todo' });
  expect(u.picking.items['ctrl:unidades']).toEqual({ status: 'done' });
  expect(u.picking.checkedBy).toBeNull();
});

test('upgradeRouting 2.2: routing 3 sem Portas só ganha a marca (nada revalidado)', () => {
  const p = ports212(8, { redundancy: 'none' });
  const u = upgradeRouting(p, cat)!;
  expect(u.routing).toBe(4);
  expect(u.picking).toEqual(p.picking);
  expect(upgradeRouting(u, cat)).toBeNull();
});

test('upgradeRouting 2.2: Calculator/Setup (sem desenho) com Portas e 8 cadeias: 2 → 1 unidade, revalida e marca; sem Portas não toca', () => {
  const base = newProject({ name: 'Calc', brandId: 'reto', controllerId: 'mctrl4k', redundancy: 'ports', screens: [{ wM: 8, hM: 3 }] });
  expect(projectResult(base, cat).circuits).toHaveLength(8);
  const old = pickingRows(pickingItems(compute({ ...projectInput(base), legacyRouting: 3 }, cat), cat));
  expect(old.find((i) => i.key === 'ctrl:unidades')!.qty).toBe(2);
  const p = { ...base, picking: { items: Object.fromEntries(old.map((i) => [i.key, { status: 'done' as const }])), checkedBy: 'Ana', checkedAt: '2026-12-01T10:00:00.000Z' } };
  const u = upgradeRouting(p, cat)!;
  expect(u.routing).toBe(4);
  expect(u.picking.items['ctrl:unidades']).toEqual({ status: 'todo', changed: true });
  expect(u.picking.checkedBy).toBeNull();
  const unit = { ...p, redundancy: 'unit' as const };
  expect(upgradeRouting(unit, cat)).toEqual({ ...unit, routing: 4 });
});
