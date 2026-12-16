import { el } from './shared/dom';

const COPY: Record<string, string> = {
  Projeto: 'A lista de material deste projeto chega na próxima versão.',
  Draw: 'Draw chega na fase 2.',
};

export function mountPlaceholder(root: HTMLElement, title: 'Projeto' | 'Draw'): void {
  root.replaceChildren(
    el('section', { class: 'card' }, el('h2', { class: 'card__title' }, title), el('p', { class: 'card__text' }, COPY[title] ?? '')),
  );
}
