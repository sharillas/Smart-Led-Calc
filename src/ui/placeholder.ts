import { el } from './shared/dom';

const COPY: Record<string, string> = {
  Calculator: 'Calculadora de ecrãs LED.',
  Setup: 'Setup chega na fase 1b.',
  Draw: 'Draw chega na fase 2.',
};

export function mountPlaceholder(root: HTMLElement, title: 'Calculator' | 'Setup' | 'Draw'): void {
  root.replaceChildren(
    el('section', { class: 'card' }, el('h2', { class: 'card__title' }, title), el('p', { class: 'card__text' }, COPY[title] ?? '')),
  );
}
