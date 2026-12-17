import '../../styles/stage.css';
import { el } from '../shared/dom';

/** Caixa onde a parede projetada tem de caber (px), antes da perspetiva. */
const BOX_W = 300;
const BOX_H = 110;
/** Escala máxima (px por tile) para paredes pequenas. */
const MAX_SCALE = 42;
/** Moldura: 3 px de padding de cada lado. */
const FRAME = 6;
/** Gap entre tiles (px). */
const GAP = 1;
const STAGGER_MS = 6;
const STAGGER_MAX_MS = 280;

/** px por tile para que tiles + gaps + moldura caibam em BOX_W × BOX_H. */
export function stageScale(tw: number, th: number): number {
  const byW = (BOX_W - FRAME - (tw - 1) * GAP) / tw;
  const byH = (BOX_H - FRAME - (th - 1) * GAP) / th;
  const s = Math.min(MAX_SCALE, byW, byH);
  return Math.max(0.5, Math.floor(s * 100) / 100);
}

export interface Stage {
  update(tw: number, th: number, lit: number): void;
  destroy(): void;
}

export function mountStage(root: HTMLElement): Stage {
  const wall = el('div', { class: 'stage__wall' });
  const view = el(
    'div',
    { class: 'stage__view', 'aria-hidden': 'true' },
    el('div', { class: 'stage__floor' }),
    el('div', { class: 'stage__glow' }),
    el('div', { class: 'stage__scene' }, wall, el('div', { class: 'stage__reflect' }), el('div', { class: 'stage__shadow' })),
  );
  root.append(view);
  let raf = 0;

  return {
    update(tw: number, th: number, lit: number): void {
      const n = tw * th;
      view.style.setProperty('--tw', String(tw));
      view.style.setProperty('--th', String(th));
      view.style.setProperty('--scale', String(stageScale(tw, th)));

      const tiles = wall.children;
      while (tiles.length > n) tiles[tiles.length - 1]!.remove();
      const added: HTMLElement[] = [];
      if (tiles.length < n) {
        const animate = !reducedMotion();
        const frag = document.createDocumentFragment();
        for (let i = 0; tiles.length + frag.childNodes.length < n; i++) {
          const t = el('div', { class: animate ? 'tile tile--in' : 'tile' });
          if (animate) {
            t.style.setProperty('--d', `${Math.min(i * STAGGER_MS, STAGGER_MAX_MS)}ms`);
            added.push(t);
          }
          frag.append(t);
        }
        wall.append(frag);
      }
      for (let i = 0; i < tiles.length; i++) tiles[i]!.classList.toggle('tile--over', i >= lit);

      if (added.length && typeof requestAnimationFrame === 'function') {
        // Força o estilo inicial (opacity 0 / scale .6) antes de tirar a classe, para a transição correr.
        void wall.offsetWidth;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          for (const t of wall.querySelectorAll('.tile--in')) t.classList.remove('tile--in');
        });
      } else {
        for (const t of added) t.classList.remove('tile--in');
      }
    },
    destroy(): void {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
      view.remove();
    },
  };
}

const tweens = new WeakMap<HTMLElement, number>();

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Anima o número em `elm` de `from` para `to` (ease-out). Um tween novo cancela o anterior no mesmo elemento. */
export function tweenNumber(elm: HTMLElement, from: number, to: number, ms = 300): void {
  const gen = (tweens.get(elm) ?? 0) + 1;
  tweens.set(elm, gen);
  if (from === to || ms <= 0 || reducedMotion() || typeof requestAnimationFrame !== 'function') {
    elm.textContent = String(Math.round(to));
    return;
  }
  let start = -1;
  const step = (now: number): void => {
    if (tweens.get(elm) !== gen) return;
    if (start < 0) start = now;
    const p = Math.min(1, (now - start) / ms);
    const e = 1 - Math.pow(1 - p, 3);
    elm.textContent = String(Math.round(from + (to - from) * e));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
