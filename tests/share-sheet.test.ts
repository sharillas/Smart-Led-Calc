import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { newProject, type Project } from '../src/storage/projects';
import { decodeShareLink } from '../src/storage/share';
import { openShareSheet } from '../src/ui/setup/share-sheet';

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

function small(): Project {
  return newProject({ name: 'Gala Açoreana', client: 'Cliente', screens: [{ wM: 4, hM: 2.5 }] });
}

/** Nome e cliente longos e aleatórios (não comprimem): link > 2 000 caracteres. */
function huge(): Project {
  let seed = 11;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const noise = (n: number) => Array.from({ length: n }, () => chars[rnd() % chars.length]).join('');
  return newProject({ name: noise(1200), client: noise(1200), screens: Array.from({ length: 12 }, (_, i) => ({ wM: 2 + i * 0.5, hM: 3 })) });
}

function nav(withShare = false) {
  const writeText = vi.fn(async (_t: string) => undefined);
  const share = vi.fn(async (_d: ShareData) => undefined);
  return { writeText, share, nav: { clipboard: { writeText } as unknown as Clipboard, ...(withShare ? { share } : {}) } as Pick<Navigator, 'share' | 'clipboard'> };
}

beforeEach(() => {
  const app = document.createElement('div');
  app.id = 'app';
  document.body.append(app);
});
afterEach(() => {
  document.body.replaceChildren();
  document.body.className = '';
  vi.restoreAllMocks();
});

test('folha "Partilhar projeto" com Copiar link, Mostrar QR e Guardar .ledcalc', async () => {
  const n = nav();
  const s = openShareSheet(small(), { baseUrl: BASE, nav: n.nav });
  await s.ready;
  expect($('.sheet__title').textContent).toBe('Partilhar projeto');
  expect($('#sh-copy').textContent).toContain('Copiar link');
  expect($('#sh-qr').textContent).toContain('Mostrar QR');
  expect($('#sh-file').textContent).toContain('Guardar .ledcalc');
  expect($('.sh-warn')).toBeNull();
});

test('Copiar link (sem partilha nativa): copia o link e avisa "Link copiado"', async () => {
  const n = nav();
  const p = small();
  const s = openShareSheet(p, { baseUrl: BASE, nav: n.nav });
  await s.ready;
  $<HTMLButtonElement>('#sh-copy').click();
  await until(() => toastText() === 'Link copiado');
  expect(n.writeText).toHaveBeenCalledTimes(1);
  const url = n.writeText.mock.calls[0]![0];
  expect(url.startsWith(BASE + '#p=')).toBe(true);
  expect((await decodeShareLink(url)).id).toBe(p.id);
});

test('Copiar link com partilha nativa: usa navigator.share primeiro', async () => {
  const n = nav(true);
  const s = openShareSheet(small(), { baseUrl: BASE, nav: n.nav });
  await s.ready;
  $<HTMLButtonElement>('#sh-copy').click();
  await until(() => n.share.mock.calls.length === 1);
  expect(String(n.share.mock.calls[0]![0].text).startsWith(BASE + '#p=')).toBe(true);
  expect(n.writeText).not.toHaveBeenCalled();
});

test('link > 2 000: aviso na folha, Copiar link não copia nem partilha e mostra o toast', async () => {
  const n = nav(true);
  const s = openShareSheet(huge(), { baseUrl: BASE, nav: n.nav });
  await s.ready;
  expect($('.sh-warn').textContent).toMatch(/limite de 2 000/);
  $<HTMLButtonElement>('#sh-copy').click();
  await until(() => toastText() === 'Link demasiado grande — use o ficheiro .ledcalc');
  expect(n.writeText).not.toHaveBeenCalled();
  expect(n.share).not.toHaveBeenCalled();
  // Mostrar QR também recusa, com o mesmo aviso.
  document.querySelector('.toast__msg')!.textContent = '';
  $<HTMLButtonElement>('#sh-qr').click();
  await until(() => toastText() === 'Link demasiado grande — use o ficheiro .ledcalc');
  expect($('img.sh-qr__img')).toBeNull();
});

test('Mostrar QR desenha a imagem do link na folha', async () => {
  const s = openShareSheet(small(), { baseUrl: BASE, nav: nav().nav });
  await s.ready;
  $<HTMLButtonElement>('#sh-qr').click();
  await until(() => !!$('img.sh-qr__img'));
  const img = $<HTMLImageElement>('img.sh-qr__img');
  expect(img.alt).toBe('QR do link');
  expect(img.getAttribute('src')!.startsWith('data:image/png;base64,')).toBe(true);
});

test('Guardar .ledcalc: <a download> com blob URL e revoga depois do clique', async () => {
  const created: Blob[] = [];
  const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => (created.push(b as Blob), 'blob:teste'));
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  const clicks: { download: string; href: string }[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicks.push({ download: this.download, href: this.getAttribute('href') ?? '' });
  });
  const p = small();
  const s = openShareSheet(p, { baseUrl: BASE, nav: nav().nav });
  await s.ready;
  $<HTMLButtonElement>('#sh-file').click();
  expect(clicks).toEqual([{ download: 'gala-acoreana.ledcalc', href: 'blob:teste' }]);
  expect(create).toHaveBeenCalledTimes(1);
  expect(JSON.parse(await created[0]!.text()).id).toBe(p.id);
  await until(() => revoke.mock.calls.length === 1, 3000);
  expect(revoke).toHaveBeenCalledWith('blob:teste');
});
