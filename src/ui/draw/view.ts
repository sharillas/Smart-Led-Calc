import { LAYOUT_COLS, LAYOUT_ROWS } from '../../core/types';
import type { Catalog } from '../../core/types';
import { brandById } from '../../data/catalog';
import { el } from '../shared/dom';
import { fmtInt, plural } from '../shared/format';
import { openSheet } from '../shared/sheet';
import { mountDrawPanel } from './panel';
import { createDrawStore, type DrawState, type DrawStore, type DrawView } from './store';
import { createTable } from './table';
import { createToolbar } from './toolbar';

const LEGEND: Record<DrawView, string> = {
  plano: 'branco = tile em stock · vermelho = acima do stock',
  sinal: 'cor + número = circuito de sinal · coluna a coluna, serpentina',
  power: 'L1 âmbar · L2 azul · L3 verde · CE1+2 = L1, CE3+4 = L2, CE5+6 = L3',
};

/** Draw: mesa 24 × 12 onde se pintam tiles + painel lateral (totais, pixel map, ecrãs detetados). */
export function mountDraw(root: HTMLElement, deps: { catalog: Catalog; store?: DrawStore }): { destroy(): void } {
  const { catalog } = deps;
  const store = deps.store ?? createDrawStore({}, undefined, catalog);

  // ---- Cabeçalho da página: nome, Limpar mesa, Enviar para o Setup
  const name = el('input', {
    id: 'dw-name',
    class: 'inp dw-head__inp',
    type: 'text',
    autocomplete: 'off',
    placeholder: 'ex.: IAPMEI Batalha 2026',
    onInput: () => store.setName(name.value),
  });
  name.value = store.get().name;
  const clearBtn = el('button', { type: 'button', id: 'dw-clear', class: 'btn dw-head__btn', onClick: () => askClear() }, 'Limpar mesa');
  // A ação de enviar chega com o "Enviar para o Setup" (cria/atualiza o projeto).
  const send = el('button', { type: 'button', id: 'dw-send', class: 'btn btn-primary dw-head__btn' }, 'Enviar para o Setup');
  const head = el(
    'div',
    { class: 'dw-head' },
    el('label', { for: 'dw-name', class: 'dw-head__lbl' }, 'Projeto'),
    name,
    clearBtn,
    send,
  );

  const toolbar = createToolbar(store, catalog);
  const table = createTable(store);
  const legend = el('div', { class: 'dw-legend' });
  const hint = el('p', { class: 'dw-hint', 'aria-live': 'polite' });

  const board = el(
    'section',
    { class: 'dw-board', 'aria-labelledby': 'dw-board-title' },
    el('div', { class: 'dw-board__top' }, el('h2', { id: 'dw-board-title', class: 'dw-board__title' }, `Mesa · ${LAYOUT_COLS} × ${LAYOUT_ROWS} m`), legend),
    // `.dw-scroll` só serve para o esbatido à direita (< 900 px), que avisa que a mesa desliza.
    el('div', { class: 'dw-scroll' }, el('div', { class: 'dw-wrap' }, table.node)),
    hint,
  );
  const panel = el('aside', { class: 'dw-panel', 'aria-label': 'Resumo' });

  root.replaceChildren(el('div', { class: 'dw' }, head, toolbar.node, el('div', { class: 'dw-main' }, board, panel)));
  const side = mountDrawPanel(panel, store, catalog);

  function askClear(): void {
    const n = store.get().layout.cells.length;
    if (n === 0) return;
    const sheet = openSheet({
      title: 'Limpar a mesa?',
      body: el('p', { class: 'sheet__text' }, n === 1 ? 'O tile pintado é apagado.' : `Os ${fmtInt(n)} tiles pintados são apagados.`),
      actions: [
        { label: 'Cancelar', id: 'dw-clear-cancel', onClick: () => sheet.close() },
        {
          label: 'Limpar',
          id: 'dw-clear-go',
          danger: true,
          onClick: () => {
            sheet.close();
            store.clear();
          },
        },
      ],
    });
  }

  // A mesa só depende do resultado (mesa + marca), da vista e do stock: escrever o nome ou trocar de ferramenta não a refaz.
  let drawn: { r: unknown; view: DrawView; stock: number } | null = null;

  function render(s: DrawState): void {
    const r = store.result();
    const brand = brandById(catalog, s.brandId);
    toolbar.update(s);
    if (!drawn || drawn.r !== r || drawn.view !== s.view || drawn.stock !== brand.stock) {
      table.render(s, r, brand.stock);
      drawn = { r, view: s.view, stock: brand.stock };
    }
    legend.textContent = LEGEND[s.view];
    const tt = r.tt;
    hint.textContent =
      tt === 0
        ? 'Mesa vazia — escolhe Pintar e clica nos quadrados.'
        : `${plural(r.screens.length, 'ecrã', 'ecrãs')} · ${plural(r.circuits.length, 'circuito', 'circuitos')} · ${fmtInt(r.controller.unitsNeeded)}× ${r.controller.ctrl.name} · cada ecrã é um conjunto de tiles ligados entre si`;
    send.disabled = tt === 0;
    clearBtn.disabled = tt === 0;
    if (document.activeElement !== name && name.value !== s.name) name.value = s.name;
  }

  render(store.get());
  const unsub = store.subscribe(render);
  // Recarregar/fechar logo a seguir a pintar não perde o último traço (a gravação é adiada 150 ms).
  const onHide = (): void => store.flush();
  window.addEventListener('pagehide', onHide);

  return {
    destroy(): void {
      unsub();
      side.destroy();
      window.removeEventListener('pagehide', onHide);
      store.flush();
    },
  };
}
