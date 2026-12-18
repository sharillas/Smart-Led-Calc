import 'fake-indexeddb/auto';
import { clear } from 'idb-keyval';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { projectStore } from '../src/storage/db';
import { getProject, listProjects, newProject } from '../src/storage/projects';
import { encodeShareLink } from '../src/storage/share';
import { openImport } from '../src/ui/setup/import-sheet';

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const toastText = () => document.querySelector('.toast__msg')?.textContent ?? '';

function fakeScan() {
  const stop = vi.fn();
  let onResult: ((t: string) => void) | null = null;
  const scan = vi.fn((_v: HTMLVideoElement, cb: (t: string) => void) => {
    onResult = cb;
    return { stop };
  });
  return { scan, stop, emit: (t: string) => onResult?.(t) };
}

beforeEach(async () => {
  await clear(projectStore);
  const app = document.createElement('div');
  app.id = 'app';
  document.body.append(app);
  window.location.hash = '#setup';
});
afterEach(() => {
  document.body.replaceChildren();
  document.body.className = '';
});

test('sem BarcodeDetector não há separador "Ler QR"', () => {
  void openImport({ qr: false });
  expect([...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual(['Ficheiro', 'Colar link']);
});

test('Ler QR: liga a câmara, lê o link e importa como o link colado', async () => {
  const f = fakeScan();
  const p = newProject({ name: 'Feira QR', screens: [{ wM: 3, hM: 2 }] });
  const { url } = await encodeShareLink(p, 'https://led.smartvideo.tech/');
  const closed = openImport({ qr: true, scan: f.scan });
  expect([...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual(['Ficheiro', 'Colar link', 'Ler QR']);
  $<HTMLButtonElement>('[data-tab="qr"]').click();
  expect($<HTMLButtonElement>('#imp-go').disabled).toBe(true);
  $<HTMLButtonElement>('#imp-qr-toggle').click();
  expect(f.scan).toHaveBeenCalledTimes(1);
  expect($('#imp-qr-toggle').textContent).toBe('Parar');
  expect($<HTMLVideoElement>('video.imp-video').hidden).toBe(false);
  f.emit(url + '&utm_source=x');
  await closed;
  expect(toastText()).toBe('Projeto importado');
  expect(window.location.hash).toBe('#setup/' + p.id);
  expect((await getProject(p.id))?.name).toBe('Feira QR');
});

test('Parar desliga a câmara', () => {
  const f = fakeScan();
  void openImport({ qr: true, scan: f.scan });
  $<HTMLButtonElement>('[data-tab="qr"]').click();
  $<HTMLButtonElement>('#imp-qr-toggle').click();
  $<HTMLButtonElement>('#imp-qr-toggle').click();
  expect(f.stop).toHaveBeenCalledTimes(1);
  expect($('#imp-qr-toggle').textContent).toBe('Ligar câmara');
  expect($<HTMLVideoElement>('video.imp-video').hidden).toBe(true);
});

test('fechar a folha (Esc) ou mudar de separador desliga a câmara', async () => {
  const f = fakeScan();
  const closed = openImport({ qr: true, scan: f.scan });
  $<HTMLButtonElement>('[data-tab="qr"]').click();
  $<HTMLButtonElement>('#imp-qr-toggle').click();
  $<HTMLButtonElement>('[data-tab="link"]').click();
  expect(f.stop).toHaveBeenCalledTimes(1);
  $<HTMLButtonElement>('[data-tab="qr"]').click();
  $<HTMLButtonElement>('#imp-qr-toggle').click();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await closed;
  expect(f.stop).toHaveBeenCalledTimes(2);
});

test('QR lido enquanto uma importação decorre: ignorado, com toast "Importação em curso"', async () => {
  const f = fakeScan();
  const p = newProject({ name: 'Feira QR dupla', screens: [{ wM: 3, hM: 2 }] });
  const { url } = await encodeShareLink(p, 'https://led.smartvideo.tech/');
  const closed = openImport({ qr: true, scan: f.scan });
  $<HTMLButtonElement>('[data-tab="qr"]').click();
  $<HTMLButtonElement>('#imp-qr-toggle').click();
  f.emit(url); // arranca a importação
  f.emit(url); // o detetor lê o mesmo QR outra vez enquanto a primeira decorre
  expect(toastText()).toBe('Importação em curso');
  await closed;
  expect(toastText()).toBe('Projeto importado');
  expect((await listProjects()).filter((x) => x.id === p.id)).toHaveLength(1);
});
