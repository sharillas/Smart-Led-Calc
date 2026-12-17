import type { Catalog } from '../../core/types';
import { el } from '../shared/dom';
import { PROJECT_IMPORTED, type ProjectImportedDetail } from '../shared/events';
import type { Platform } from '../shared/platform';
import { mountSetupList, type SetupList } from './list';
import { mountSetupProject, type SetupProject } from './project';

export type SetupSplitDeps = { catalog?: Catalog; platform?: Platform };
export type SetupSplit = {
  /** Abre um projeto no painel direito (ou o estado "Escolhe um projeto" com `null`) sem remontar a lista. */
  select(id: string | null, opts?: { force?: boolean }): Promise<void>;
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

  /** `force`: remonta o painel direito mesmo que `next` já esteja aberto (ex.: acabou de ser importado). */
  function select(next: string | null, opts: { force?: boolean } = {}): Promise<void> {
    if (!alive) return Promise.resolve();
    // O cartão marca-se já; a lista relê os projetos (um projeto novo ou importado aparece).
    list.setActive(next);
    if (current !== undefined) void list.refresh();
    if (next === current && !opts.force) return project?.ready ?? Promise.resolve();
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

  // Importar (ficheiro, link, QR) o projeto que está aberto à direita: recarrega-o com o registo novo.
  // Sem isto ficava a cópia antiga e o próximo toque gravava-a por cima da importação.
  const onImported = (e: Event): void => {
    const imported = (e as CustomEvent<ProjectImportedDetail>).detail?.id;
    if (imported && imported === current) void select(imported, { force: true });
  };
  window.addEventListener(PROJECT_IMPORTED, onImported);

  const first = select(id);
  return {
    select,
    list,
    ready: Promise.all([list.ready, first]).then(() => undefined),
    destroy() {
      alive = false;
      window.removeEventListener(PROJECT_IMPORTED, onImported);
      list.destroy();
      project?.destroy();
    },
  };
}
