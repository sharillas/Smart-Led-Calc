import { MAX_PORT_MAX, MAX_PORT_MIN } from '../../core/types';
import type { Catalog } from '../../core/types';
import { cls, el, svg } from '../shared/dom';
import type { DrawState, DrawStore, DrawTool, DrawView } from './store';

/** Mão (Mover): a mesa desliza com o dedo em vez de pintar. */
const HAND_ICON = ['M18 11V6a2 2 0 0 0-4 0v5', 'M14 10V4a2 2 0 0 0-4 0v6', 'M10 10.5V6a2 2 0 0 0-4 0v8', 'M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.4l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15'];

/** Cabo (Ligar): duas pontas unidas por uma linha. */
const LINK_ICON = ['M9 12h6', 'M3 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0', 'M15 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0'];

function icon(paths: string[]): SVGElement {
  return svg(
    'svg',
    { 'aria-hidden': 'true', class: 'icon dw-seg__icon', width: '16', height: '16', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    ...paths.map((d) => svg('path', { d })),
  );
}

type Opt<T> = { id: T; label: string; icon?: string[] };

const TOOLS: Opt<DrawTool>[] = [
  { id: 'paint', label: 'Pintar' },
  { id: 'erase', label: 'Apagar' },
  { id: 'link', label: 'Ligar', icon: LINK_ICON },
  { id: 'move', label: 'Mover', icon: HAND_ICON },
];
const VIEWS: Opt<DrawView>[] = [
  { id: 'plano', label: 'Plano' },
  { id: 'sinal', label: 'Sinal' },
  { id: 'power', label: 'Power' },
];

/** Segmentado com `aria-pressed`; `update` só reflete o estado (não volta a chamar `onPick`). */
function seg<T extends string>(key: string, label: string, options: Opt<T>[], onPick: (v: T) => void) {
  const btns = options.map((o) =>
    el(
      'button',
      { type: 'button', class: o.icon ? 'seg__btn dw-seg__btn--icon' : 'seg__btn', [`data-${key}`]: o.id, 'aria-pressed': 'false', onClick: () => onPick(o.id) },
      ...(o.icon ? [icon(o.icon), o.label] : [o.label]),
    ),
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

/** Estado do `<details>` de ecrã estreito (`'1'` = aberto; defeito fechado). */
const MORE_KEY = 'slc.draw.more';
const readMore = (): boolean => {
  try {
    return localStorage.getItem(MORE_KEY) === '1';
  } catch {
    return false;
  }
};
const writeMore = (open: boolean): void => {
  try {
    if (open) localStorage.setItem(MORE_KEY, '1');
    else localStorage.removeItem(MORE_KEY);
  } catch {
    // Sem armazenamento: o estado só vive nesta sessão.
  }
};

/**
 * `compact` (ecrã estreito): `node` só tem as ferramentas (e a linha do Ligar) e `more` é um `<details>` com
 * Marca, Tiles por porta e Vista, para pôr depois da mesa; sem `compact`, `more` é `null` e `node` tem tudo.
 */
export function createToolbar(
  store: DrawStore,
  catalog: Catalog,
  hooks: { onResetManual?: () => void; onTool?: (tool: DrawTool) => void; compact?: boolean } = {},
) {
  const compact = Boolean(hooks.compact);
  const tools = seg('tool', 'Ferramenta', TOOLS, (v) => {
    store.setTool(v);
    hooks.onTool?.(v);
  });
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

  // Segunda linha, só com a ferramenta Ligar.
  const newBtn = el('button', { type: 'button', id: 'dw-link-new', class: 'btn dw-bar__btn', onClick: () => store.linkEnd() }, 'Novo circuito');
  const resetBtn = el('button', { type: 'button', id: 'dw-link-reset', class: 'btn dw-bar__btn', onClick: () => hooks.onResetManual?.() }, 'Repor automático');
  const linkRow = el(
    'div',
    { class: 'dw-bar__row dw-bar__row--link' },
    newBtn,
    resetBtn,
    el('span', { class: 'dw-bar__help dw-bar__help--link' }, 'Toca nos tiles pela ordem do cabo · toca num tile já ligado para cortar aí · solta o dedo para fechar o circuito'),
  );
  linkRow.hidden = true;
  // Em `compact` (ecrã estreito) a ajuda longa não aparece: a dica única do toque substitui-a.
  const help = compact ? null : el('span', { class: 'dw-bar__help' }, '1 quadrado = 1 tile 500 × 500 mm · clica ou arrasta para pintar · Mover desliza a mesa');

  const brandGrp = el('div', { class: 'dw-bar__grp dw-bar__grp--brand' }, el('span', { class: 'dw-bar__lbl', id: 'dw-brand-lbl' }, 'Marca'), brands.node);
  const stepGrp = el(
    'div',
    { class: 'dw-bar__grp', role: 'group', 'aria-labelledby': 'dw-max-lbl' },
    el('span', { class: 'dw-bar__lbl', id: 'dw-max-lbl' }, 'Tiles por porta'),
    el('div', { class: 'dw-step' }, less, value, more),
  );

  let node: HTMLElement;
  let moreNode: HTMLDetailsElement | null = null;
  if (compact) {
    node = el('div', { class: 'dw-bar dw-bar--compact' }, tools.node, linkRow);
    moreNode = el(
      'details',
      { class: 'dw-more' },
      el('summary', { class: 'dw-more__sum' }, 'Marca, tiles por porta e vista'),
      el('div', { class: 'dw-bar dw-more__body' }, brandGrp, stepGrp, views.node),
    );
    moreNode.open = readMore();
    // Lembra o estado aberto/fechado (o `toggle` do browser chega depois de `open` mudar).
    moreNode.addEventListener('toggle', () => writeMore(Boolean(moreNode?.open)));
  } else {
    node = el('div', { class: 'dw-bar' }, tools.node, sep(), brandGrp, sep(), stepGrp, sep(), views.node, ...(help ? [help] : []), linkRow);
  }
  brands.node.removeAttribute('aria-label');
  brands.node.setAttribute('aria-labelledby', 'dw-brand-lbl');

  function update(s: DrawState): void {
    tools.update(s.tool);
    brands.update(s.brandId);
    views.update(s.view);
    linkRow.hidden = s.tool !== 'link';
    if (help) help.hidden = s.tool === 'link';
    resetBtn.disabled = !s.layout.manual;
    const mp = s.layout.maxPort;
    value.textContent = String(mp);
    less.disabled = mp <= MAX_PORT_MIN;
    more.disabled = mp >= MAX_PORT_MAX;
  }

  return { node, more: moreNode, update };
}
