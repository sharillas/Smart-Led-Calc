import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/nav.css';
import { mountPlaceholder } from './ui/placeholder';
import { cls, el } from './ui/shared/dom';

const ROUTES = [
  { hash: '#calculator', label: 'Calculator' },
  { hash: '#setup', label: 'Setup' },
  { hash: '#draw', label: 'Draw' },
] as const;

function currentRoute(): (typeof ROUTES)[number] {
  return ROUTES.find((r) => r.hash === window.location.hash) ?? ROUTES[0];
}

const root = document.getElementById('app');
if (root) {
  const view = el('main', { id: 'view' });
  const tabs = ROUTES.map((r) => el('a', { class: 'tabs__item', href: r.hash }, r.label));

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
    mountPlaceholder(view, route.label);
  };

  root.append(
    el(
      'header',
      { class: 'hdr' },
      el(
        'div',
        { class: 'hdr__lead' },
        el('img', { class: 'hdr__icon', src: '/icons/icon.svg', alt: '', width: '28', height: '28' }),
        el('h1', { class: 'brand' }, 'Smart Led ', el('span', { class: 'brand__accent' }, 'Calc')),
      ),
      el('div', { class: 'chip' }, 'P2.6 · 500 × 500 mm'),
    ),
    view,
    el('nav', { class: 'tabs', 'aria-label': 'Modos' }, ...tabs),
  );

  window.addEventListener('hashchange', render);
  render();
}
