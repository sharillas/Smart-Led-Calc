import { projectItems, projectResult } from '../../storage/project-input';
import { tilesFor } from '../../core/tiles';
import type { Mount } from '../../core/types';
import { normalizeProjectInput } from '../../core/validate';
import { brandById, getCatalog } from '../../data/catalog';
import { revalidatePicking } from '../../storage/picking-state';
import { newProject, projectState, type Project } from '../../storage/projects';
import type { CalcState } from '../calculator/store';
import { el } from '../shared/dom';
import { fmt, fmtInt, plural } from '../shared/format';
import { openSheet } from '../shared/sheet';
import { MOUNTS, errorText, field, group, segmented, textInput } from './form';

export type SaveResult = { mode: 'new' | 'append'; project: Project };

type Mode = SaveResult['mode'];

const MODES: { id: Mode; label: string }[] = [
  { id: 'new', label: 'Novo projeto' },
  { id: 'append', label: 'Adicionar como ecrã a…' },
];

/** Acrescenta um ecrã ao projeto e revalida o picking (itens com quantidade nova perdem o ✓). */
function appendScreen(p: Project, wM: number, hM: number): Project {
  const catalog = getCatalog();
  const next: Project = { ...p, screens: [...p.screens, { wM, hM }] };
  const prevItems = p.screens.length > 0 ? projectItems(p, catalog) : [];
  const nextItems = projectItems(next, catalog);
  return revalidatePicking(next, prevItems, nextItems);
}

/** Pronto pela regra comum (`projectState`); um projeto que não se consegue calcular conta como aberto. */
function isPronto(p: Project): boolean {
  try {
    const catalog = getCatalog();
    const items = p.screens.length > 0 ? projectItems(p, catalog) : [];
    return projectState(p, items) === 'pronto';
  } catch {
    return false;
  }
}

/** Tiles reais do projeto (com layout conta as células pintadas, não as caixas envolventes). */
function projectTiles(p: Project): number {
  try {
    return projectResult(p, getCatalog()).tt;
  } catch {
    return 0;
  }
}

function projectMeta(p: Project): string {
  const tiles = projectTiles(p);
  const n = p.screens.length;
  return [p.client, `${plural(n, 'ecrã', 'ecrãs')} · ${fmtInt(tiles)} tiles`].filter(Boolean).join(' · ');
}

/**
 * Folha "Guardar projeto" da Calculator: novo projeto com o ecrã atual, ou o ecrã acrescentado a um
 * projeto aberto (não Pronto). Devolve o projeto por gravar, ou `null` se for cancelada.
 */
export function openSaveFromCalculator(state: CalcState, projects: Project[]): Promise<SaveResult | null> {
  const catalog = getCatalog();
  // Abertos = não Pronto (mesma regra da lista e dos cartões; um `checkedBy` sozinho não chega).
  const open = projects.filter((p) => !isPronto(p));
  const { screens } = normalizeProjectInput({ brandId: state.brandId, controllerId: '', mount: 'chao', redundancy: 'none', gapM: 0.5, screens: [{ wM: state.wM, hM: state.hM }] });
  const screen = screens[0]!;
  const t = tilesFor(screen.wM, screen.hM, catalog.tile);
  let brandName = state.brandId;
  try {
    brandName = brandById(catalog, state.brandId).short;
  } catch {
    /* marca desconhecida: mostra o id */
  }
  let mode: Mode = 'new';
  let mount: Mount = 'chao';
  // Projetos do Draw ficam na lista mas desativados: com `layout` o cálculo ignora `screens` (o ecrã perdia-se).
  const appendable = (p: Project): boolean => !p.layout;
  let chosen = open.find(appendable)?.id ?? '';

  return new Promise((resolve) => {
    const summary = el('p', { id: 'ss-summary', class: 'ss-summary' }, `${fmt(screen.wM, 1)} × ${fmt(screen.hM, 1)} m · ${fmtInt(t.tt)} tiles · ${brandName}`);

    const nameErr = errorText('ss-name-err', 'Indica um nome');
    const name = textInput('ss-name', { required: '', 'aria-required': 'true', 'aria-describedby': nameErr.id, maxlength: '120' });
    const setNameError = (on: boolean): void => {
      nameErr.hidden = !on;
      name.setAttribute('aria-invalid', String(on));
      name.classList.toggle('inp--err', on);
    };
    name.addEventListener('input', () => {
      if (name.value.trim()) setNameError(false);
    });
    const nameFld = field('ss-name', 'Nome do projeto', name, nameErr);
    const mountSeg = segmented('mount', MOUNTS, mount, (v) => (mount = v));
    const mountFld = group('ss-mount', 'Montagem', mountSeg.node);

    // Lista de projetos abertos (rádios nativos: setas mudam a escolha).
    const projList = el(
      'div',
      { class: 'ss-projs', role: 'radiogroup', 'aria-label': 'Projeto' },
      ...open.map((p) => {
        const ok = appendable(p);
        return el(
          'label',
          { class: ok ? 'ss-proj' : 'ss-proj ss-proj--off' },
          el('input', {
            type: 'radio',
            name: 'ss-proj',
            value: p.id,
            class: 'ss-proj__radio',
            checked: ok && p.id === chosen,
            disabled: !ok,
            onChange: () => (chosen = p.id),
          }),
          el(
            'span',
            { class: 'ss-proj__txt' },
            el('span', { class: 'ss-proj__name' }, p.name || 'Sem nome'),
            el('span', { class: 'ss-proj__meta' }, projectMeta(p)),
            ...(ok ? [] : [el('span', { class: 'ss-proj__note' }, 'Feito no Draw — abre-o no Draw')]),
          ),
        );
      }),
    );
    const modeSeg = segmented('mode', MODES, mode, (v) => {
      mode = v;
      sync();
    });
    // Colunas à medida do texto: "Adicionar como ecrã a…" não cabe em meia largura a 390 px.
    modeSeg.node.classList.add('seg--fit');
    // Só projetos do Draw abertos: não há onde juntar o ecrã. A opção fica desativada, com a razão à vista.
    const canAppend = open.some(appendable);
    const appendNote = el('p', { id: 'ss-append-note', class: 'ss-choice__note' }, 'Os projetos abertos foram feitos no Draw — abre-os no Draw para os alterar.');
    appendNote.hidden = canAppend;
    const appendBtn = modeSeg.node.querySelector<HTMLButtonElement>('[data-mode="append"]');
    if (appendBtn && !canAppend) {
      appendBtn.disabled = true;
      appendBtn.setAttribute('aria-describedby', appendNote.id);
    }
    const choice = el('div', { id: 'ss-choice', class: 'ss-choice' }, group('ss-mode', 'Guardar como', modeSeg.node), appendNote, projList);
    choice.hidden = open.length === 0;

    function sync(): void {
      const append = mode === 'append';
      nameFld.hidden = append;
      mountFld.hidden = append;
      projList.hidden = !append;
    }
    sync();

    function submit(): void {
      if (mode === 'append') {
        const target = open.find((p) => p.id === chosen && appendable(p));
        if (!target) return;
        sheet.close();
        resolve({ mode, project: appendScreen(target, screen.wM, screen.hM) });
        return;
      }
      if (!name.value.trim()) {
        setNameError(true);
        name.focus();
        return;
      }
      const at = new Date().toISOString();
      const project = newProject({
        name: name.value.trim(),
        mount,
        brandId: state.brandId,
        screens: [{ wM: screen.wM, hM: screen.hM }],
        createdBy: 'comercial',
        routing: 4,
        source: { kind: 'calculator', at },
      });
      sheet.close();
      resolve({ mode, project });
    }

    const form = el('form', { class: 'form', novalidate: true }, summary, nameFld, mountFld, choice);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submit();
    });

    const sheet = openSheet({
      title: 'Guardar projeto',
      body: form,
      actions: [
        {
          label: 'Cancelar',
          id: 'ss-cancel',
          onClick: () => {
            sheet.close();
            resolve(null);
          },
        },
        { label: 'Guardar', id: 'ss-save', primary: true, onClick: submit },
      ],
      onClose: () => resolve(null),
    });
  });
}
