import { compute } from '../../core/compute';
import { pickingItems } from '../../core/picking';
import type { Catalog, PickingItem } from '../../core/types';
import { projectProgress, projectState, type Project, type ProjectState } from '../../storage/projects';
import { el } from '../shared/dom';
import { fmtInt, plural } from '../shared/format';

export type ProjectSummary = {
  project: Project;
  state: ProjectState;
  done: number;
  total: number;
  faltas: number;
  tiles: number;
  brand: string;
};

/** Lista de picking de um projeto (vazia se as medidas forem inválidas, ex. projeto sem ecrãs). */
export function projectItems(p: Project, catalog: Catalog): { items: PickingItem[]; tiles: number } {
  try {
    const r = compute({ screens: p.screens, brandId: p.brandId, controllerId: p.controllerId, redundancy: p.redundancy, mount: p.mount, gapM: p.gapM }, catalog);
    return { items: pickingItems(r, catalog), tiles: r.tt };
  } catch {
    return { items: [], tiles: 0 };
  }
}

export function summarize(p: Project, catalog: Catalog): ProjectSummary {
  const { items, tiles } = projectItems(p, catalog);
  // Nome curto (como no artboard e na folha Guardar): cabe na linha de meta a 390 px.
  const brand = catalog.brands.find((b) => b.id === p.brandId)?.short ?? '';
  return { project: p, state: projectState(p, items), ...projectProgress(p, items), tiles, brand };
}

/** Minúsculas e sem acentos, para a pesquisa. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const pad = (n: number) => String(n).padStart(2, '0');

/** `2027-01-22` → `22/01/2027`; um ISO com hora usa a data local. */
export function fmtDate(s: string): string {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (d) return `${d[3]}/${d[2]}/${d[1]}`;
  const t = new Date(s);
  return Number.isNaN(t.getTime()) ? '' : `${pad(t.getDate())}/${pad(t.getMonth() + 1)}/${t.getFullYear()}`;
}

const CHIP: Record<ProjectState, { label: string; cls: string }> = {
  'por-separar': { label: 'Por separar', cls: 'chip--todo' },
  'em-curso': { label: 'Em curso', cls: 'chip--wip' },
  pronto: { label: 'Pronto', cls: 'chip--ok' },
};

export function originText(p: Project): string {
  const at = p.source?.at ? fmtDate(p.source.at) : '';
  switch (p.source?.kind) {
    case 'link':
      return at ? `recebido por link em ${at}` : 'recebido por link';
    case 'file':
      return at ? `recebido por ficheiro em ${at}` : 'recebido por ficheiro';
    case 'calculator':
      return 'criado na Calculator';
    default:
      return 'criado no Setup';
  }
}

/** Nota à direita da barra: faltas mandam; depois "conferido por"; senão a origem. */
function note(s: ProjectSummary): { text: string; err: boolean } {
  if (s.faltas > 0) return { text: `${s.faltas} em falta`, err: true };
  if (s.state === 'pronto' && s.project.picking.checkedBy) return { text: `conferido por ${s.project.picking.checkedBy}`, err: false };
  return { text: originText(s.project), err: false };
}

export function projectCard(s: ProjectSummary): HTMLAnchorElement {
  const p = s.project;
  const chip = CHIP[s.state];
  const n = note(s);
  const meta = [p.eventDate ? fmtDate(p.eventDate) : 'Sem data', plural(p.screens.length, 'ecrã', 'ecrãs'), `${fmtInt(s.tiles)} tiles`, s.brand]
    .filter(Boolean)
    .join(' · ');
  const bar = el('div', { class: 'pcard__bar' });
  bar.style.setProperty('--p', String(s.total ? s.done / s.total : 0));
  return el(
    'a',
    { class: `pcard pcard--${s.state}${s.faltas ? ' pcard--falta' : ''}`, href: `#setup/${p.id}`, 'data-id': p.id, 'data-state': s.state },
    el(
      'div',
      { class: 'pcard__top' },
      el('div', { class: 'pcard__txt' }, el('h3', { class: 'pcard__name' }, p.name || 'Sem nome'), el('p', { class: 'pcard__meta' }, meta)),
      el('span', { class: `chip ${chip.cls}` }, chip.label),
    ),
    el('div', { class: 'pcard__track', 'aria-hidden': 'true' }, bar),
    el(
      'div',
      { class: 'pcard__foot' },
      el('span', { class: 'pcard__done' }, `Separado ${s.done} / ${s.total}`),
      el('span', { class: `pcard__note${n.err ? ' pcard__note--err' : ''}` }, n.text),
    ),
  );
}
