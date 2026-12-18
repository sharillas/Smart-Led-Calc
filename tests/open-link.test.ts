import 'fake-indexeddb/auto';
import { clear } from 'idb-keyval';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { getCatalog } from '../src/data/catalog';
import { projectStore } from '../src/storage/db';
import { getProject, listProjects, newProject, saveProject } from '../src/storage/projects';
import { decodeShareLink, encodeShareLink } from '../src/storage/share';
import { openReceivedLink } from '../src/ui/setup/open-link';

const BASE = 'https://led.smartvideo.tech/beta/';
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const toastText = () => document.querySelector('.toast__msg')?.textContent ?? '';

async function until(cond: () => boolean, ms = 3000): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 10));
  }
}

async function hashOf(p = newProject({ name: 'Gala Traulux', client: 'Traulux', screens: [{ wM: 5, hM: 3 }, { wM: 3, hM: 2 }] })) {
  const { url } = await encodeShareLink(p, BASE);
  return { p, hash: '#' + url.split('#')[1] };
}

beforeEach(async () => {
  await clear(projectStore);
  const app = document.createElement('div');
  app.id = 'app';
  document.body.append(app);
  window.location.hash = '#p=x';
});
afterEach(() => {
  document.body.replaceChildren();
  document.body.className = '';
});

test('link válido: folha "Guardar nos meus projetos" com o resumo; Guardar grava e abre o projeto', async () => {
  const { p, hash } = await hashOf();
  const done = openReceivedLink(hash);
  await until(() => !!$('[role="dialog"]'));
  expect($('.sheet__title').textContent).toBe('Guardar nos meus projetos');
  const body = $('.sheet__body').textContent ?? '';
  expect(body).toContain('Gala Traulux');
  expect(body).toContain('Traulux');
  expect(body).toContain('2 ecrãs');
  expect(body).toContain('5 × 3 m');
  expect(body).toContain('3 × 2 m');
  expect(body).not.toContain('Atualizar o projeto');
  const go = $<HTMLButtonElement>('#ol-go');
  expect(go.textContent).toBe('Guardar');
  go.click();
  await done;
  expect(window.location.hash).toBe('#setup/' + p.id);
  expect(toastText()).toBe('Projeto guardado');
  const saved = await getProject(p.id);
  expect(saved?.name).toBe('Gala Traulux');
  expect(saved?.source?.kind).toBe('link');
});

test('id já existente: "Atualizar o projeto X (mantém o que já está separado)" e mantém o picking', async () => {
  const orig = newProject({ name: 'Palco Norte', screens: [{ wM: 2, hM: 4 }] });
  await saveProject({ ...orig, picking: { items: { 'ctrl:unidades': { status: 'done' } }, checkedBy: null, checkedAt: null } });
  const { hash } = await hashOf({ ...orig, screens: [{ wM: 2, hM: 4.5 }] });
  const done = openReceivedLink(hash);
  await until(() => !!$('[role="dialog"]'));
  expect($('.sheet__body').textContent).toContain('Atualizar o projeto Palco Norte (mantém o que já está separado)');
  const go = $<HTMLButtonElement>('#ol-go');
  expect(go.textContent).toBe('Atualizar');
  go.click();
  await done;
  expect(toastText()).toBe('Projeto atualizado');
  expect(window.location.hash).toBe('#setup/' + orig.id);
  const saved = (await getProject(orig.id))!;
  expect(saved.screens).toEqual([{ wM: 2, hM: 4.5 }]);
  expect(saved.picking.items['ctrl:unidades']).toEqual({ status: 'done' });
  expect(await listProjects()).toHaveLength(1);
});

test('Cancelar não grava e volta a #setup', async () => {
  const { p, hash } = await hashOf();
  const done = openReceivedLink(hash);
  await until(() => !!$('[role="dialog"]'));
  $<HTMLButtonElement>('#ol-cancel').click();
  await done;
  expect(window.location.hash).toBe('#setup');
  expect(await getProject(p.id)).toBeUndefined();
});

test('Esc também cancela', async () => {
  const { p, hash } = await hashOf();
  const done = openReceivedLink(hash);
  await until(() => !!$('[role="dialog"]'));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await done;
  expect(window.location.hash).toBe('#setup');
  expect(await getProject(p.id)).toBeUndefined();
});

test('payload inválido → toast "Link inválido", sem folha, volta a #setup', async () => {
  await openReceivedLink('#p=isto-nao-e-um-projeto');
  expect($('[role="dialog"]')).toBeNull();
  expect(toastText()).toBe('Link inválido');
  expect(window.location.hash).toBe('#setup');
  expect(await listProjects()).toHaveLength(0);
});

test('link colado com espaços, quebras de linha e parâmetros extra (&…) ainda abre', async () => {
  const { p, hash } = await hashOf();
  const payload = hash.slice('#p='.length);
  const messy = `  ${BASE}#p=${payload.slice(0, 40)}\n${payload.slice(40)}&utm_source=whatsapp \n`;
  expect((await decodeShareLink(messy)).id).toBe(p.id);
});

test('marca e controladora desconhecidas caem nas predefinidas (não falha depois)', async () => {
  const catalog = getCatalog();
  const { p, hash } = await hashOf({ ...newProject({ screens: [{ wM: 2, hM: 2 }] }), brandId: 'marca-que-nao-existe', controllerId: 'ctrl-que-nao-existe' });
  const back = await decodeShareLink(hash);
  expect(back.brandId).toBe(catalog.brands[0]!.id);
  expect(back.controllerId).toBe((catalog.controllers.find((c) => c.default) ?? catalog.controllers[0])!.id);
  const done = openReceivedLink(hash);
  await until(() => !!$('[role="dialog"]'));
  $<HTMLButtonElement>('#ol-go').click();
  await done;
  expect(toastText()).toBe('Projeto guardado');
  expect((await getProject(p.id))?.brandId).toBe(catalog.brands[0]!.id);
});

const live = () => [...document.querySelectorAll<HTMLElement>('.sheet-scrim:not([aria-hidden="true"])')];

test('#p= com a folha "Guardar nos meus projetos" aberta: fecha a anterior (resolve) e abre a nova', async () => {
  const a = await hashOf(newProject({ name: 'Primeiro', screens: [{ wM: 2, hM: 2 }] }));
  const b = await hashOf(newProject({ name: 'Segundo', screens: [{ wM: 3, hM: 2 }] }));
  const first = openReceivedLink(a.hash);
  await until(() => live().length === 1);
  expect(live()[0]!.textContent).toContain('Primeiro');
  const second = openReceivedLink(b.hash);
  await first; // a anterior resolveu
  await until(() => live().length === 1 && (live()[0]!.textContent ?? '').includes('Segundo'));
  // Nada navegou: o hash continua o de origem.
  expect(window.location.hash).toBe('#p=x');
  expect(await listProjects()).toHaveLength(0);
  // A folha anterior sai do DOM depois da transição de saída.
  await until(() => document.querySelectorAll('.sheet-scrim').length === 1);
  $<HTMLButtonElement>('#ol-go').click();
  await second;
  expect(window.location.hash).toBe('#setup/' + b.p.id);
  expect((await getProject(b.p.id))?.name).toBe('Segundo');
  expect(await getProject(a.p.id)).toBeUndefined();
});

test('Cancelar só escreve #setup se o hash ainda for o de origem (não desfaz um Back)', async () => {
  const { hash } = await hashOf();
  const done = openReceivedLink(hash);
  await until(() => !!$('[role="dialog"]'));
  // O utilizador navegou para outro sítio com a folha aberta.
  window.location.hash = '#calculator';
  $<HTMLButtonElement>('#ol-cancel').click();
  await done;
  expect(window.location.hash).toBe('#calculator');
});

test('Esc com o hash de origem inalterado volta a #setup', async () => {
  const { hash } = await hashOf();
  const done = openReceivedLink(hash);
  await until(() => !!$('[role="dialog"]'));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await done;
  expect(window.location.hash).toBe('#setup');
});
