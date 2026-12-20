import type { Catalog, ProjectResult } from '../../core/types';
import { cls, el, svg } from '../shared/dom';
import { fmt, fmtInt } from '../shared/format';
import { createPixelMapCard } from './pixelmap-view';
import type { DrawStore } from './store';

const PAL_N = 8;

function stat(label: HTMLElement | string, value: HTMLElement): HTMLElement {
  const lbl = typeof label === 'string' ? el('div', { class: 'dw-stat__l' }, label) : label;
  return el('div', { class: 'dw-stat' }, lbl, value);
}

/**
 * Painel do Draw (artboard): totais + ficha/stock, pixel map para o media server e ecrãs detetados.
 * Os números vêm do mesmo `ProjectResult` da mesa; só se refaz quando a mesa, a marca ou o pack mudam.
 */
export function mountDrawPanel(root: HTMLElement, store: DrawStore, catalog: Catalog): { destroy(): void } {
  const mm = catalog.tile.sizeMm / 1000;

  // ---- Cartão 1: totais + ficha/stock
  const tt = el('span', { id: 'dw-tt', class: 'dw-tot__n' });
  const screensN = el('div', { id: 'dw-screens', class: 'dw-tot__scr' });
  const kg = el('div', { id: 'dw-kg', class: 'dw-stat__v' });
  const kw = el('div', { id: 'dw-kw', class: 'dw-stat__v' });
  const phase = el('div', { id: 'dw-phase', class: 'dw-stat__v' });
  const ctrlLbl = el('div', { id: 'dw-ctrl-lbl', class: 'dw-stat__l' });
  const ctrl = el('div', { id: 'dw-ctrl', class: 'dw-stat__v' });
  const portsUsed = el('div', { id: 'dw-ports', class: 'dw-stat__v' });
  const plugMain = el('div', { id: 'dw-plug-main', class: 'box__main' });
  const plugSub = el('div', { id: 'dw-plug-sub', class: 'box__sub' });
  const stockTxt = el('span', { id: 'dw-stock', class: 'box__stock' });
  const bolt = svg(
    'svg',
    { 'aria-hidden': 'true', class: 'icon', width: '18', height: '18', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linejoin': 'round' },
    svg('path', { d: 'M13 2L4 14h6l-1 8 9-12h-6l1-8z' }),
  );
  const plug = el(
    'div',
    { id: 'dw-plug', class: 'box dw-plug' },
    el('div', { class: 'box__lead' }, bolt, el('div', { class: 'box__txt' }, plugMain, plugSub)),
    stockTxt,
  );
  const totals = el(
    'section',
    { class: 'card dw-card', 'aria-label': 'Totais' },
    el('div', { class: 'dw-tot' }, el('div', { class: 'dw-tot__tt' }, tt, el('span', { class: 'dw-tot__u' }, 'tiles')), screensN),
    el('div', { class: 'dw-stats' }, stat('Peso', kg), stat('Potência', kw), stat('Por fase', phase), stat(ctrlLbl, ctrl), stat('Portas', portsUsed)),
    plug,
  );

  // ---- Cartão 2: pixel map
  const pmCard = createPixelMapCard(store);

  // ---- Cartão 3: ecrãs detetados
  const list = el('div', { class: 'dw-scr' });
  const screensCard = el(
    'section',
    { class: 'card dw-card dw-card--list', 'aria-labelledby': 'dw-scr-title' },
    el('h2', { id: 'dw-scr-title', class: 'dw-card__title' }, 'Ecrãs detetados'),
    list,
  );

  root.replaceChildren(totals, pmCard.node, screensCard);

  function render(r: ProjectResult): void {
    const n = r.tt;
    tt.textContent = fmtInt(n);
    screensN.textContent = `${r.screens.length} ecrã(s)`;
    kg.textContent = `${fmtInt(r.weightKg)} kg`;
    kw.textContent = `${fmt(r.electrical.watts / 1000, 1)} kW`;
    phase.textContent = `${fmt(r.electrical.maxPhaseA, 1)} A`;
    ctrlLbl.textContent = r.controller.ctrl.short ?? r.controller.ctrl.name;
    ctrl.textContent = `${fmtInt(n === 0 ? 0 : r.controller.unitsNeeded)}×`;
    // Portas ocupadas (main + backups na metade superior das portas) / portas das unidades main.
    portsUsed.textContent = `${fmtInt(r.ports.length)} / ${fmtInt(Math.max(1, r.unitLoad.length) * Math.max(1, r.controller.ctrl.ports))}`;

    // A mesma caixa da Calculator (rótulo e sub-linha da ficha vêm do core); sem tiles fica neutra.
    plugMain.textContent = n === 0 ? '—' : r.plug.label;
    plugSub.textContent = n === 0 ? 'sem tiles' : r.plug.sub;
    stockTxt.textContent = n === 0 ? '' : r.stock.ok ? `stock ${r.stock.brand.stock} ✓` : `faltam ${fmtInt(r.stock.missing)}`;
    cls(plug, 'box--ok', n > 0 && r.stock.ok);
    cls(plug, 'box--err', n > 0 && !r.stock.ok);

    pmCard.render(r, store.get().layout.pack);

    list.replaceChildren(
      ...(r.screens.length === 0
        ? [el('p', { class: 'dw-scr__empty' }, 'Pinta tiles na mesa para começar.')]
        : r.screens.map((s, i) =>
            el(
              'div',
              { class: 'dw-scr__row' },
              el('span', { class: 'dw-scr__name' }, el('span', { class: `dw-scr__sw c-${i % PAL_N}`, 'aria-hidden': 'true' }), `E${i + 1}`),
              el(
                'span',
                { class: 'dw-scr__txt' },
                `${fmtInt(s.tt)} tiles · ${s.circuitSizes.length} circ. · ${fmt(s.tw * mm, 1)} × ${fmt(s.th * mm, 1)} m${s.unlinked ? ` · ${s.unlinked} por ligar` : ''}`,
              ),
            ),
          )),
    );
  }

  let last: ProjectResult | null = null;
  const update = (): void => {
    const r = store.result();
    if (r === last) return;
    last = r;
    render(r);
  };
  update();
  const unsub = store.subscribe(update);
  return { destroy: unsub };
}
