import { MAX_PORT_MAX, MAX_PORT_MIN } from '../../core/types';
import type { Catalog } from '../../core/types';
import { cls, el } from '../shared/dom';
import type { DrawState, DrawStore, DrawTool, DrawView } from './store';

const TOOLS: { id: DrawTool; label: string }[] = [
  { id: 'paint', label: 'Pintar' },
  { id: 'erase', label: 'Apagar' },
];
const VIEWS: { id: DrawView; label: string }[] = [
  { id: 'plano', label: 'Plano' },
  { id: 'sinal', label: 'Sinal' },
  { id: 'power', label: 'Power' },
];

/** Segmentado com `aria-pressed`; `update` só reflete o estado (não volta a chamar `onPick`). */
function seg<T extends string>(key: string, label: string, options: { id: T; label: string }[], onPick: (v: T) => void) {
  const btns = options.map((o) =>
    el('button', { type: 'button', class: 'seg__btn', [`data-${key}`]: o.id, 'aria-pressed': 'false', onClick: () => onPick(o.id) }, o.label),
  );
  const node = el('div', { class: 'seg seg--fit dw-seg', role: 'group', 'aria-label': label }, ...btns);
  return {
    node,
    btns,
    update(v: T): void {
      options.forEach((o, i) => {
        const b = btns[i];
        if (!b) return;
        b.setAttribute('aria-pressed', String(o.id === v));
        cls(b, 'seg__btn--on', o.id === v);
      });
    },
  };
}

const sep = (): HTMLElement => el('span', { class: 'dw-bar__sep', 'aria-hidden': 'true' });

/** Barra de ferramentas do Draw (Pintar/Apagar, marca, tiles por porta, vista). */
export function createToolbar(store: DrawStore, catalog: Catalog) {
  const tools = seg('tool', 'Ferramenta', TOOLS, (v) => store.setTool(v));
  const brands = seg('brand', 'Marca', catalog.brands.map((b) => ({ id: b.id, label: b.short })), (v) => store.setBrand(v));
  const views = seg('view', 'Vista', VIEWS, (v) => store.setView(v));

  const value = el('span', { id: 'dw-maxport', class: 'dw-step__v', 'aria-live': 'polite' });
  const step = (dir: 1 | -1) =>
    el(
      'button',
      {
        type: 'button',
        class: 'dw-step__btn',
        'data-step': dir === 1 ? 'max+' : 'max-',
        'aria-label': dir === 1 ? 'Mais tiles por porta' : 'Menos tiles por porta',
        onClick: () => store.setMaxPort(store.get().layout.maxPort + dir),
      },
      dir === 1 ? '+' : '−',
    );
  const less = step(-1);
  const more = step(1);

  const node = el(
    'div',
    { class: 'dw-bar' },
    tools.node,
    sep(),
    el('div', { class: 'dw-bar__grp dw-bar__grp--brand' }, el('span', { class: 'dw-bar__lbl', id: 'dw-brand-lbl' }, 'Marca'), brands.node),
    sep(),
    el(
      'div',
      { class: 'dw-bar__grp', role: 'group', 'aria-labelledby': 'dw-max-lbl' },
      el('span', { class: 'dw-bar__lbl', id: 'dw-max-lbl' }, 'Tiles por porta'),
      el('div', { class: 'dw-step' }, less, value, more),
    ),
    sep(),
    views.node,
    el('span', { class: 'dw-bar__help' }, '1 quadrado = 1 tile 500 × 500 mm · clica ou arrasta para pintar'),
  );
  brands.node.removeAttribute('aria-label');
  brands.node.setAttribute('aria-labelledby', 'dw-brand-lbl');

  function update(s: DrawState): void {
    tools.update(s.tool);
    brands.update(s.brandId);
    views.update(s.view);
    const mp = s.layout.maxPort;
    value.textContent = String(mp);
    less.disabled = mp <= MAX_PORT_MIN;
    more.disabled = mp >= MAX_PORT_MAX;
  }

  return { node, update };
}
