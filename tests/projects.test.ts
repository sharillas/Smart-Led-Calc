import 'fake-indexeddb/auto';
import { clear } from 'idb-keyval';
import { beforeEach, expect, test, vi } from 'vitest';
import type { PickingItem } from '../src/core/types';
import { projectStore } from '../src/storage/db';
import {
  deleteProject,
  getProject,
  listProjects,
  newProject,
  projectProgress,
  projectState,
  saveProject,
} from '../src/storage/projects';

beforeEach(async () => {
  await clear(projectStore);
});

function it(key: string, qty = 4, warn = false): PickingItem {
  return { key, group: 'scr', name: key, rule: '', qty: warn ? 0 : qty, unit: 'un', qtyText: `${qty} un`, ...(warn ? { warn: true } : {}) };
}

test('newProject traz os defaults', () => {
  const p = newProject({ name: 'Gala' });
  expect(p.schema).toBe(1);
  expect(p.id).toMatch(/^[0-9a-f-]{36}$/);
  expect(p.name).toBe('Gala');
  expect(p.mount).toBe('chao');
  expect(p.redundancy).toBe('ports');
  expect(p.gapM).toBe(0.5);
  expect(p.layout).toBeNull();
  expect(p.controllerId).not.toBe('');
  expect(p.picking).toEqual({ items: {}, checkedBy: null, checkedAt: null });
  expect(newProject().id).not.toBe(p.id);
});

test('schema: 2 com layout (Draw), 1 sem; saveProject corrige o que vier', async () => {
  const layout = { cols: 24, rows: 12, cells: [0, 1], maxPort: 16, pack: 'h' as const };
  expect(newProject({ layout }).schema).toBe(2);
  expect(newProject({ layout: null }).schema).toBe(1);
  expect((await saveProject({ ...newProject(), layout, schema: 1 })).schema).toBe(2);
  expect((await saveProject({ ...newProject(), layout: null, schema: 2 })).schema).toBe(1);
});

test('CRUD básico', async () => {
  const p = newProject({ name: 'A', screens: [{ wM: 2, hM: 4 }] });
  expect(await getProject(p.id)).toBeUndefined();
  const saved = await saveProject(p);
  expect(await getProject(p.id)).toEqual(saved);
  await deleteProject(p.id);
  expect(await getProject(p.id)).toBeUndefined();
  expect(await listProjects()).toEqual([]);
});

test('saveProject atualiza updatedAt', async () => {
  const p = newProject({ updatedAt: '2020-01-01T00:00:00.000Z' });
  const saved = await saveProject(p);
  expect(saved.updatedAt > p.updatedAt).toBe(true);
  expect(p.updatedAt).toBe('2020-01-01T00:00:00.000Z');
});

test('listProjects ordena por updatedAt desc', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    const a = newProject({ name: 'a' });
    const b = newProject({ name: 'b' });
    const c = newProject({ name: 'c' });
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
    await saveProject(a);
    vi.setSystemTime(new Date('2026-01-03T10:00:00Z'));
    await saveProject(b);
    vi.setSystemTime(new Date('2026-01-02T10:00:00Z'));
    await saveProject(c);
  } finally {
    vi.useRealTimers();
  }
  expect((await listProjects()).map((p) => p.name)).toEqual(['b', 'c', 'a']);
});

test('projectState: por-separar, em-curso, pronto', () => {
  const items = [it('a'), it('b')];
  const p = newProject();
  expect(projectState(p, items)).toBe('por-separar');
  const cur = { ...p, picking: { ...p.picking, items: { a: { status: 'done' as const } } } };
  expect(projectState(cur, items)).toBe('em-curso');
  // Pronto = todos separados, zero faltas E checkedBy (um checkedBy sozinho não chega).
  const stale = { ...cur, picking: { ...cur.picking, checkedBy: 'Rui' } };
  expect(projectState(stale, items)).toBe('em-curso');
  const all = { ...p, picking: { ...p.picking, items: { a: { status: 'done' as const }, b: { status: 'done' as const } } } };
  expect(projectState(all, items)).toBe('em-curso');
  const pronto = { ...all, picking: { ...all.picking, checkedBy: 'Rui' } };
  expect(projectState(pronto, items)).toBe('pronto');
});

test('projectState/projectProgress ignoram itens warn', () => {
  const items = [it('a'), it('w', 0, true)];
  const p = newProject();
  const q = { ...p, picking: { ...p.picking, items: { w: { status: 'done' as const }, a: { status: 'falta' as const, missing: 1 } } } };
  expect(projectState({ ...p, picking: { ...p.picking, items: { w: { status: 'done' as const } } } }, items)).toBe('por-separar');
  expect(projectProgress(q, items)).toEqual({ done: 0, total: 1, faltas: 1 });
});

test('projectProgress conta itens ausentes como todo', () => {
  const items = [it('a'), it('b'), it('c')];
  const p = newProject();
  const q = { ...p, picking: { ...p.picking, items: { a: { status: 'done' as const }, b: { status: 'falta' as const, missing: 2 } } } };
  expect(projectProgress(q, items)).toEqual({ done: 1, total: 3, faltas: 1 });
});

test('newProject({ layout }) mantém o layout e createdBy draw', async () => {
  const layout = { cols: 24, rows: 12, cells: [0, 1, 24, 25], maxPort: 16, pack: 'h' as const };
  const p = newProject({ createdBy: 'draw', layout });
  expect(p.layout).toEqual(layout);
  expect(p.createdBy).toBe('draw');
  expect((await saveProject(p)).layout).toEqual(layout);
});

test('listProjects: updatedAt igual ordena por id (determinista)', async () => {
  const { set } = await import('idb-keyval');
  const at = '2026-12-01T10:00:00.000Z';
  const mk = (id: string) => ({ ...newProject({ name: id }), id, updatedAt: at });
  for (const id of ['c', 'a', 'b']) await set(id, mk(id), projectStore);
  expect((await listProjects()).map((p) => p.id)).toEqual(['a', 'b', 'c']);
  const newer = { ...mk('z'), updatedAt: '2026-12-02T10:00:00.000Z' };
  await set('z', newer, projectStore);
  expect((await listProjects()).map((p) => p.id)).toEqual(['z', 'a', 'b', 'c']);
});

test('newProject faz merge do objeto picking: nao perde checkedBy/checkedAt', () => {
  const p = newProject({ picking: { items: { a: { status: 'done' } } } as never });
  expect(p.picking).toEqual({ items: { a: { status: 'done' } }, checkedBy: null, checkedAt: null });
  const q = newProject({ picking: { items: {}, checkedBy: 'Rui' } as never });
  expect(q.picking).toEqual({ items: {}, checkedBy: 'Rui', checkedAt: null });
});
