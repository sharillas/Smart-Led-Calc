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
import './styles/setup.css';
import './styles/draw.css';
import { getCatalog } from './data/catalog';
import { createCalcStore } from './ui/calculator/store';
import { mountCalculator } from './ui/calculator/view';
import { createDrawStore } from './ui/draw/store';
import { mountDraw } from './ui/draw/view';
import { mountSetupList } from './ui/setup/list';
import { mountSetupProject } from './ui/setup/project';
import { mountSetupSplit, type SetupSplit } from './ui/setup/split';
import { watchBreakpoint } from './ui/shared/breakpoint';
import { cls, el, svg } from './ui/shared/dom';
import { scheduleLegacyCacheCleanup } from './ui/shared/legacy-caches';
import { isCoarsePointer, requestPersistence } from './ui/shared/platform';
import { closeAllSheets } from './ui/shared/sheet';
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
  // `#setup/<id>` também é Setup (página do projeto).
  return ROUTES.find((r) => h === r.hash || h.startsWith(r.hash + '/')) ?? ROUTES[0];
}

const root = document.getElementById('app');
if (root) {
  const view = el('main', { id: 'view' });
  const tabs = ROUTES.map((r) => el('a', { class: 'tabs__item', href: r.hash }, tabIcon(r.icon), r.label));
  const catalog = getCatalog();
  const calcStore = createCalcStore();
  // Rascunho do Draw: vive entre mudanças de separador e volta do localStorage ao recarregar.
  const drawStore = createDrawStore({}, undefined, undefined, { coarse: isCoarsePointer() });
  let mounted: { destroy(): void } | null = null;
  let split: SetupSplit | null = null;
  const wideMq = typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 900px)') : null;

  const render = (): void => {
    // Link recebido `#p=…` (antes das rotas normais, também no arranque a frio): tira o payload do URL
    // sem criar entrada no histórico nem disparar hashchange (sem ciclos ao recarregar), mostra o Setup
    // por trás e abre a folha "Guardar nos meus projetos".
    const h = window.location.hash;
    if (h.startsWith('#p=')) {
      history.replaceState(history.state, '', window.location.pathname + window.location.search + '#setup');
      render();
      import('./ui/setup/open-link')
        .then(({ openReceivedLink }) => openReceivedLink(h))
        .catch(() => toast('Não foi possível abrir o link'));
      return;
    }
    const route = currentRoute();
    ROUTES.forEach((r, i) => {
      const tab = tabs[i];
      if (!tab) return;
      cls(tab, 'tabs__item--on', r === route);
      if (r === route) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
    view.dataset.route = route.hash.slice(1);
    let setupId: string | null = null;
    try {
      setupId = h.startsWith('#setup/') ? decodeURIComponent(h.slice('#setup/'.length)) : null;
    } catch {
      // `#setup/%E0` escrito à mão: mostra a lista em vez de uma página vazia.
      setupId = null;
    }
    const wide = wideMq?.matches ?? false;
    // Largo: `#setup` e `#setup/<id>` partilham o painel dividido; mudar de projeto não remonta a lista.
    if (route.hash === '#setup' && wide && split && mounted === split) {
      void split.select(setupId);
      return;
    }
    mounted?.destroy();
    mounted = null;
    split = null;
    if (route.hash === '#calculator') mounted = mountCalculator(view, { catalog, store: calcStore });
    else if (route.hash === '#setup') {
      void requestPersistence();
      if (wide) mounted = split = mountSetupSplit(view, setupId, { catalog });
      // Telemóvel: `#setup/<id>` é a página do projeto (picking list e separadores).
      else if (setupId !== null) mounted = mountSetupProject(view, setupId, { catalog });
      else mounted = mountSetupList(view, { catalog });
    } else {
      // `#draw/<id>`: abre a mesa de um projeto feito no Draw para o atualizar; `#draw` é a mesa livre.
      let drawId: string | null = null;
      try {
        drawId = h.startsWith('#draw/') ? decodeURIComponent(h.slice('#draw/'.length)) || null : null;
      } catch {
        drawId = null;
      }
      mounted = mountDraw(view, { catalog, store: drawStore, projectId: drawId });
    }
  };
  // Atravessar os 900 px no Setup troca entre página única e painel dividido.
  // Com uma folha aberta (Editar, Conferir…) a troca espera que ela feche: a edição nunca se perde.
  if (wideMq)
    watchBreakpoint(wideMq, () => {
      if (currentRoute().hash === '#setup') render();
    });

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

  // Mudar de página (link, Voltar) fecha as folhas abertas: as promessas pendentes resolvem `null`.
  window.addEventListener('hashchange', () => {
    closeAllSheets();
    render();
  });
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
    // Quem vem da 1.6.0: apagar as caches `led-calc-*` do SW antigo, só quando o SW novo controla a página.
    if ('serviceWorker' in navigator && typeof caches !== 'undefined') {
      const swUrl = new URL(`${import.meta.env.BASE_URL}sw.js`, location.href).href;
      scheduleLegacyCacheCleanup(navigator.serviceWorker, caches, swUrl);
    }
  }
}
