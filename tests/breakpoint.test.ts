import 'fake-indexeddb/auto';
import { clear } from 'idb-keyval';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getCatalog } from '../src/data/catalog';
import { projectStore } from '../src/storage/db';
import { getProject, newProject, saveProject } from '../src/storage/projects';
import { mountSetupProject } from '../src/ui/setup/project';
import { mountSetupSplit } from '../src/ui/setup/split';
import { watchBreakpoint, type MqLike } from '../src/ui/shared/breakpoint';
import { openSheet } from '../src/ui/shared/sheet';

const catalog = getCatalog();
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;

async function until(cond: () => boolean | Promise<boolean>, ms = 3000): Promise<void> {
  const t0 = Date.now();
  while (!(await cond())) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 10));
  }
}

type FakeMq = MqLike & { flip(v: boolean): void };
function fakeMq(initial: boolean): FakeMq {
  const ls = new Set<() => void>();
  let matches = initial;
  return {
    get matches() {
      return matches;
    },
    addEventListener: (_t, cb) => void ls.add(cb),
    removeEventListener: (_t, cb) => void ls.delete(cb),
    flip(v: boolean) {
      matches = v;
      ls.forEach((f) => f());
    },
  };
}

let root: HTMLElement;
let mounted: { destroy(): void } | null = null;
let stop: (() => void) | null = null;

beforeEach(async () => {
  await clear(projectStore);
  root = document.createElement('div');
  root.id = 'app';
  document.body.append(root);
});
afterEach(() => {
  stop?.();
  stop = null;
  mounted?.destroy();
  mounted = null;
  document.body.replaceChildren();
  document.body.className = '';
});

test('sem folhas abertas: a troca de layout é imediata', () => {
  const mq = fakeMq(false);
  const calls: boolean[] = [];
  stop = watchBreakpoint(mq, (w) => calls.push(w));
  mq.flip(true);
  mq.flip(false);
  expect(calls).toEqual([true, false]);
});

test('com uma folha aberta: espera que feche; ida e volta sem fechar não troca nada', async () => {
  const mq = fakeMq(false);
  const calls: boolean[] = [];
  stop = watchBreakpoint(mq, (w) => calls.push(w));
  const a = openSheet({ title: 'A', body: document.createElement('div'), actions: [] });
  mq.flip(true);
  mq.flip(false);
  a.close();
  await new Promise((r) => setTimeout(r, 20));
  expect(calls).toEqual([]);

  const b = openSheet({ title: 'B', body: document.createElement('div'), actions: [] });
  mq.flip(true);
  expect(calls).toEqual([]);
  b.close();
  await until(() => calls.length === 1);
  expect(calls).toEqual([true]);
});

test('Editar aberto ao atravessar os 900 px: a página não é destruída, Guardar grava e só depois troca de layout', async () => {
  const p = await saveProject(newProject({ name: 'Rodar', screens: [{ wM: 5, hM: 3 }, { wM: 3, hM: 2 }] }));
  const mq = fakeMq(false);
  const mount = (wide: boolean): { destroy(): void } =>
    wide ? mountSetupSplit(root, p.id, { catalog }) : mountSetupProject(root, p.id, { catalog });
  const first = mountSetupProject(root, p.id, { catalog });
  mounted = first;
  await first.ready;
  stop = watchBreakpoint(mq, (wide) => {
    mounted?.destroy();
    mounted = mount(wide);
  });

  const page = $('.pl');
  $<HTMLButtonElement>('#pl-edit').click();
  await until(() => !!$('[role="dialog"]'));
  const w = $<HTMLInputElement>('.scr-row [data-dim="w"]');
  w.value = '5,5';
  w.dispatchEvent(new Event('input', { bubbles: true }));
  w.dispatchEvent(new Event('blur'));

  // Roda o telemóvel / iPad: o breakpoint muda com a folha aberta.
  mq.flip(true);
  await new Promise((r) => setTimeout(r, 20));
  expect($('.setup-split')).toBeNull();
  expect($('.pl')).toBe(page);
  expect(mounted).toBe(first);

  $<HTMLButtonElement>('#pf-save').click();
  await until(async () => (await getProject(p.id))?.screens[0]?.wM === 5.5);
  // Folha fechada: agora sim, painel dividido com o projeto já atualizado.
  await until(() => !!$('.setup-split'));
  await until(() => $('.setup-split__main .pl-meta')?.textContent?.includes('90 tiles') ?? false);
  expect((await getProject(p.id))!.screens).toEqual([{ wM: 5.5, hM: 3 }, { wM: 3, hM: 2 }]);

  // De volta abaixo dos 900 px, sem folhas: troca logo.
  mq.flip(false);
  expect($('.setup-split')).toBeNull();
  await until(() => $('.pl-title')?.textContent === 'Rodar');
});

test('MediaQueryList antigo (Safari < 14): sem addEventListener usa addListener / removeListener', () => {
  const ls = new Set<() => void>();
  let matches = false;
  const mq: MqLike = {
    get matches() {
      return matches;
    },
    addListener: (cb) => void ls.add(cb),
    removeListener: (cb) => void ls.delete(cb),
  };
  const calls: boolean[] = [];
  stop = watchBreakpoint(mq, (w) => calls.push(w));
  expect(ls.size).toBe(1);
  matches = true;
  ls.forEach((f) => f());
  expect(calls).toEqual([true]);
  stop();
  stop = null;
  expect(ls.size).toBe(0);
});

test('com addEventListener disponível não usa addListener', () => {
  const addListener = vi.fn();
  const removeListener = vi.fn();
  const base = fakeMq(false);
  const mq: MqLike = { get matches() { return base.matches; }, addEventListener: base.addEventListener, removeEventListener: base.removeEventListener, addListener, removeListener };
  stop = watchBreakpoint(mq, () => undefined);
  stop();
  stop = null;
  expect(addListener).not.toHaveBeenCalled();
  expect(removeListener).not.toHaveBeenCalled();
});
