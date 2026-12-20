import { afterEach, expect, test } from 'vitest';
import type { Layout } from '../src/core/types';
import { getCatalog } from '../src/data/catalog';
import { createPortsPanel } from '../src/ui/draw/ports-panel';
import { createDrawStore } from '../src/ui/draw/store';

const catalog = getCatalog();
const layout = (cells: number[], extra: Partial<Layout> = {}): Layout => ({ cols: 24, rows: 12, cells, maxPort: 16, pack: 'h', ...extra });
/** Dois ecrãs: 3 tiles (P1) e 4 tiles (P2), automáticos. */
const TWO = [50, 51, 52, 122, 123, 124, 125];
/** 17 tiles soltos (um ecrã cada), manuais nas portas globais 0…16: Ctrl 1 cheia e 1 porta na Ctrl 2. */
const LOOSE = [...Array.from({ length: 12 }, (_, k) => 2 * k), 48, 50, 52, 54, 56];

function mount(l: Layout) {
  const store = createDrawStore({ layout: l, tool: 'link' }, null, catalog);
  const panel = createPortsPanel(store, catalog);
  document.body.append(panel.node);
  const update = () => panel.update(store.get(), store.portsView());
  update();
  store.subscribe(update);
  const q = <T extends Element = HTMLElement>(s: string) => panel.node.querySelector<T & Element>(s) as T;
  const chips = () => [...panel.node.querySelectorAll<HTMLButtonElement>('.dw-chip')];
  const tabs = () => [...panel.node.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  return { store, panel, q, chips, tabs };
}

afterEach(() => {
  document.body.replaceChildren();
});

test('Controladora: segmentado com o short de cada controladora; escolher muda o layout', () => {
  const { store, panel } = mount(layout(TWO));
  const btns = [...panel.node.querySelectorAll<HTMLButtonElement>('[data-ctrl]')];
  expect(btns.map((b) => b.textContent)).toEqual(catalog.controllers.map((c) => c.short ?? c.name));
  expect(panel.node.textContent).toContain('Controladora');
  expect(btns.find((b) => b.dataset.ctrl === 'mctrl4k')!.getAttribute('aria-pressed')).toBe('true');
  btns.find((b) => b.dataset.ctrl === 'mx40pro')!.click();
  expect(store.get().layout.controllerId).toBe('mx40pro');
  expect(btns.find((b) => b.dataset.ctrl === 'mx40pro')!.getAttribute('aria-pressed')).toBe('true');
});

test('Redundância: Sem / Portas / Unidade → setRedundancy', () => {
  const { store, panel } = mount(layout(TWO));
  const btns = [...panel.node.querySelectorAll<HTMLButtonElement>('[data-red]')];
  expect(btns.map((b) => b.textContent)).toEqual(['Sem', 'Portas', 'Unidade']);
  expect(btns[0]!.getAttribute('aria-pressed')).toBe('true');
  btns[1]!.click();
  expect(store.get().layout.redundancy).toBe('ports');
  expect(btns[1]!.getAttribute('aria-pressed')).toBe('true');
  btns[2]!.click();
  expect(store.get().layout.redundancy).toBe('unit');
});

test('chips: uma por porta da unidade com % por porta; is-auto / is-free; cor c-k; sem % nos separadores', () => {
  const { chips, tabs } = mount(layout(TWO));
  const c = chips();
  expect(c.length).toBe(16);
  expect(c.every((b) => b.tagName === 'BUTTON')).toBe(true);
  // 3 tiles em 16 por porta = 18,75 % → 19 %; 4 → 25 %.
  expect(c[0]!.textContent).toBe('P1 · 19 %');
  expect(c[1]!.textContent).toBe('P2 · 25 %');
  expect(c[2]!.textContent).toBe('P3 · 0 %');
  expect(c[0]!.classList.contains('is-auto')).toBe(true);
  expect(c[0]!.classList.contains('is-manual')).toBe(false);
  expect(c[2]!.classList.contains('is-free')).toBe(true);
  expect(c[0]!.classList.contains('c-0')).toBe(true);
  expect(c[9]!.classList.contains('c-1')).toBe(true);
  expect(tabs().map((t) => t.textContent)).toEqual(['Ctrl 1 · 2/16 portas']);
  expect(tabs().some((t) => t.textContent!.includes('%'))).toBe(false);
});

test('chip: clicar seleciona a porta (aria-pressed) e volta a clicar tira a seleção', () => {
  const { store, chips } = mount(layout(TWO));
  chips()[2]!.click();
  expect(store.get().port).toBe(2);
  expect(chips()[2]!.getAttribute('aria-pressed')).toBe('true');
  expect(chips().filter((b) => b.getAttribute('aria-pressed') === 'true').length).toBe(1);
  chips()[2]!.click();
  expect(store.get().port).toBeNull();
  expect(chips()[2]!.getAttribute('aria-pressed')).toBe('false');
});

test('porta manual is-manual; porta cheia (100 %) is-full', () => {
  const { chips } = mount(layout([50, 51, 52, 53], { maxPort: 4, manual: [[50, 51, 52, 53]], manualPorts: [1] }));
  expect(chips()[1]!.textContent).toBe('P2 · 100 %');
  expect(chips()[1]!.classList.contains('is-manual')).toBe(true);
  expect(chips()[1]!.classList.contains('is-full')).toBe(true);
  expect(chips()[0]!.classList.contains('is-free')).toBe(true);
});

test('separadores por unidade (role tablist): Ctrl 1 · 16/16 portas e Ctrl 2 · 1/16 portas; escolher muda as chips', () => {
  const manual = LOOSE.map((i) => [i]);
  const { store, tabs, chips, panel } = mount(layout(LOOSE, { manual, manualPorts: LOOSE.map((_, k) => k) }));
  expect(panel.node.querySelector('[role="tablist"]')).not.toBeNull();
  expect(tabs().map((t) => t.textContent)).toEqual(['Ctrl 1 · 16/16 portas', 'Ctrl 2 · 1/16 portas']);
  expect(tabs()[0]!.getAttribute('aria-selected')).toBe('true');
  expect(chips()[15]!.textContent).toBe('P16 · 6 %');
  tabs()[1]!.click();
  expect(store.get().unit).toBe(1);
  expect(tabs()[1]!.getAttribute('aria-selected')).toBe('true');
  expect(chips()[0]!.textContent).toBe('P1 · 6 %');
  expect(chips()[0]!.classList.contains('is-manual')).toBe(true);
  expect(chips()[1]!.classList.contains('is-free')).toBe(true);
  // Porta global da 2.ª unidade: 16 + 1.
  chips()[1]!.click();
  expect(store.get().port).toBe(17);
});

test('redundância Portas: chips backup "P3 ← P1" (is-backup, desativadas) a seguir às main', () => {
  const { chips } = mount(layout(TWO, { redundancy: 'ports' }));
  const c = chips();
  // MCTRL 4K (16 portas): main na metade inferior, backups fixas P9, P10…; P11–P16 também são lugar de backup
  expect(c[8]!.textContent).toBe('P9 ← P1');
  expect(c[9]!.textContent).toBe('P10 ← P2');
  expect(c[10]!.textContent).toBe('P11 · backup');
  for (const b of [c[8]!, c[9]!, c[10]!, c[15]!]) {
    expect(b.classList.contains('is-backup')).toBe(true);
    expect(b.disabled).toBe(true);
  }
  expect(c[0]!.classList.contains('is-backup')).toBe(false);
  // P3…P8 continuam livres e escolhíveis para mais main
  for (const k of [2, 3, 7]) {
    expect(c[k]!.classList.contains('is-free')).toBe(true);
    expect(c[k]!.disabled).toBe(false);
  }
});

/** `n` tiles soltos (um ecrã cada) = `n` cadeias automáticas. */
const loose = (n: number) => Array.from({ length: n }, (_, k) => 2 * k);

test('redundância Portas: com 7 main (< metade) a metade superior são backups desativadas; com 8 (= metade) fica escolhível para main', () => {
  const m7 = mount(layout(loose(7), { redundancy: 'ports' }));
  const c7 = m7.chips();
  expect(c7[7]!.classList.contains('is-free')).toBe(true); // P8 ainda é da metade inferior
  expect(c7[8]!.textContent).toBe('P9 ← P1');
  expect(c7[15]!.textContent).toBe('P16 · backup');
  for (const k of [8, 14, 15]) {
    expect(c7[k]!.classList.contains('is-backup')).toBe(true);
    expect(c7[k]!.disabled).toBe(true);
  }
  document.body.replaceChildren();
  const m8 = mount(layout(loose(8), { redundancy: 'ports' }));
  const c8 = m8.chips();
  expect(c8[7]!.classList.contains('is-backup')).toBe(false);
  expect(c8[8]!.textContent).toBe('P9 ← P1'); // a backup atribuída continua a ver-se...
  for (const k of [8, 15]) {
    expect(c8[k]!.classList.contains('is-backup')).toBe(true);
    expect(c8[k]!.disabled).toBe(false); // ...mas já se pode escolher a porta
  }
  c8[8]!.click();
  expect(m8.store.get().port).toBe(8);
  expect(c8[8]!.getAttribute('aria-pressed')).toBe('true');
  expect(document.querySelector('.toast__msg')!.textContent).toBe('A partir da 9.ª cadeia a controladora passa a precisar de uma unidade backup + splitter');
});

test('redundância Portas: o aviso da unidade backup só aparece com a metade inferior cheia', () => {
  const m = mount(layout(loose(8), { redundancy: 'ports' }));
  m.chips()[7]!.click(); // P8 é main normal: sem aviso
  expect(m.store.get().port).toBe(7);
  expect(document.querySelector('.toast__msg')).toBeNull();
  m.chips()[8]!.click();
  expect(document.querySelector('.toast__msg')!.textContent).toContain('9.ª cadeia');
  document.body.replaceChildren();
  const ok = mount(layout(loose(7), { redundancy: 'ports' }));
  ok.chips()[8]!.click(); // com 7 main a P9 é backup (desativada): nada selecionado, sem aviso
  expect(ok.store.get().port).toBeNull();
  expect(document.querySelector('.toast__msg')).toBeNull();
});

test('Repor automático: desativado sem manual; folha de confirmação; Repor apaga o manual e avisa', () => {
  const auto = mount(layout(TWO));
  expect(auto.q<HTMLButtonElement>('#dw-link-reset').textContent).toBe('Repor automático');
  expect(auto.q<HTMLButtonElement>('#dw-link-reset').disabled).toBe(true);
  document.body.replaceChildren();
  const { store, q } = mount(layout([50, 51], { manual: [[50, 51]], manualPorts: [2] }));
  const reset = q<HTMLButtonElement>('#dw-link-reset');
  expect(reset.disabled).toBe(false);
  reset.click();
  expect(document.querySelector('.sheet__title')!.textContent).toBe('Repor as ligações automáticas?');
  expect(document.querySelector('.sheet__text')!.textContent).toBe('O desenho manual dos circuitos perde-se.');
  expect([...document.querySelectorAll('.sheet button')].map((b) => b.textContent)).toEqual(expect.arrayContaining(['Cancelar', 'Repor']));
  (document.querySelector('#dw-reset-cancel') as HTMLButtonElement).click();
  expect(store.get().layout.manual).toEqual([[50, 51]]);
  reset.click();
  (document.querySelector('#dw-reset-go') as HTMLButtonElement).click();
  expect('manual' in store.get().layout).toBe(false);
  expect('manualPorts' in store.get().layout).toBe(false);
  expect(reset.disabled).toBe(true);
  expect(document.querySelector('.toast__msg')!.textContent).toBe('Ligações automáticas repostas');
});

test('separadores: setas, Home e End movem o foco e ativam a unidade; chips com role tabpanel ligadas ao separador', () => {
  const manual = LOOSE.map((i) => [i]);
  const { store, tabs, panel } = mount(layout(LOOSE, { manual, manualPorts: LOOSE.map((_, k) => k) }));
  const chipsPanel = panel.node.querySelector('.dw-ports__chips')!;
  expect(chipsPanel.getAttribute('role')).toBe('tabpanel');
  expect(tabs().every((t) => t.getAttribute('aria-controls') === chipsPanel.id)).toBe(true);
  expect(chipsPanel.getAttribute('aria-labelledby')).toBe(tabs()[0]!.id);
  const key = (k: string) => {
    const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
    (document.activeElement as HTMLElement).dispatchEvent(ev);
    return ev;
  };
  tabs()[0]!.focus();
  expect(key('ArrowRight').defaultPrevented).toBe(true);
  expect(store.get().unit).toBe(1);
  expect(document.activeElement).toBe(tabs()[1]);
  expect(tabs()[1]!.tabIndex).toBe(0);
  expect(chipsPanel.getAttribute('aria-labelledby')).toBe(tabs()[1]!.id);
  key('ArrowRight'); // volta ao início (circular)
  expect(store.get().unit).toBe(0);
  key('End');
  expect(store.get().unit).toBe(1);
  key('Home');
  expect(store.get().unit).toBe(0);
  key('ArrowLeft');
  expect(store.get().unit).toBe(1);
  expect(document.activeElement).toBe(tabs()[1]);
  // Outras teclas não mexem.
  expect(key('a').defaultPrevented).toBe(false);
});

test('setCompact: controladora e redundância saem do painel (groups) e voltam', () => {
  const { panel } = mount(layout(TWO));
  expect(panel.groups.map((g) => g.querySelector('[data-ctrl], [data-red]')!.getAttribute('data-ctrl') ?? 'red')).toEqual(['mctrl4k', 'red']);
  panel.setCompact(true);
  expect(panel.node.querySelector('[data-ctrl]')).toBeNull();
  expect(panel.node.querySelector('[data-red]')).toBeNull();
  expect(panel.node.querySelector('[role="tablist"]')).not.toBeNull();
  expect(panel.node.querySelector('#dw-link-reset')).not.toBeNull();
  const elsewhere = document.createElement('div');
  elsewhere.append(...panel.groups);
  panel.setCompact(false);
  expect(panel.node.firstElementChild!.querySelectorAll('[data-ctrl]').length).toBe(catalog.controllers.length);
  expect(panel.node.querySelectorAll('[data-red]').length).toBe(3);
  expect(elsewhere.children.length).toBe(0);
});
