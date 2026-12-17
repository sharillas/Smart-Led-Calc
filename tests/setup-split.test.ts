import 'fake-indexeddb/auto';
import { clear } from 'idb-keyval';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getCatalog } from '../src/data/catalog';
import { projectStore } from '../src/storage/db';
import { newProject, saveProject } from '../src/storage/projects';
import { mountSetupList } from '../src/ui/setup/list';
import { mountSetupSplit, type SetupSplit } from '../src/ui/setup/split';
import { isIosBrowser, requestPersistence } from '../src/ui/shared/platform';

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

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

let root: HTMLElement;
let split: SetupSplit | null = null;
let list: { destroy(): void } | null = null;

beforeEach(async () => {
  await clear(projectStore);
  localStorage.clear();
  root = document.createElement('div');
  root.id = 'app';
  document.body.append(root);
});
afterEach(() => {
  split?.destroy();
  split = null;
  list?.destroy();
  list = null;
  document.body.replaceChildren();
});

test('isIosBrowser: iPhone/iPad no Safari sim; instalado (standalone) ou Android não', () => {
  expect(isIosBrowser({ ua: IPHONE, standalone: false })).toBe(true);
  expect(isIosBrowser({ ua: IPHONE.replace('iPhone', 'iPad'), standalone: false })).toBe(true);
  expect(isIosBrowser({ ua: IPHONE, standalone: true })).toBe(false);
  expect(isIosBrowser({ ua: ANDROID, standalone: false })).toBe(false);
});

test('aviso iOS: aparece no Safari do iPhone e "Já instalei" esconde-o de vez', async () => {
  const l = mountSetupList(root, { catalog, platform: { ua: IPHONE, standalone: false } });
  list = l;
  await l.ready;
  const note = $('#setup-ios');
  expect(note).not.toBeNull();
  expect(note.textContent).toContain('Adiciona ao ecrã principal para não perderes a separação');
  const ok = $<HTMLButtonElement>('#setup-ios-ok');
  expect(ok.textContent).toBe('Já instalei');
  ok.click();
  expect($('#setup-ios')).toBeNull();
  expect(localStorage.getItem('slc.iosNoticeDismissed')).toBe('1');
  l.destroy();
  // Montar outra vez: continua escondido.
  list = mountSetupList(root, { catalog, platform: { ua: IPHONE, standalone: false } });
  expect($('#setup-ios')).toBeNull();
});

test('aviso iOS: não aparece instalado nem fora do iOS', () => {
  list = mountSetupList(root, { catalog, platform: { ua: IPHONE, standalone: true } });
  expect($('#setup-ios')).toBeNull();
  list.destroy();
  list = mountSetupList(root, { catalog, platform: { ua: ANDROID, standalone: false } });
  expect($('#setup-ios')).toBeNull();
});

test('requestPersistence: pede uma só vez e guarda a flag; erros não rebentam', async () => {
  const persist = vi.fn(async () => true);
  await requestPersistence({ persist });
  await requestPersistence({ persist });
  expect(persist).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem('slc.persistAsked')).toBe('granted');

  localStorage.clear();
  const boom = vi.fn(async () => {
    throw new Error('x');
  });
  await expect(requestPersistence({ persist: boom })).resolves.toBeUndefined();
  await expect(requestPersistence(undefined)).resolves.toBeUndefined();
});

test('painel dividido: sem projeto mostra "Escolhe um projeto"; selecionar mantém a lista e marca o cartão', async () => {
  const a = await saveProject(newProject({ name: 'Alfa', screens: [{ wM: 5, hM: 3 }] }));
  await new Promise((r) => setTimeout(r, 5));
  const b = await saveProject(newProject({ name: 'Beta', screens: [{ wM: 3, hM: 2 }] }));
  split = mountSetupSplit(root, null, { catalog });
  await split.ready;
  expect($('.setup-split__list .setup')).not.toBeNull();
  expect($('.setup-pick__title').textContent).toBe('Escolhe um projeto');
  expect($('.setup-pick__text').textContent).toBe('Seleciona um projeto na lista ou cria um novo.');
  expect($$('.pcard[aria-current="page"]')).toHaveLength(0);
  const listNode = $('.setup-split__list .setup');

  await split.select(a.id);
  await until(() => $('.setup-split__main .pl-title')?.textContent === 'Alfa');
  expect($('.setup-split__list .setup')).toBe(listNode);
  expect($$('.pcard[aria-current="page"]').map((n) => n.dataset.id)).toEqual([a.id]);
  expect($('.setup-pick')).toBeNull();

  await split.select(b.id);
  await until(() => $('.setup-split__main .pl-title')?.textContent === 'Beta');
  expect($('.setup-split__list .setup')).toBe(listNode);
  expect($$('.pcard[aria-current="page"]').map((n) => n.dataset.id)).toEqual([b.id]);

  // Marcar um item no painel direito atualiza o cartão da lista (sem remontar a lista).
  $<HTMLButtonElement>('.item[data-key="scr:tiles"] [data-act="done"]').click();
  await until(() => $(`.pcard[data-id="${b.id}"] .pcard__done`)?.textContent?.startsWith('Separado 1 /') ?? false);
  expect($('.setup-split__list .setup')).toBe(listNode);
  expect($$('.pcard[aria-current="page"]').map((n) => n.dataset.id)).toEqual([b.id]);

  await split.select(null);
  expect($('.setup-pick__title').textContent).toBe('Escolhe um projeto');
  expect($$('.pcard[aria-current="page"]')).toHaveLength(0);
});
