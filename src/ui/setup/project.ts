import { projectResult } from '../../storage/project-input';
import { pickingItems } from '../../core/picking';
import type { Catalog, PickingGroup, PickingItem, ProjectResult } from '../../core/types';
import { getCatalog } from '../../data/catalog';
import { checkProject, setItemStatus, setMissing, upgradeRouting } from '../../storage/picking-state';
import { deleteProject, getProject, projectProgress, projectState, saveProject, type Project } from '../../storage/projects';
import { shareSummary } from '../calculator/share';
import { cls, el, svg } from '../shared/dom';
import { fmtInt, plural } from '../shared/format';
import { renderPlan2d, type Plan2dMode } from '../shared/plan2d';
import { openSheet } from '../shared/sheet';
import { toast } from '../shared/toast';
import { fmtDate } from './cards';
import type { ShareSheetDeps } from './share-sheet';

export type ShareFn = (text: string) => Promise<'shared' | 'copied' | 'cancelled' | 'failed'>;
export type SetupProjectDeps = {
  catalog?: Catalog;
  share?: ShareFn;
  shareSheet?: ShareSheetDeps;
  /** Chamado depois de cada gravação bem-sucedida (o painel largo atualiza o cartão na lista). */
  onChange?: () => void;
};
export type SetupProject = {
  destroy(): void;
  /** Resolve quando o projeto foi lido do IndexedDB e desenhado. */
  ready: Promise<void>;
  /** Resolve quando todas as gravações pendentes terminaram. */
  settled(): Promise<void>;
};

type Tab = 'lista' | 'plano' | 'sinal' | 'power';

const TABS: { id: Tab; label: string }[] = [
  { id: 'lista', label: 'Lista' },
  { id: 'plano', label: 'Plano' },
  { id: 'sinal', label: 'Sinal' },
  { id: 'power', label: 'Power' },
];

/** Grupos pela ordem da v1.6.0, com os rótulos do artboard "Setup — picking list". */
const GROUPS: { id: PickingGroup; label: string }[] = [
  { id: 'scr', label: 'SCR · ECRÃS' },
  { id: 'est', label: 'EST · ESTRUTURA' },
  { id: 'cab', label: 'CAB · CABOS' },
  { id: 'pwr', label: 'PWR · QUADRO' },
  { id: 'ctrl', label: 'CTRL · CONTROLADORAS' },
];

const CHECKER_KEY = 'slc.checkedBy';

function icon(d: string, size: number, width = '2.2'): SVGElement {
  return svg(
    'svg',
    { 'aria-hidden': 'true', class: 'icon', width: String(size), height: String(size), viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    svg('path', { d }),
  );
}

const CHECK = 'M5 12l5 5 9-10';
const SHARE = 'M12 4v11M8 8l4-4 4 4M5 13v5a2 2 0 002 2h10a2 2 0 002-2v-5';
const TRASH = 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3';
const WARN = 'M12 9v4M12 17h.01M10.3 3.9L2.5 18a2 2 0 001.7 3h15.6a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z';

/** Texto de "Enviar faltas": uma linha por item em falta, `<missing> de <qty>`. */
export function faltasText(p: Project, items: PickingItem[]): string {
  const lines = items
    .filter((i) => !i.warn && p.picking.items[i.key]?.status === 'falta')
    .map((i) => `- ${i.name}: ${p.picking.items[i.key]?.missing ?? 0} de ${i.qty}`);
  return [`Faltas — ${p.name || 'Sem nome'}`, ...lines].join('\n');
}

/** Lista do projeto; `null` se o registo estiver danificado (picking ou medidas inválidas). */
function loadItems(raw: unknown, catalog: Catalog): { items: PickingItem[]; tiles: number; result: ProjectResult | null } | null {
  try {
    const p = raw as Project;
    if (!p || typeof p !== 'object') return null;
    const items = p.picking?.items;
    if (!items || typeof items !== 'object' || Array.isArray(items)) return null;
    if (!Array.isArray(p.screens)) return null;
    if (p.screens.length === 0) return { items: [], tiles: 0, result: null };
    const r = projectResult(p, catalog);
    return { items: pickingItems(r, catalog), tiles: r.tt, result: r };
  } catch {
    return null;
  }
}

function rememberedName(): string {
  try {
    return localStorage.getItem(CHECKER_KEY) ?? '';
  } catch {
    return '';
  }
}

function rememberName(name: string): void {
  try {
    localStorage.setItem(CHECKER_KEY, name);
  } catch {
    /* sem armazenamento: não faz mal */
  }
}

/** Artboard "Setup — picking list": cabeçalho, separadores e a lista com estado separado / em falta. */
export function mountSetupProject(root: HTMLElement, id: string, deps: SetupProjectDeps = {}): SetupProject {
  const catalog = deps.catalog ?? getCatalog();
  const share: ShareFn = deps.share ?? ((t) => shareSummary(t));
  let alive = true;
  let p: Project;
  let items: PickingItem[] = [];
  let tiles = 0;
  let result: ProjectResult | null = null;
  let tab: Tab = 'lista';
  // Separadores 2D já desenhados (e a largura com que foram desenhados).
  const drawn = new Map<Tab, number>();
  let saving: Promise<void> = Promise.resolve();
  let busy = false;
  let sharing = false;
  let deleted = false;

  const page = el('section', { class: 'pl', 'aria-labelledby': 'pl-title' });
  root.replaceChildren(page);

  // Referências da Lista (atualizadas sem reconstruir tudo a cada toque).
  const rows = new Map<string, HTMLElement>();
  let bar: HTMLElement | null = null;
  let progText: HTMLElement | null = null;
  let progWrap: HTMLElement | null = null;
  let faltasBtn: HTMLButtonElement | null = null;
  let conferSlot: HTMLElement | null = null;

  function persist(): void {
    // Projeto apagado: um toque atrasado não o volta a criar.
    if (deleted) return;
    const snap = p;
    saving = saving
      .then(() => saveProject(snap))
      .then(
        () => {
          if (alive) deps.onChange?.();
        },
        () => {
          if (alive) toast('Não foi possível guardar');
        },
      );
  }

  // ---- Registo danificado / inexistente
  function renderNotice(title: string, text: string, name?: string): void {
    page.replaceChildren(
      el(
        'header',
        { class: 'pl-head' },
        el('a', { class: 'pl-back', href: '#setup' }, '‹ Setup'),
        el('div', { class: 'pl-head__txt' }, el('h2', { class: 'pl-title', id: 'pl-title' }, name || title)),
        el('span', { class: 'pl-head__spacer', 'aria-hidden': 'true' }),
      ),
      el(
        'div',
        { class: 'pl-notice', role: 'alert' },
        el('h3', { class: 'pl-notice__title' }, title),
        el('p', { class: 'pl-notice__text' }, text),
        el('a', { class: 'btn setup-btn setup-btn--sec pl-notice__back', href: '#setup' }, 'Voltar'),
      ),
    );
  }

  // ---- Cabeçalho
  function header(): HTMLElement {
    const brand = catalog.brands.find((b) => b.id === p.brandId)?.short ?? '';
    const date = p.eventDate ? fmtDate(p.eventDate) : '';
    const meta = [date || 'Sem data', plural(p.screens.length, 'ecrã', 'ecrãs'), `${fmtInt(tiles)} tiles`, p.layout ? 'forma livre' : '', brand, p.mount === 'suspenso' ? 'Suspenso' : 'Chão']
      .filter(Boolean)
      .join(' · ');
    return el(
      'header',
      { class: 'pl-head' },
      el('a', { class: 'pl-back', href: '#setup' }, '‹ Setup'),
      el(
        'div',
        { class: 'pl-head__txt' },
        el('h2', { class: 'pl-title', id: 'pl-title' }, p.name || 'Sem nome'),
        el('p', { class: 'pl-meta' }, meta),
        // Ligações manuais incompletas (Draw): estes tiles não entram em nenhum circuito nem porta.
        ...(result && result.unlinked > 0
          ? [el('p', { class: 'pl-meta is-warn', id: 'pl-unlinked' }, `${plural(result.unlinked, 'tile', 'tiles')} por ligar — sem circuito nem porta`)]
          : []),
      ),
      el(
        'div',
        { class: 'pl-head__acts' },
        el(
          'button',
          { type: 'button', class: 'pl-edit pl-share', id: 'pl-share', 'aria-label': 'Partilhar', onClick: () => void onShare() },
          icon(SHARE, 20, '2'),
          el('span', { class: 'pl-share__lbl' }, 'Partilhar'),
        ),
        el('button', { type: 'button', class: 'pl-edit', id: 'pl-edit', onClick: () => void onEdit() }, 'Editar'),
        // Feito no Draw: os ecrãs mudam-se na mesa. Telemóvel: passa para o fim da lista, como "Apagar projeto".
        ...(p.layout ? [el('button', { type: 'button', class: 'pl-edit pl-draw--head', id: 'pl-draw', onClick: () => openInDraw() }, 'Abrir no Draw')] : []),
        el(
          'button',
          { type: 'button', class: 'pl-edit pl-share pl-del pl-del--head', id: 'pl-delete', 'aria-label': 'Apagar projeto', onClick: () => onDelete() },
          icon(TRASH, 20, '2'),
          el('span', { class: 'pl-share__lbl' }, 'Apagar'),
        ),
      ),
    );
  }

  // ---- Separadores
  function tabs(): HTMLElement {
    const btns = TABS.map((t) =>
      el(
        'button',
        {
          type: 'button',
          role: 'tab',
          class: 'pl-tab',
          id: `pl-tab-${t.id}`,
          'data-tab': t.id,
          'aria-controls': `pl-panel-${t.id}`,
          'aria-selected': String(t.id === tab),
          tabindex: t.id === tab ? '0' : '-1',
          onClick: () => pick(t.id, false),
        },
        t.label,
      ),
    );
    const list = el('div', { class: 'pl-tabs', role: 'tablist', 'aria-label': 'Vistas do projeto' }, ...btns);
    list.addEventListener('keydown', (e) => {
      const i = TABS.findIndex((t) => t.id === tab);
      const n = TABS.length;
      const k = (e as KeyboardEvent).key;
      const to = k === 'ArrowRight' ? (i + 1) % n : k === 'ArrowLeft' ? (i - 1 + n) % n : k === 'Home' ? 0 : k === 'End' ? n - 1 : -1;
      const next = TABS[to];
      if (!next) return;
      e.preventDefault();
      pick(next.id, true);
    });
    function pick(t: Tab, focus: boolean): void {
      tab = t;
      btns.forEach((b, i) => {
        const on = TABS[i]?.id === t;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
        cls(b, 'pl-tab--on', on);
        if (on && focus) b.focus();
      });
      page.querySelectorAll<HTMLElement>('[role="tabpanel"]').forEach((panel) => (panel.hidden = panel.dataset.tab !== t));
      draw2d(t);
    }
    btns.forEach((b, i) => cls(b, 'pl-tab--on', TABS[i]?.id === tab));
    return list;
  }

  function panel(t: Tab, ...children: HTMLElement[]): HTMLElement {
    const node = el('div', { class: `pl-panel pl-panel--${t}`, role: 'tabpanel', id: `pl-panel-${t}`, 'data-tab': t, 'aria-labelledby': `pl-tab-${t}`, tabindex: '0' }, ...children);
    node.hidden = t !== tab;
    return node;
  }

  // ---- Lista
  function row(it: PickingItem): HTMLElement {
    if (it.warn) {
      return el(
        'div',
        { class: 'item item--warn', 'data-key': it.key, role: 'note' },
        el(
          'div',
          { class: 'item__main' },
          el('div', { class: 'item__txt' }, el('p', { class: 'item__name' }, it.name), el('p', { class: 'item__rule' }, it.rule)),
          ...(it.qtyText ? [el('span', { class: 'item__qty' }, it.qtyText)] : []),
        ),
      );
    }
    const entry = p.picking.items[it.key];
    const status = entry?.status ?? 'todo';
    const done = status === 'done';
    const falta = status === 'falta';
    const missing = falta ? (entry?.missing ?? 0) : 0;

    const check = el(
      'button',
      {
        type: 'button',
        class: 'item__check',
        'data-act': 'done',
        'aria-pressed': String(done),
        'aria-label': `Marcar ${it.name} como separado`,
        onClick: () => change(it.key, setItemStatus(p, it.key, done ? 'todo' : 'done')),
      },
      el('span', { class: 'item__box', 'aria-hidden': 'true' }, icon(CHECK, 18, '3')),
    );
    const warn = el(
      'button',
      {
        type: 'button',
        class: 'item__warn',
        'data-act': 'falta',
        'aria-pressed': String(falta),
        'aria-label': `Marcar ${it.name} em falta`,
        disabled: it.qty < 1,
        onClick: () => change(it.key, falta ? setItemStatus(p, it.key, 'todo') : setMissing(p, it.key, 1, it.qty)),
      },
      el('span', { class: 'item__wbox', 'aria-hidden': 'true' }, icon(WARN, 16)),
    );
    const rule = el('p', { class: 'item__rule' });
    if (entry?.changed) rule.append(el('span', { class: 'item__changed' }, 'quantidade alterada'), ' · ');
    rule.append(it.rule);

    const main = el(
      'div',
      { class: 'item__main' },
      check,
      el('div', { class: 'item__txt' }, el('p', { class: 'item__name' }, it.name), rule),
      el('span', { class: 'item__qty' }, it.qtyText),
      warn,
    );
    const node = el('div', { class: `item${done ? ' item--done' : ''}${falta ? ' item--falta' : ''}`, 'data-key': it.key, 'data-status': status }, main);
    if (falta) {
      const less = el(
        'button',
        { type: 'button', class: 'item__step', 'data-act': 'less', 'aria-label': `Menos ${it.name} em falta`, onClick: () => change(it.key, setMissing(p, it.key, missing - 1, it.qty)) },
        '−',
      );
      const more = el(
        'button',
        {
          type: 'button',
          class: 'item__step',
          'data-act': 'more',
          'aria-label': `Mais ${it.name} em falta`,
          disabled: missing >= it.qty,
          onClick: () => change(it.key, setMissing(p, it.key, missing + 1, it.qty)),
        },
        '+',
      );
      node.append(
        el(
          'div',
          { class: 'item__falta' },
          el('span', { class: 'item__flabel' }, 'Em falta'),
          el('div', { class: 'item__stepper' }, less, el('span', { class: 'item__miss' }, String(missing)), more),
          el('span', { class: 'item__fsep' }, `separados ${it.qty - missing} de ${it.qty}`),
        ),
      );
    }
    return node;
  }

  function change(key: string, next: Project): void {
    p = next;
    persist();
    refreshRow(key);
    refreshProgress();
    refreshFooter();
  }

  function refreshRow(key: string): void {
    const old = rows.get(key);
    const it = items.find((i) => i.key === key);
    if (!old || !it) return;
    const active = document.activeElement;
    const act = active instanceof HTMLElement && old.contains(active) ? active.dataset.act : undefined;
    const fresh = row(it);
    old.replaceWith(fresh);
    rows.set(key, fresh);
    if (act) {
      const target = fresh.querySelector<HTMLButtonElement>(`[data-act="${act}"]:not(:disabled)`) ?? fresh.querySelector<HTMLButtonElement>('[data-act="falta"]');
      target?.focus();
    }
  }

  function refreshProgress(): void {
    if (!bar || !progText || !progWrap) return;
    const { done, total, faltas } = projectProgress(p, items);
    bar.style.setProperty('--p', String(total ? done / total : 0));
    cls(progWrap, 'pl-prog--falta', faltas > 0);
    cls(progWrap, 'pl-prog--ok', !!confirmedBy());
    progText.replaceChildren(`separados ${done} de ${total}`, ...(faltas ? [el('span', { class: 'pl-prog__falta' }, ` · ${faltas} em falta`)] : []));
  }

  function lista(): HTMLElement {
    rows.clear();
    bar = el('div', { class: 'pl-prog__bar' });
    progText = el('p', { class: 'pl-prog__txt', 'aria-live': 'polite' });
    progWrap = el('div', { class: 'pl-prog' }, el('div', { class: 'pl-prog__track', 'aria-hidden': 'true' }, bar), progText);
    const groups = GROUPS.map((g) => {
      const its = items.filter((i) => i.group === g.id);
      if (its.length === 0) return null;
      const nodes = its.map((it) => {
        const r = row(it);
        rows.set(it.key, r);
        return r;
      });
      return el('section', { class: 'pl-group', 'aria-labelledby': `pl-g-${g.id}` }, el('h3', { class: 'pl-group__label', id: `pl-g-${g.id}` }, g.label), ...nodes);
    }).filter((n): n is HTMLElement => !!n);
    const body = groups.length ? groups : [el('p', { class: 'setup-none' }, 'Este projeto ainda não tem ecrãs. Usa Editar para os adicionar.')];
    // Telemóvel: o cabeçalho não tem espaço para mais um botão; "Apagar projeto" fica no fim da lista.
    const delFoot = el('button', { type: 'button', class: 'pl-del-foot', id: 'pl-delete-foot', onClick: () => onDelete() }, 'Apagar projeto');
    const drawFoot = p.layout ? [el('button', { type: 'button', class: 'pl-draw-foot', id: 'pl-draw-foot', onClick: () => openInDraw() }, 'Abrir no Draw')] : [];
    const node = panel('lista', progWrap, el('div', { class: 'pl-groups' }, ...body), ...drawFoot, delFoot);
    refreshProgress();
    return node;
  }

  /** Quem conferiu, só se o projeto ainda está Pronto (um `checkedBy` antigo com itens por separar não conta). */
  function confirmedBy(): string | null {
    const by = p.picking.checkedBy;
    return by && projectState(p, items) === 'pronto' ? by : null;
  }

  // ---- Rodapé
  function refreshFooter(): void {
    if (!faltasBtn || !conferSlot) return;
    const { done, total, faltas } = projectProgress(p, items);
    faltasBtn.disabled = faltas === 0;
    cls(faltasBtn, 'pl-foot__btn--falta', faltas > 0);
    const checked = confirmedBy();
    if (checked) {
      if (conferSlot.querySelector('.pl-confirmed')) return;
      conferSlot.replaceChildren(
        el(
          'div',
          { class: 'pl-confirmed', id: 'pl-confirmed', role: 'status', tabindex: '-1' },
          el('span', { class: 'pl-confirmed__main' }, 'Conferido ✓'),
          el('span', { class: 'pl-confirmed__by' }, ` por ${checked}`),
        ),
      );
      return;
    }
    let btn = conferSlot.querySelector<HTMLButtonElement>('#pl-conferir');
    if (!btn) {
      btn = el('button', { type: 'button', class: 'pl-foot__btn pl-foot__btn--confer', id: 'pl-conferir', onClick: () => onConfer() }, 'Conferir');
      conferSlot.replaceChildren(btn);
    }
    btn.disabled = !(total > 0 && done === total && faltas === 0);
  }

  function footer(): HTMLElement {
    faltasBtn = el('button', { type: 'button', class: 'pl-foot__btn', id: 'pl-faltas', onClick: () => void onSendFaltas() }, 'Enviar faltas');
    // Sem ecrãs não há plano nem lista para imprimir.
    const pdf = el('button', { type: 'button', class: 'pl-foot__btn pl-foot__btn--pdf', id: 'pl-pdf', disabled: !result, onClick: () => void onPdf() }, 'PDF projeto');
    conferSlot = el('div', { class: 'pl-foot__slot' });
    const node = el('div', { class: 'pl-foot' }, faltasBtn, pdf, conferSlot);
    refreshFooter();
    return node;
  }

  // ---- Plano / Sinal / Power (desenhados só quando o separador é mostrado)
  const MODES: Partial<Record<Tab, Plan2dMode>> = { plano: 'plan', sinal: 'signal', power: 'power' };

  function draw2d(t: Tab, force = false): void {
    const mode = MODES[t];
    const node = page.querySelector<HTMLElement>(`#pl-panel-${t}`);
    if (!mode || !node || node.hidden) return;
    const width = node.clientWidth;
    if (!force && drawn.has(t) && drawn.get(t) === width) return;
    drawn.set(t, width);
    if (!result) {
      node.replaceChildren(el('p', { class: 'pl-empty' }, 'Este projeto ainda não tem ecrãs.'));
      return;
    }
    renderPlan2d(node, result, mode);
  }

  // Redesenha o separador visível quando a largura muda (rodar o telemóvel, redimensionar).
  let resizeTimer = 0;
  const onResize = (): void => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (alive && drawn.has(tab)) draw2d(tab);
    }, 150);
  };
  window.addEventListener('resize', onResize);

  function renderAll(): void {
    drawn.clear();
    page.replaceChildren(header(), tabs(), lista(), panel('plano'), panel('sinal'), panel('power'), footer());
    draw2d(tab, true);
  }

  // ---- Ações
  async function onSendFaltas(): Promise<void> {
    const r = await share(faltasText(p, items));
    if (r === 'copied') toast('Faltas copiadas');
    else if (r === 'failed') toast('Não foi possível partilhar as faltas');
  }

  function onConfer(): void {
    if (busy) return;
    busy = true;
    const err = el('p', { id: 'pc-name-err', class: 'fld__err', 'aria-live': 'polite' }, 'Indica o teu nome');
    err.hidden = true;
    const inp = el('input', { id: 'pc-name', class: 'inp', type: 'text', autocomplete: 'name', maxlength: '60', 'aria-describedby': err.id });
    inp.value = rememberedName();
    const body = el('div', { class: 'fld' }, el('label', { class: 'label', for: inp.id }, 'O teu nome'), inp, err);
    const go = (): void => {
      const name = inp.value.trim();
      if (!name) {
        err.hidden = false;
        inp.setAttribute('aria-invalid', 'true');
        cls(inp, 'inp--err', true);
        inp.focus();
        return;
      }
      let next: Project;
      try {
        next = checkProject(p, name, items);
      } catch {
        sheet.close();
        busy = false;
        toast('Ainda há itens por separar');
        return;
      }
      rememberName(name);
      sheet.close();
      busy = false;
      p = next;
      persist();
      refreshProgress();
      refreshFooter();
      document.getElementById('pl-confirmed')?.focus();
      toast('Projeto conferido');
    };
    inp.addEventListener('input', () => {
      err.hidden = true;
      inp.removeAttribute('aria-invalid');
      cls(inp, 'inp--err', false);
    });
    inp.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter') {
        e.preventDefault();
        go();
      }
    });
    const sheet = openSheet({
      title: 'Conferir projeto',
      body,
      actions: [
        {
          label: 'Cancelar',
          onClick: () => {
            sheet.close();
            busy = false;
          },
        },
        { label: 'Conferir', id: 'pc-go', primary: true, onClick: go },
      ],
      onClose: () => (busy = false),
    });
  }

  async function onPdf(): Promise<void> {
    if (busy || !result) return;
    busy = true;
    try {
      // Import dinâmico: o jsPDF fica num chunk à parte e só é carregado ao carregar no botão.
      const { saveProjectPdf } = await import('../../pdf/project');
      await saveProjectPdf(p, result);
      if (alive) toast('PDF gerado');
    } catch {
      if (alive) toast('Não foi possível gerar o PDF');
    } finally {
      busy = false;
    }
  }

  async function onShare(): Promise<void> {
    // Duplo toque durante o import dinâmico abria duas folhas; depois de aberta, a página fica `inert`.
    if (busy || sharing) return;
    sharing = true;
    try {
      const { openShareSheet } = await import('./share-sheet');
      if (alive) openShareSheet(p, deps.shareSheet ?? {});
    } finally {
      sharing = false;
    }
  }

  /** "Apagar projeto": confirmação com o nome; depois volta ao Setup (no painel largo, ao estado vazio). */
  function onDelete(): void {
    if (busy) return;
    busy = true;
    const name = p.name || 'Sem nome';
    // Com a eliminação em curso, Esc fecha a folha mas `busy` só se liberta quando ela termina.
    let deleting = false;
    const go = async (): Promise<void> => {
      sheet.buttons.forEach((b) => (b.disabled = true));
      deleted = true;
      deleting = true;
      try {
        // Gravações pendentes primeiro: nenhuma volta a criar o projeto depois de apagado.
        await saving;
        await deleteProject(p.id);
        sheet.close();
        toast('Projeto apagado');
        window.location.hash = '#setup';
      } catch {
        deleted = false;
        sheet.close();
        toast('Não foi possível apagar o projeto');
      } finally {
        deleting = false;
        busy = false;
      }
    };
    const sheet = openSheet({
      title: `Apagar «${name}»?`,
      body: el('p', { class: 'sheet__text' }, 'Esta ação não pode ser anulada.'),
      actions: [
        {
          label: 'Cancelar',
          id: 'pd-cancel',
          onClick: () => {
            sheet.close();
            busy = false;
          },
        },
        { label: 'Apagar', id: 'pd-go', danger: true, onClick: () => void go() },
      ],
      onClose: () => {
        if (!deleting) busy = false;
      },
    });
  }

  /** Projeto feito no Draw: volta à mesa para mudar a forma (`#draw/<id>`). */
  function openInDraw(): void {
    if (busy) return;
    window.location.hash = '#draw/' + p.id;
  }

  async function onEdit(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      const { openProjectForm } = await import('./form');
      // O formulário devolve o projeto normalizado e com o picking já revalidado (revalidatePicking).
      const out = await openProjectForm(p);
      if (!out) return;
      if (!alive) {
        // A página foi desmontada com o formulário aberto: a edição grava-se na mesma (nunca se perde).
        await saving;
        await saveProject(out);
        return;
      }
      const loaded = loadItems(out, catalog);
      if (!loaded) throw new Error('Projeto inválido');
      p = out;
      items = loaded.items;
      tiles = loaded.tiles;
      result = loaded.result;
      persist();
      renderAll();
      toast('Projeto atualizado');
    } catch {
      toast('Não foi possível guardar o projeto');
    } finally {
      busy = false;
    }
  }

  const ready = getProject(id)
    .then((raw) => {
      if (!alive) return;
      if (!raw) {
        renderNotice('Projeto não encontrado', 'Este projeto já não existe neste dispositivo.');
        return;
      }
      const loaded = loadItems(raw, catalog);
      if (!loaded) {
        const name = typeof (raw as { name?: unknown }).name === 'string' ? (raw as { name: string }).name : '';
        renderNotice('Projeto inválido', 'Os dados deste projeto estão danificados e não é possível abri-lo.', name);
        return;
      }
      p = raw;
      items = loaded.items;
      tiles = loaded.tiles;
      result = loaded.result;
      // Projeto do Draw da 2.1.0: se os circuitos mudaram com a escolha de sentido por coluna, o picking é revalidado
      // (qty diferente → por separar + "mudou"; Pronto perde o conferido) e fica marcado para não repetir.
      try {
        const upgraded = upgradeRouting(raw, catalog);
        if (upgraded) {
          p = upgraded;
          persist();
        }
      } catch (err) {
        console.error(err);
      }
      renderAll();
    })
    .catch(() => {
      if (alive) toast('Não foi possível abrir o projeto');
    });

  return {
    ready,
    settled: () => saving,
    destroy() {
      alive = false;
      window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
    },
  };
}
