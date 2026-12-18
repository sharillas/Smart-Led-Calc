import type { Catalog } from '../../core/types';
import { getCatalog } from '../../data/catalog';
import { listProjects, saveProject } from '../../storage/projects';
import { el, svg } from '../shared/dom';
import { plural } from '../shared/format';
import { currentPlatform, isIosBrowser, type Platform } from '../shared/platform';
import { toast } from '../shared/toast';
import { fold, projectCard, summarize, type ProjectSummary } from './cards';

type Filter = 'todos' | 'abertos' | 'prontos';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'abertos', label: 'Abertos' },
  { id: 'prontos', label: 'Prontos' },
];

export type SetupListDeps = { catalog?: Catalog; platform?: Platform };
export type SetupList = {
  destroy(): void;
  ready: Promise<void>;
  /** Volta a ler os projetos e redesenha os cartões sem remontar a lista (painel largo). */
  refresh(): Promise<void>;
  /** Marca o cartão do projeto aberto no painel direito (`aria-current="page"`). */
  setActive(id: string | null): void;
};

const IOS_KEY = 'slc.iosNoticeDismissed';

function iosDismissed(): boolean {
  try {
    return localStorage.getItem(IOS_KEY) === '1';
  } catch {
    return false;
  }
}

/** Aviso fixo no Safari do iPhone/iPad: sem instalar, o iOS pode apagar os dados do site. */
function iosNotice(): HTMLElement {
  const node = el(
    'div',
    { class: 'setup-ios', id: 'setup-ios', role: 'note' },
    el('p', { class: 'setup-ios__text' }, 'Adiciona ao ecrã principal para não perderes a separação'),
    el(
      'button',
      {
        type: 'button',
        class: 'btn setup-btn setup-btn--sec setup-ios__ok',
        id: 'setup-ios-ok',
        onClick: () => {
          try {
            localStorage.setItem(IOS_KEY, '1');
          } catch {
            /* sem armazenamento: esconde só agora */
          }
          node.remove();
          // O foco não fica perdido no <body>.
          document.getElementById('setup-new')?.focus();
        },
      },
      'Já instalei',
    ),
  );
  return node;
}

function icon(paths: string[], size = 16): SVGElement {
  return svg(
    'svg',
    { 'aria-hidden': 'true', class: 'icon', width: String(size), height: String(size), viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    ...paths.map((d) => svg('path', { d })),
  );
}

const IMPORT_ICON = ['M12 3v12', 'M7 10l5 5 5-5', 'M4 21h16'];
const SEARCH_ICON = ['M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14z', 'M20 20l-3.5-3.5'];

/** Artboard "Setup — projetos": cabeçalho com ações, pesquisa, filtros e cartões de projeto. */
export function mountSetupList(root: HTMLElement, deps: SetupListDeps = {}): SetupList {
  const catalog = deps.catalog ?? getCatalog();
  let alive = true;
  let loaded = false;
  let all: ProjectSummary[] = [];
  let query = '';
  let filter: Filter = 'todos';
  // Guardas contra duplo toque: a folha só abre depois de um import dinâmico/IndexedDB.
  let creating = false;
  let importing = false;

  async function onNew(): Promise<void> {
    if (creating) return;
    creating = true;
    try {
      const { openProjectForm } = await import('./form');
      const p = await openProjectForm();
      if (!p) return;
      const saved = await saveProject({ ...p, createdBy: 'armazem' });
      toast('Projeto guardado');
      window.location.hash = '#setup/' + saved.id;
    } catch {
      toast('Não foi possível guardar o projeto');
    } finally {
      creating = false;
    }
  }

  async function onImport(): Promise<void> {
    if (importing) return;
    importing = true;
    try {
      const { openImport } = await import('./import-sheet');
      await openImport();
    } catch {
      toast('Não foi possível abrir a importação');
    } finally {
      importing = false;
    }
  }

  const newBtn = (id?: string) =>
    el('button', { type: 'button', class: 'btn btn-primary setup-btn', ...(id ? { id } : {}), onClick: () => void onNew() }, '+ Novo');
  const importBtn = (id?: string) =>
    el(
      'button',
      { type: 'button', class: 'btn setup-btn setup-btn--sec', ...(id ? { id } : {}), 'aria-label': 'Importar projeto por link ou ficheiro', onClick: () => void onImport() },
      icon(IMPORT_ICON),
      'Importar',
    );

  // Só o contador é anunciado ("3 projetos"); a lista inteira não (pesquisar não a lê toda).
  const count = el('p', { class: 'setup-head__count', 'aria-live': 'polite' }, '');
  // Os botões do cabeçalho só existem com projetos; no estado vazio são os do próprio estado vazio
  // (com os mesmos ids `setup-new` / `setup-import`), para não haver quatro botões no ecrã.
  const acts = el('div', { class: 'setup-head__acts' });
  const head = el(
    'div',
    { class: 'setup-head' },
    el('div', { class: 'setup-head__txt' }, el('h2', { class: 'setup-head__title' }, 'Setup'), count),
    acts,
  );

  const q = el('input', { id: 'setup-q', class: 'setup-search__inp', type: 'search', placeholder: 'Pesquisar projeto ou cliente', autocomplete: 'off', enterkeyhint: 'search' });
  q.addEventListener('input', () => {
    query = q.value;
    renderList();
  });
  const search = el(
    'div',
    { class: 'setup-search' },
    el('label', { class: 'sr-only', for: 'setup-q' }, 'Pesquisar projeto ou cliente'),
    icon(SEARCH_ICON),
    q,
  );

  const filterBtns = FILTERS.map((f) =>
    el('button', { type: 'button', class: 'seg__btn', 'data-filter': f.id, 'aria-pressed': 'false', onClick: () => setFilter(f.id) }, f.label),
  );
  const filters = el('div', { class: 'seg setup-filters', role: 'group', 'aria-label': 'Filtrar projetos' }, ...filterBtns);

  const list = el('div', { class: 'setup-list' });
  const tools = el('div', { class: 'setup-tools' }, search, filters);

  const ios = isIosBrowser(deps.platform ?? currentPlatform()) && !iosDismissed() ? [iosNotice()] : [];
  root.replaceChildren(el('section', { class: 'setup', 'aria-labelledby': 'setup-title' }, head, ...ios, tools, list));
  head.querySelector('h2')?.setAttribute('id', 'setup-title');

  function setFilter(f: Filter): void {
    filter = f;
    FILTERS.forEach((x, i) => {
      const b = filterBtns[i];
      if (!b) return;
      b.setAttribute('aria-pressed', String(x.id === f));
      b.classList.toggle('seg__btn--on', x.id === f);
    });
    renderList();
  }

  function visible(): ProjectSummary[] {
    const needle = fold(query.trim());
    return all.filter((s) => {
      if (filter === 'abertos' && s.state === 'pronto') return false;
      if (filter === 'prontos' && s.state !== 'pronto') return false;
      return !needle || fold(`${s.project.name} ${s.project.client}`).includes(needle);
    });
  }

  function renderList(): void {
    // Até o IndexedDB responder não se mostra nada (evita piscar o estado vazio).
    if (!loaded) return;
    count.textContent = plural(all.length, 'projeto', 'projetos');
    if (all.length === 0) {
      tools.hidden = true;
      acts.replaceChildren();
      list.replaceChildren(
        el(
          'div',
          { class: 'setup-empty' },
          el('h3', { class: 'setup-empty__title' }, 'Ainda não há projetos'),
          el('p', { class: 'setup-empty__text' }, 'Cria um projeto ou importa um link recebido de um comercial.'),
          el('div', { class: 'setup-empty__acts' }, newBtn('setup-new'), importBtn('setup-import')),
        ),
      );
      return;
    }
    tools.hidden = false;
    if (!acts.firstChild) acts.append(importBtn('setup-import'), newBtn('setup-new'));
    const shown = visible();
    if (!shown.length) {
      list.replaceChildren(el('p', { class: 'setup-none' }, 'Nenhum projeto encontrado. Experimenta outro nome ou filtro.'));
      return;
    }
    const cards = shown.map((s, i) => {
      const card = projectCard(s);
      if (s.project.id === active) card.setAttribute('aria-current', 'page');
      // Entrada em cascata (40 ms por cartão) como no artboard, só na primeira montagem (`is-fresh`);
      // pesquisar, filtrar ou atualizar não a repetem. Só via custom property.
      if (fresh) {
        card.classList.add('is-fresh');
        card.style.setProperty('--i', String(Math.min(i, 10)));
        card.addEventListener('animationend', () => card.classList.remove('is-fresh'), { once: true });
      }
      return card;
    });
    fresh = false;
    const old = [...list.querySelectorAll<HTMLElement>(':scope > .pcard')];
    old.forEach((n) => n.classList.remove('is-fresh'));
    if (still && old.length === cards.length && old.every((n, i) => n.dataset.id === cards[i]?.dataset.id)) {
      // Mesmos cartões pela mesma ordem: troca só os que mudaram (sem saltos nem anúncios a mais).
      old.forEach((n, i) => {
        const c = cards[i]!;
        if (n.outerHTML !== c.outerHTML) n.replaceWith(c);
      });
      return;
    }
    list.replaceChildren(...cards);
  }

  let active: string | null = null;
  let still = false;
  /** Primeira vez que os cartões são desenhados (só aí há animação de entrada). */
  let fresh = true;

  function setActive(id: string | null): void {
    active = id;
    list.querySelectorAll<HTMLElement>('.pcard').forEach((n) => {
      if (id !== null && n.dataset.id === id) n.setAttribute('aria-current', 'page');
      else n.removeAttribute('aria-current');
    });
  }

  setFilter('todos');

  const load = (): Promise<void> =>
    listProjects()
      .then((projects) => {
        if (!alive) return;
        const next = projects.map((p) => summarize(p, catalog));
        if (loaded) {
          // Atualização (painel largo): os cartões já mostrados ficam no mesmo sítio; os novos entram no topo.
          const pos = new Map(all.map((s, i) => [s.project.id, i]));
          const fresh = next.filter((s) => !pos.has(s.project.id));
          const known = next.filter((s) => pos.has(s.project.id)).sort((a, b) => pos.get(a.project.id)! - pos.get(b.project.id)!);
          all = [...fresh, ...known];
          still = true;
        } else all = next;
        loaded = true;
        renderList();
        still = false;
      })
      .catch(() => {
        if (alive) toast('Não foi possível abrir os projetos');
      });

  const ready = load();
  let pending: Promise<void> | null = null;
  let again = false;

  return {
    ready,
    refresh() {
      // Pedidos durante uma leitura juntam-se numa só leitura a seguir (vários toques seguidos).
      if (pending) {
        again = true;
        return pending;
      }
      pending = ready
        .then(load)
        .then(async () => {
          while (again && alive) {
            again = false;
            await load();
          }
        })
        .finally(() => (pending = null));
      return pending;
    },
    setActive,
    destroy() {
      alive = false;
    },
  };
}
