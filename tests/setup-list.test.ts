import 'fake-indexeddb/auto';
import { clear } from 'idb-keyval';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { compute } from '../src/core/compute';
import { pickingItems } from '../src/core/picking';
import { brandById, getCatalog } from '../src/data/catalog';
import { projectStore } from '../src/storage/db';
import { getProject, listProjects, newProject, saveProject, type Project } from '../src/storage/projects';
import { encodeShareLink } from '../src/storage/share';
import { importLedcalcText } from '../src/ui/setup/import-sheet';
import { mountSetupList } from '../src/ui/setup/list';
import { isIosBrowser } from '../src/ui/shared/platform';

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

function itemsOf(p: Project) {
  const input = { screens: p.screens, brandId: p.brandId, controllerId: p.controllerId, redundancy: p.redundancy, mount: p.mount, gapM: p.gapM };
  return pickingItems(compute(input, catalog), catalog).filter((i) => !i.warn);
}

/** Três projetos, um em cada estado; gravados por ordem para o `updatedAt` decidir a ordem da lista. */
async function seed(): Promise<{ curso: Project; novo: Project; pronto: Project }> {
  const pronto0 = newProject({
    name: 'Feira Nacional — Santarém',
    client: 'CNEMA',
    eventDate: '2027-01-09',
    screens: [{ wM: 4, hM: 2 }],
    source: { kind: 'file', at: '2026-12-10T10:00:00.000Z' },
  });
  const all = Object.fromEntries(itemsOf(pronto0).map((i) => [i.key, { status: 'done' as const }]));
  const pronto = await saveProject({ ...pronto0, picking: { items: all, checkedBy: 'Rui', checkedAt: '2026-12-11T10:00:00.000Z' } });
  await new Promise((r) => setTimeout(r, 5));
  const novo = await saveProject(
    newProject({
      name: 'Gala Smartchoice — Porto',
      client: 'Smartchoice',
      eventDate: '2027-01-22',
      screens: [{ wM: 5, hM: 3 }],
      source: { kind: 'calculator', at: '2026-12-12T10:00:00.000Z' },
    }),
  );
  await new Promise((r) => setTimeout(r, 5));
  const curso0 = newProject({
    name: 'IAPMEI Batalha',
    client: 'IAPMEI',
    eventDate: '',
    screens: [{ wM: 5, hM: 3 }, { wM: 3, hM: 2 }],
    source: { kind: 'link', at: '2026-12-14T10:00:00.000Z' },
  });
  const [a, b] = itemsOf(curso0);
  const curso = await saveProject({
    ...curso0,
    picking: { items: { [a!.key]: { status: 'done' }, [b!.key]: { status: 'falta', missing: 1 } }, checkedBy: null, checkedAt: null },
  });
  return { curso, novo, pronto };
}

let root: HTMLElement;
beforeEach(async () => {
  await clear(projectStore);
  root = document.createElement('div');
  root.id = 'app';
  document.body.append(root);
  location.hash = '#setup';
});
afterEach(() => {
  document.body.replaceChildren();
  document.body.className = '';
});

test('lista com projetos nos três estados, pela ordem de atualização', async () => {
  const { curso, novo, pronto } = await seed();
  await mountSetupList(root).ready;
  expect($('.setup-head__title').textContent).toBe('Setup');
  expect($('.setup-head__count').textContent).toBe('3 projetos');
  const cards = $$<HTMLAnchorElement>('.pcard');
  expect(cards.map((c) => c.dataset.id)).toEqual([curso.id, novo.id, pronto.id]);
  expect(cards[0]!.getAttribute('href')).toBe('#setup/' + curso.id);
  expect(cards.map((c) => c.querySelector('.chip')!.textContent)).toEqual(['Em curso', 'Por separar', 'Pronto']);
  expect(cards[0]!.querySelector('.chip')!.classList.contains('chip--wip')).toBe(true);
  expect(cards[1]!.querySelector('.chip')!.classList.contains('chip--todo')).toBe(true);
  expect(cards[2]!.querySelector('.chip')!.classList.contains('chip--ok')).toBe(true);

  const brand = brandById(catalog, curso.brandId).short;
  expect(cards[0]!.querySelector('.pcard__meta')!.textContent).toBe(`Sem data · 2 ecrãs · 84 tiles · ${brand}`);
  expect(cards[1]!.querySelector('.pcard__meta')!.textContent).toBe(`22/01/2027 · 1 ecrã · 60 tiles · ${brand}`);

  const total = itemsOf(curso).length;
  expect(cards[0]!.querySelector('.pcard__done')!.textContent).toBe(`Separado 1 / ${total}`);
  expect(cards[0]!.querySelector('.pcard__note')!.textContent).toBe('1 em falta');
  expect(cards[0]!.querySelector('.pcard__note')!.classList.contains('pcard__note--err')).toBe(true);
  expect(cards[0]!.querySelector<HTMLElement>('.pcard__bar')!.style.getPropertyValue('--p')).toBe(String(1 / total));
  expect(cards[1]!.querySelector('.pcard__note')!.textContent).toBe('criado na Calculator');
  expect(cards[2]!.querySelector('.pcard__note')!.textContent).toBe('conferido por Rui');
  // CSP: sem handlers inline; o único estilo escrito por JS são custom properties.
  expect(root.innerHTML).not.toMatch(/ on\w+=/);
  for (const n of root.querySelectorAll('[style]')) expect(n.getAttribute('style')).toMatch(/^(--[\w-]+: [^;]+;\s*)+$/);
});

test('linha de origem: link e ficheiro com data, sem origem = Setup', async () => {
  await saveProject(newProject({ name: 'A', screens: [{ wM: 2, hM: 1 }], source: { kind: 'link', at: '2026-12-14T10:00:00.000Z' } }));
  await saveProject(newProject({ name: 'B', screens: [{ wM: 2, hM: 1 }], source: { kind: 'file', at: '2026-12-15T10:00:00.000Z' } }));
  await saveProject(newProject({ name: 'C', screens: [{ wM: 2, hM: 1 }] }));
  await mountSetupList(root).ready;
  const notes = Object.fromEntries($$('.pcard').map((c) => [c.querySelector('.pcard__name')!.textContent, c.querySelector('.pcard__note')!.textContent]));
  expect(notes).toEqual({ A: 'recebido por link em 14/12/2026', B: 'recebido por ficheiro em 15/12/2026', C: 'criado no Setup' });
});

test('filtros Todos / Abertos / Prontos com aria-pressed', async () => {
  await seed();
  await mountSetupList(root).ready;
  const btns = $$<HTMLButtonElement>('[data-filter]');
  expect(btns.map((b) => b.textContent)).toEqual(['Todos', 'Abertos', 'Prontos']);
  expect(btns[0]!.getAttribute('aria-pressed')).toBe('true');
  btns[2]!.click();
  expect($$('.pcard').length).toBe(1);
  expect($('.pcard .chip').textContent).toBe('Pronto');
  expect(btns[2]!.getAttribute('aria-pressed')).toBe('true');
  expect(btns[0]!.getAttribute('aria-pressed')).toBe('false');
  btns[1]!.click();
  expect($$('.pcard .chip').map((c) => c.textContent)).toEqual(['Em curso', 'Por separar']);
});

test('pesquisa por nome ou cliente, sem acentos nem maiúsculas', async () => {
  await seed();
  await mountSetupList(root).ready;
  const q = $<HTMLInputElement>('#setup-q');
  expect(q.type).toBe('search');
  expect(q.placeholder).toBe('Pesquisar projeto ou cliente');
  expect($('label[for="setup-q"]').textContent).toBe('Pesquisar projeto ou cliente');
  const search = (v: string) => {
    q.value = v;
    q.dispatchEvent(new Event('input', { bubbles: true }));
    return $$('.pcard .pcard__name').map((n) => n.textContent);
  };
  expect(search('iapmei')).toEqual(['IAPMEI Batalha']);
  expect(search('SANTAREM')).toEqual(['Feira Nacional — Santarém']);
  expect(search('cnema')).toEqual(['Feira Nacional — Santarém']);
  expect(search('nada disto')).toEqual([]);
  expect($('.setup-none').textContent).toContain('Nenhum projeto encontrado');
});

test('estado vazio com instrução e os dois botões', async () => {
  await mountSetupList(root).ready;
  expect($$('.pcard').length).toBe(0);
  const empty = $('.setup-empty');
  expect(empty.querySelector('.setup-empty__title')!.textContent).toBe('Ainda não há projetos');
  expect(empty.querySelector('.setup-empty__text')!.textContent).toBe('Cria um projeto ou importa um link recebido de um comercial.');
  expect([...empty.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['+ Novo', 'Importar']);
  expect($('.setup-head__count').textContent).toBe('0 projetos');
  // Só os dois botões do estado vazio (o cabeçalho fica sem ações); os ids ficam nesses.
  expect($$('.setup-head button').length).toBe(0);
  expect($$('button#setup-new').length).toBe(1);
  expect($('#setup-new').closest('.setup-empty')).not.toBeNull();
  expect($('#setup-import').closest('.setup-empty')).not.toBeNull();
});

test('Importar: duplo toque abre uma só folha', async () => {
  await mountSetupList(root).ready;
  const btn = $<HTMLButtonElement>('#setup-import');
  btn.click();
  btn.click();
  await until(() => !!$('[role="dialog"]'));
  await new Promise((r) => setTimeout(r, 30));
  expect($$('[role="dialog"]').length).toBe(1);
});

test('.ledcalc com picking danificado: toast e nada gravado', async () => {
  const p = newProject({ name: 'Partido', screens: [{ wM: 5, hM: 3 }] });
  for (const picking of [{ items: null }, { items: { 'scr:tiles': { status: 'feito' } } }, { items: { 'scr:tiles': { status: 'falta', missing: 'x' } } }, 'x']) {
    expect(await importLedcalcText(JSON.stringify({ ...p, picking }))).toBe(false);
    expect($('.toast__msg').textContent).toBe('Ficheiro inválido');
  }
  expect(await listProjects()).toEqual([]);
  expect(location.hash).toBe('#setup');
  // Marca desconhecida (Task 7): cai na marca predefinida e importa.
  expect(await importLedcalcText(JSON.stringify({ ...p, brandId: 'nao-existe' }))).toBe(true);
  expect((await listProjects()).map((x) => x.brandId)).toEqual([newProject().brandId]);
});

test('um registo danificado em IndexedDB não apaga a lista', async () => {
  await seed();
  const { set } = await import('idb-keyval');
  const broken = { ...newProject({ name: 'Danificado', screens: [{ wM: 2, hM: 1 }] }), picking: { items: null }, updatedAt: '2099-01-01T00:00:00.000Z' };
  await set(broken.id, broken, projectStore);
  await mountSetupList(root).ready;
  const cards = $$('.pcard');
  expect(cards.length).toBe(4);
  const bad = cards.find((c) => c.dataset.id === broken.id)!;
  expect(bad.querySelector('.chip')!.textContent).toBe('Projeto inválido');
  expect(bad.querySelector('.pcard__note')!.textContent).toBe('dados danificados');
  expect($$('.pcard .chip').filter((c) => c.textContent === 'Pronto').length).toBe(1);
});

test('importar por link colado: cria, avisa e abre o projeto', async () => {
  await mountSetupList(root).ready;
  const p = newProject({ name: 'Gala Link', client: 'X', screens: [{ wM: 5, hM: 3 }] });
  const { url } = await encodeShareLink(p, 'https://led.smartvideo.tech/beta/');
  $<HTMLButtonElement>('#setup-import').click();
  await until(() => !!$('[role="dialog"]'));
  expect($$('[role="tab"]').map((t) => t.textContent)).toEqual(['Ficheiro', 'Colar link']);
  $<HTMLButtonElement>('[data-tab="link"]').click();
  const ta = $<HTMLTextAreaElement>('#imp-link');
  ta.value = '  ' + url.slice(url.indexOf('#p=')) + '\n';
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  $<HTMLButtonElement>('#imp-go').click();
  await until(() => location.hash === '#setup/' + p.id);
  expect((await getProject(p.id))?.name).toBe('Gala Link');
  expect($('.toast__msg').textContent).toBe('Projeto importado');
});

test('link inválido: toast e não navega', async () => {
  await mountSetupList(root).ready;
  $<HTMLButtonElement>('#setup-import').click();
  await until(() => !!$('[role="dialog"]'));
  $<HTMLButtonElement>('[data-tab="link"]').click();
  const ta = $<HTMLTextAreaElement>('#imp-link');
  ta.value = '#p=isto-nao-e-um-link';
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  $<HTMLButtonElement>('#imp-go').click();
  await until(() => $('.toast__msg')?.textContent === 'Link inválido');
  expect(location.hash).toBe('#setup');
  expect($('[role="dialog"]')).not.toBeNull();
  expect(await listProjects()).toEqual([]);
});

test('ficheiro .ledcalc: inválido avisa; criado revalida o picking', async () => {
  expect(await importLedcalcText('{nada')).toBe(false);
  expect($('.toast__msg').textContent).toBe('Ficheiro inválido');
  const p = newProject({ name: 'Ficheiro', screens: [{ wM: 5, hM: 3 }] });
  const [first] = itemsOf(p);
  const withStale = { ...p, picking: { items: { 'zzz:velho': { status: 'done' }, [first!.key]: { status: 'falta', missing: 99999 } }, checkedBy: null, checkedAt: null } };
  expect(await importLedcalcText(JSON.stringify(withStale))).toBe(true);
  const saved = (await getProject(p.id))!;
  expect(saved.picking.items['zzz:velho']).toBeUndefined();
  expect(saved.picking.items[first!.key]).toEqual({ status: 'falta', missing: first!.qty });
  expect(saved.source?.kind).toBe('file');
  expect(location.hash).toBe('#setup/' + p.id);
  expect($('.toast__msg').textContent).toBe('Projeto importado');
});

test('+ Novo: duplo toque abre uma só folha; criado no Setup fica do armazém', async () => {
  await mountSetupList(root).ready;
  const btn = $<HTMLButtonElement>('#setup-new');
  btn.click();
  btn.click();
  await until(() => !!$('[role="dialog"]'));
  await new Promise((r) => setTimeout(r, 30));
  expect($$('[role="dialog"]').length).toBe(1);
  const name = $<HTMLInputElement>('#pf-name');
  name.value = 'Do armazém';
  name.dispatchEvent(new Event('input', { bubbles: true }));
  $<HTMLButtonElement>('#pf-save').click();
  await until(() => location.hash.startsWith('#setup/'));
  const [saved] = await listProjects();
  expect(saved?.createdBy).toBe('armazem');
  expect(saved?.source?.kind).toBe('manual');
});

test('importar com marca desconhecida: toast com a marca usada', async () => {
  const p = newProject({ name: 'Marca', screens: [{ wM: 5, hM: 3 }] });
  expect(await importLedcalcText(JSON.stringify({ ...p, brandId: 'nao-existe' }))).toBe(true);
  expect($('.toast__msg').textContent).toBe(`Marca desconhecida — usada ${brandById(getCatalog(), newProject().brandId).name}`);
});

test('aria-live="polite" só no contador "N projetos", não na lista', async () => {
  await seed();
  await mountSetupList(root).ready;
  expect($('.setup-head__count').getAttribute('aria-live')).toBe('polite');
  expect($('.setup-list').hasAttribute('aria-live')).toBe(false);
  expect(root.querySelectorAll('.setup-list [aria-live]').length).toBe(0);
});

test('entrada em cascata só na primeira montagem: pesquisar não volta a pôr is-fresh', async () => {
  await seed();
  await mountSetupList(root).ready;
  expect($$('.pcard.is-fresh').length).toBe(3);
  const q = $<HTMLInputElement>('#setup-q');
  q.value = 'iapmei';
  q.dispatchEvent(new Event('input', { bubbles: true }));
  expect($$('.pcard').length).toBe(1);
  expect($$('.pcard.is-fresh').length).toBe(0);
  q.value = '';
  q.dispatchEvent(new Event('input', { bubbles: true }));
  expect($$('.pcard').length).toBe(3);
  expect($$('.pcard.is-fresh').length).toBe(0);
  // Filtrar também não.
  $<HTMLButtonElement>('[data-filter="abertos"]').click();
  $<HTMLButtonElement>('[data-filter="todos"]').click();
  expect($$('.pcard.is-fresh').length).toBe(0);
});

test('isIosBrowser: iPadOS com UA de Macintosh e maxTouchPoints > 1 conta como iOS', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
  expect(isIosBrowser({ ua: mac, standalone: false, maxTouchPoints: 5 })).toBe(true);
  // Mac a sério (sem ecrã tátil) e UA sem a informação: não.
  expect(isIosBrowser({ ua: mac, standalone: false, maxTouchPoints: 0 })).toBe(false);
  expect(isIosBrowser({ ua: mac, standalone: false })).toBe(false);
  // Instalado no ecrã principal: já não há aviso.
  expect(isIosBrowser({ ua: mac, standalone: true, maxTouchPoints: 5 })).toBe(false);
  expect(isIosBrowser({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', standalone: false })).toBe(true);
});

test('iPadOS (UA de Mac com ecrã tátil) vê o aviso de instalar', async () => {
  const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
  localStorage.removeItem('slc.iosNoticeDismissed');
  await mountSetupList(root, { platform: { ua, standalone: false, maxTouchPoints: 5 } }).ready;
  expect($('#setup-ios')).not.toBeNull();
});
