import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/nav.css';
import './styles/calculator.css';
import './styles/sheet.css';
import { getCatalog } from './data/catalog';
import { createCalcStore } from './ui/calculator/store';
import { mountCalculator } from './ui/calculator/view';
import { mountPlaceholder } from './ui/placeholder';
import { cls, el, svg } from './ui/shared/dom';
import { checkForUpdates, isTauri } from './ui/shared/tauri';
import { toast } from './ui/shared/toast';
import { registerSW } from 'virtual:pwa-register';

type Shape = [tag: string, attrs: Record<string, string>];

const ROUTES = [
  {
    hash: '#calculator',
    label: 'Calculator',
    icon: [
      ['rect', { x: '4', y: '3', width: '16', height: '18', rx: '2' }],
      ['path', { d: 'M8 7h8M8 12h3M13 12h3M8 16h3M13 16h3' }],
    ] as Shape[],
  },
  {
    hash: '#setup',
    label: 'Setup',
    icon: [
      ['path', { d: 'M9 11l2 2 4-4' }],
      ['rect', { x: '3', y: '4', width: '18', height: '16', rx: '2' }],
    ] as Shape[],
  },
  {
    hash: '#draw',
    label: 'Draw',
    icon: [
      ['rect', { x: '3', y: '3', width: '8', height: '8' }],
      ['rect', { x: '13', y: '3', width: '8', height: '8' }],
      ['rect', { x: '3', y: '13', width: '8', height: '8' }],
    ] as Shape[],
  },
] as const;

function tabIcon(shapes: Shape[]): SVGElement {
  return svg(
    'svg',
    { 'aria-hidden': 'true', class: 'tabs__icon', width: '20', height: '20', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2' },
    ...shapes.map(([tag, attrs]) => svg(tag, attrs)),
  );
}

function currentRoute(): (typeof ROUTES)[number] {
  const h = window.location.hash;
  // `#setup/<id>` também é Setup (a página do projeto chega na Task 5).
  return ROUTES.find((r) => h === r.hash || h.startsWith(r.hash + '/')) ?? ROUTES[0];
}

let creating = false;
/** Entrada provisória do Setup: abre o formulário de projeto e grava (a lista de projetos substitui isto). */
async function newProjectFromSetup(): Promise<void> {
  // Duplo toque: a folha só abre depois dos imports; sem isto abriam-se duas.
  if (creating) return;
  creating = true;
  try {
    const [{ openProjectForm }, { saveProject }] = await Promise.all([import('./ui/setup/form'), import('./storage/projects')]);
    const p = await openProjectForm();
    if (!p) return;
    const saved = await saveProject(p);
    toast('Projeto guardado');
    window.location.hash = '#setup/' + saved.id;
  } catch {
    toast('Não foi possível guardar o projeto');
  } finally {
    creating = false;
  }
}

const root = document.getElementById('app');
if (root) {
  const view = el('main', { id: 'view' });
  const tabs = ROUTES.map((r) => el('a', { class: 'tabs__item', href: r.hash }, tabIcon(r.icon), r.label));
  const catalog = getCatalog();
  const calcStore = createCalcStore();
  let mounted: { destroy(): void } | null = null;

  const render = (): void => {
    const route = currentRoute();
    ROUTES.forEach((r, i) => {
      const tab = tabs[i];
      if (!tab) return;
      cls(tab, 'tabs__item--on', r === route);
      if (r === route) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
    view.dataset.route = route.hash.slice(1);
    mounted?.destroy();
    mounted = null;
    if (route.hash === '#calculator') mounted = mountCalculator(view, { catalog, store: calcStore });
    else if (route.hash === '#setup')
      mountPlaceholder(view, route.label, { id: 'setup-new', label: 'Novo projeto', onClick: () => void newProjectFromSetup() });
    else mountPlaceholder(view, route.label);
  };

  const chip = el('div', { class: 'chip' }, 'P2.6 · 500 × 500 mm');
  // "Atualizações" só existe na app Tauri; na web o SW trata das versões novas.
  const tail = isTauri()
    ? el(
        'div',
        { class: 'hdr__tail' },
        el('button', { type: 'button', class: 'btn btn--ghost', title: 'Procurar nova versão', onClick: () => void checkForUpdates() }, 'Atualizações'),
        chip,
      )
    : chip;

  root.append(
    el(
      'header',
      { class: 'hdr' },
      el(
        'div',
        { class: 'hdr__lead' },
        el('img', { class: 'hdr__icon', src: `${import.meta.env.BASE_URL}icons/icon.svg`, alt: '', width: '28', height: '28' }),
        el('h1', { class: 'brand' }, 'Smart Led ', el('span', { class: 'brand__accent' }, 'Calc')),
      ),
      tail,
    ),
    view,
    el('nav', { class: 'tabs', 'aria-label': 'Modos' }, ...tabs),
  );

  window.addEventListener('hashchange', render);
  render();

  // PWA: um SW novo fica à espera; o utilizador decide quando atualizar (não se perde o que está a fazer).
  // No Tauri não há SW: os ficheiros vêm embutidos no executável e as versões vêm pelo updater.
  if (!isTauri()) {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        toast('Nova versão disponível', 0, { label: 'Atualizar', onClick: () => void updateSW(true) });
      },
      onOfflineReady() {
        /* nada a mostrar */
      },
    });
  }
}
