import type { Catalog } from '../../core/types';
import { el } from '../shared/dom';
import type { Platform } from '../shared/platform';
import { mountSetupList, type SetupList } from './list';
import { mountSetupProject, type SetupProject } from './project';

export type SetupSplitDeps = { catalog?: Catalog; platform?: Platform };
export type SetupSplit = {
  /** Abre um projeto no painel direito (ou o estado "Escolhe um projeto" com `null`) sem remontar a lista. */
  select(id: string | null): Promise<void>;
  destroy(): void;
  /** Resolve quando a lista e o projeto inicial estão desenhados. */
  ready: Promise<void>;
  list: SetupList;
};

/**
 * Setup a ≥ 900 px (§4.1): painel dividido, lista de 360 px à esquerda e projeto à direita,
 * cada um com o seu scroll. `#setup` e `#setup/<id>` partilham este mount.
 */
export function mountSetupSplit(root: HTMLElement, id: string | null, deps: SetupSplitDeps = {}): SetupSplit {
  const listPane = el('div', { class: 'setup-split__list' });
  const main = el('div', { class: 'setup-split__main' });
  root.replaceChildren(el('div', { class: 'setup-split' }, listPane, main));

  const list = mountSetupList(listPane, { catalog: deps.catalog, platform: deps.platform });
  let project: SetupProject | null = null;
  let current: string | null | undefined;
  let alive = true;

  function select(next: string | null): Promise<void> {
    if (!alive) return Promise.resolve();
    // O cartão marca-se já; a lista relê os projetos (um projeto novo ou importado aparece).
    list.setActive(next);
    if (current !== undefined) void list.refresh();
    if (next === current) return project?.ready ?? Promise.resolve();
    current = next;
    project?.destroy();
    project = null;
    main.scrollTop = 0;
    if (next === null) {
      main.replaceChildren(
        el(
          'div',
          { class: 'setup-pick' },
          el('h2', { class: 'setup-pick__title' }, 'Escolhe um projeto'),
          el('p', { class: 'setup-pick__text' }, 'Seleciona um projeto na lista ou cria um novo.'),
        ),
      );
      return Promise.resolve();
    }
    project = mountSetupProject(main, next, { catalog: deps.catalog, onChange: () => void list.refresh() });
    return project.ready;
  }

  const first = select(id);
  return {
    select,
    list,
    ready: Promise.all([list.ready, first]).then(() => undefined),
    destroy() {
      alive = false;
      list.destroy();
      project?.destroy();
    },
  };
}
