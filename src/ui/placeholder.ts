import { el } from './shared/dom';

const COPY: Record<string, string> = {
  Setup: 'Setup chega na fase 1b.',
  Draw: 'Draw chega na fase 2.',
};

export type PlaceholderAction = { id: string; label: string; onClick: () => void };

export function mountPlaceholder(root: HTMLElement, title: 'Calculator' | 'Setup' | 'Draw', action?: PlaceholderAction): void {
  root.replaceChildren(
    el(
      'section',
      { class: 'card' },
      el('h2', { class: 'card__title' }, title),
      el('p', { class: 'card__text' }, COPY[title] ?? ''),
      ...(action ? [el('button', { type: 'button', id: action.id, class: 'btn btn-primary card__action', onClick: action.onClick }, action.label)] : []),
    ),
  );
}
