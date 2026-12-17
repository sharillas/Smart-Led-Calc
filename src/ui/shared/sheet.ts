import { el, svg } from './dom';

export type SheetAction = {
  label: string;
  primary?: boolean;
  /** Ação destrutiva (vermelha), ex.: "Apagar". */
  danger?: boolean;
  id?: string;
  disabled?: boolean;
  onClick: () => void;
};

export type SheetOptions = {
  title: string;
  body: Node;
  actions: SheetAction[];
  /** Chamado quando a folha é dispensada (Esc, fundo, botão fechar). `close()` não o chama. */
  onClose?: () => void;
};

export type Sheet = {
  close(): void;
  /** Botões de ação, pela mesma ordem de `actions`. */
  buttons: HTMLButtonElement[];
};

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
// Um pouco mais do que --m150 (saída): remove o nó depois da transição.
const EXIT_MS = 180;
let seq = 0;
/** Folhas abertas, da mais antiga para a do topo. */
const stack: HTMLElement[] = [];
/** Como dispensar cada folha aberta (para `closeAllSheets`). */
const dismissers = new Map<HTMLElement, () => void>();

/**
 * Com folhas abertas: scroll do body preso e a app por trás `inert` (nem foco nem cliques).
 * Ignora folhas que já saíram do DOM sem `close()` (ex.: testes que limpam o body).
 */
function syncPage(): void {
  for (let i = stack.length - 1; i >= 0; i--) {
    const s = stack[i];
    if (s && !s.isConnected) {
      stack.splice(i, 1);
      dismissers.delete(s);
    }
  }
  const open = stack.length > 0;
  document.body.classList.toggle('sheet-open', open);
  const app = document.getElementById('app');
  if (app) app.toggleAttribute('inert', open);
  if (!open && idle.length) scheduleIdle();
}

/** À espera de "nenhuma folha aberta" (ver `whenSheetsClosed`). */
let idle: (() => void)[] = [];
let idleTimer = 0;

/**
 * Corre depois de a última folha fechar, numa tarefa seguinte: quem abriu a folha (ex.: `await
 * openProjectForm`) termina primeiro o que tem a fazer com o resultado (gravar) antes de `cb` correr.
 */
function scheduleIdle(): void {
  if (idleTimer) return;
  idleTimer = window.setTimeout(() => {
    idleTimer = 0;
    if (hasOpenSheets()) return;
    const run = idle;
    idle = [];
    for (const cb of run) cb();
  }, 0);
}

/** Há alguma folha aberta (ignora folhas que já saíram do DOM). */
export function hasOpenSheets(): boolean {
  for (let i = stack.length - 1; i >= 0; i--) {
    const s = stack[i];
    if (s && !s.isConnected) {
      stack.splice(i, 1);
      dismissers.delete(s);
    }
  }
  return stack.length > 0;
}

/** Chama `cb` uma vez, quando não houver folhas abertas (logo na tarefa seguinte se já não houver). */
export function whenSheetsClosed(cb: () => void): void {
  idle.push(cb);
  if (!hasOpenSheets()) scheduleIdle();
}

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (n) => !(n as HTMLButtonElement).disabled && !n.closest('[hidden]') && n.getAttribute('aria-hidden') !== 'true',
  );
}

function closeIcon(): SVGElement {
  return svg(
    'svg',
    { 'aria-hidden': 'true', class: 'icon', width: '20', height: '20', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' },
    svg('path', { d: 'M6 6l12 12M18 6L6 18' }),
  );
}

/**
 * Folha modal acessível: fundo opaco (sem blur), foco preso, Esc fecha e o foco volta a quem a abriu.
 * Telemóvel: folha de baixo; ≥ 900 px: diálogo centrado (ver sheet.css).
 */
export function openSheet(opts: SheetOptions): Sheet {
  const id = `sheet-${++seq}`;
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let closed = false;

  const title = el('h2', { id: `${id}-title`, class: 'sheet__title' }, opts.title);
  const buttons = opts.actions.map((a) =>
    el(
      'button',
      {
        type: 'button',
        class: a.primary ? 'btn btn-primary sheet__act' : a.danger ? 'btn btn-danger sheet__act' : 'btn sheet__act',
        ...(a.id ? { id: a.id } : {}),
        disabled: Boolean(a.disabled),
        onClick: () => a.onClick(),
      },
      a.label,
    ),
  );
  const dialog = el(
    'div',
    { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': title.id },
    el(
      'div',
      { class: 'sheet__head' },
      title,
      el('button', { type: 'button', class: 'sheet__x', 'aria-label': 'Fechar', onClick: () => dismiss() }, closeIcon()),
    ),
    el('div', { class: 'sheet__body' }, opts.body),
    el('div', { class: 'sheet__actions' }, ...buttons),
  );
  const scrim = el('div', { class: 'sheet-scrim' }, dialog);

  scrim.addEventListener('click', (e) => {
    if (e.target === scrim) dismiss();
  });
  // No `document` (não só na folha): Esc e Tab funcionam mesmo com o foco no <body>.
  // Só a folha do topo responde quando há folhas empilhadas.
  const onKey = (e: KeyboardEvent): void => {
    if (!scrim.isConnected || stack[stack.length - 1] !== scrim) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      dismiss();
      return;
    }
    if (e.key !== 'Tab') return;
    const list = focusables(dialog);
    const first = list[0];
    const last = list[list.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !dialog.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };

  document.body.append(scrim);
  stack.push(scrim);
  document.addEventListener('keydown', onKey);
  syncPage();
  // Frame seguinte: entra com translateY(16px)→0 + opacity (transições em sheet.css).
  requestAnimationFrame(() => scrim.classList.add('sheet-scrim--on'));

  const body = dialog.querySelector<HTMLElement>('.sheet__body');
  // Foco inicial: primeiro controlo do conteúdo; senão a ação principal; senão o X.
  const primary = buttons.find((b, i) => opts.actions[i]?.primary && !b.disabled);
  const firstControl = (body && focusables(body)[0]) ?? primary ?? dialog.querySelector<HTMLElement>('.sheet__x');
  firstControl?.focus();

  function close(): void {
    if (closed) return;
    closed = true;
    scrim.classList.remove('sheet-scrim--on');
    scrim.classList.add('sheet-scrim--out');
    scrim.setAttribute('aria-hidden', 'true');
    document.removeEventListener('keydown', onKey);
    const i = stack.indexOf(scrim);
    if (i >= 0) stack.splice(i, 1);
    dismissers.delete(scrim);
    // Primeiro tira o `inert` à página, depois devolve o foco a quem abriu.
    syncPage();
    if (opener?.isConnected) opener.focus();
    setTimeout(() => scrim.remove(), EXIT_MS);
  }

  function dismiss(): void {
    if (closed) return;
    close();
    opts.onClose?.();
  }

  dismissers.set(scrim, dismiss);
  return { close, buttons };
}

/**
 * Dispensa todas as folhas abertas, do topo para baixo, como Esc (chama o `onClose` de cada uma:
 * promessas pendentes resolvem `null`). Usado quando a página muda (hashchange / Voltar).
 */
export function closeAllSheets(): void {
  syncPage();
  for (const s of [...stack].reverse()) dismissers.get(s)?.();
}
