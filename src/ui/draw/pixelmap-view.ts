import { pixelMap, pixelMapText, type PixelMap } from '../../core/pixelmap';
import type { Pack, ProjectResult } from '../../core/types';
import { cls, el } from '../shared/dom';
import { toast } from '../shared/toast';
import type { DrawStore } from './store';

/** Cores de ecrã: as mesmas classes `.c-0…c-7` da mesa (por índice do ecrã). */
const PAL_N = 8;
const PX = 192;
const PACKS: { id: Pack; label: string }[] = [
  { id: 'h', label: 'Horizontal' },
  { id: 'v', label: 'Vertical' },
];

const pct = (n: number): string => `${n * 100}%`;

/** Pré-visualização: um `.pm` com a proporção do canvas e um `.pm__scr` por ecrã, quadrado a quadrado. */
function preview(pm: PixelMap): HTMLElement {
  const box = el('div', { class: 'pm', role: 'img', 'aria-label': `Pré-visualização do pixel map, ${pm.wPx} × ${pm.hPx} px` });
  box.style.setProperty('--ar', `${pm.wTiles} / ${pm.hTiles}`);
  box.style.setProperty('--arn', String(pm.wTiles / pm.hTiles));
  pm.screens.forEach((s, i) => {
    const qs = s.mask.map((on) => el('div', { class: on ? `pm__q is-on c-${i % PAL_N}` : 'pm__q' }));
    const scr = el('div', { class: 'pm__scr', 'aria-hidden': 'true' }, ...qs, el('span', { class: 'pm__lbl' }, s.name));
    scr.style.setProperty('--l', pct(s.x / pm.wPx));
    scr.style.setProperty('--t', pct(s.y / pm.hPx));
    scr.style.setProperty('--w', pct(s.w / pm.wPx));
    scr.style.setProperty('--h', pct(s.h / pm.hPx));
    scr.style.setProperty('--cols', String(s.cols));
    scr.style.setProperty('--rows', String(s.rows));
    box.append(scr);
  });
  return box;
}

/** Cartão "Pixel map · media server": canvas, Horizontal | Vertical (grava `layout.pack`), pré-visualização, linhas e cópia. */
export function createPixelMapCard(store: DrawStore) {
  const canvas = el('div', { id: 'dw-canvas', class: 'dw-card__val' });
  const btns = PACKS.map((p) =>
    el('button', { type: 'button', class: 'seg__btn', 'data-pack': p.id, 'aria-pressed': 'false', onClick: () => store.setPack(p.id) }, p.label),
  );
  const seg = el('div', { class: 'seg dw-pm__seg', role: 'group', 'aria-label': 'Arrumação no canvas' }, ...btns);
  const stage = el('div', { class: 'dw-pm__stage' });
  const rows = el('div', { class: 'dw-pm__rows' });
  const copy = el('button', { type: 'button', id: 'dw-copy', class: 'btn dw-pm__copy', onClick: () => void doCopy() }, 'Copiar para Resolume / Pixera');
  const node = el(
    'section',
    { class: 'card dw-card', 'aria-labelledby': 'dw-pm-title' },
    el('div', { class: 'dw-card__head' }, el('h2', { id: 'dw-pm-title', class: 'dw-card__title' }, 'Pixel map · media server'), canvas),
    seg,
    stage,
    rows,
    el(
      'p',
      { class: 'dw-pm__note' },
      'Os ecrãs ficam encostados no canvas (sem o espaço físico da mesa), cada um com a sua forma real, tile a tile.',
    ),
    copy,
  );

  let pm: PixelMap | null = null;

  async function doCopy(): Promise<void> {
    if (!pm || pm.screens.length === 0) return;
    try {
      if (!navigator.clipboard) throw new Error('sem clipboard');
      await navigator.clipboard.writeText(pixelMapText(pm));
      toast('Pixel map copiado');
    } catch {
      toast('Não foi possível copiar');
    }
  }

  function render(r: ProjectResult, pack: Pack): void {
    pm = pixelMap(r, pack, PX);
    const empty = pm.screens.length === 0;
    canvas.textContent = empty ? '—' : `${pm.wPx} × ${pm.hPx} px`;
    PACKS.forEach((p, i) => {
      const b = btns[i];
      if (!b) return;
      b.setAttribute('aria-pressed', String(p.id === pack));
      cls(b, 'seg__btn--on', p.id === pack);
    });
    stage.replaceChildren(...(empty ? [] : [preview(pm)]));
    cls(stage, 'is-empty', empty);
    rows.replaceChildren(
      ...pm.screens.map((s) =>
        el(
          'div',
          { class: 'dw-pm__row' },
          el('span', { class: 'dw-pm__name' }, `${s.name} · ${s.tt} tiles`),
          el('span', { class: 'dw-pm__pos' }, `x ${s.x} · y ${s.y} · ${s.w} × ${s.h} px`),
        ),
      ),
    );
    copy.disabled = empty;
  }

  return { node, render };
}
