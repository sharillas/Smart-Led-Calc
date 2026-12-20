import { detectScreens, layoutToScreens } from '../../core/layout';
import { projectItems } from '../../storage/project-input';
import { tilesFor } from '../../core/tiles';
import type { Mount, Redundancy, ScreenInput } from '../../core/types';
import { normalizeProjectInput, roundHalf } from '../../core/validate';
import { getCatalog } from '../../data/catalog';
import { revalidatePicking } from '../../storage/picking-state';
import { newProject, type Project } from '../../storage/projects';
import { cls, el, svg } from '../shared/dom';
import { fmt, fmtInt, plural } from '../shared/format';
import { openSheet } from '../shared/sheet';

const MIN_M = 0.5;
const STEP_M = 0.5;
const NEW_SCREEN: ScreenInput = { wM: 5, hM: 3 };

export const MOUNTS: { id: Mount; label: string }[] = [
  { id: 'chao', label: 'Chão' },
  { id: 'suspenso', label: 'Suspenso' },
];

export const REDUNDANCY: { id: Redundancy; label: string }[] = [
  { id: 'none', label: 'Nenhuma' },
  { id: 'ports', label: 'Por portas' },
  { id: 'unit', label: 'Por unidade' },
];

export function icon(d: string, size = 18): SVGElement {
  return svg(
    'svg',
    { 'aria-hidden': 'true', class: 'icon', width: String(size), height: String(size), viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    svg('path', { d }),
  );
}

/** Campo com rótulo visível e (opcional) mensagem de erro inline. */
export function field(id: string, label: string, control: HTMLElement, err?: HTMLElement): HTMLElement {
  return el('div', { class: 'fld', id: `${id}-fld` }, el('label', { class: 'label', for: id }, label), control, ...(err ? [err] : []));
}

/** Grupo sem `<label for>` (segmentados, botões de marca, lista de ecrãs). */
export function group(id: string, label: string, ...children: HTMLElement[]): HTMLElement {
  return el('div', { class: 'fld', id: `${id}-fld`, role: 'group', 'aria-labelledby': `${id}-lbl` }, el('span', { class: 'label', id: `${id}-lbl` }, label), ...children);
}

export function errorText(id: string, msg: string): HTMLElement {
  const e = el('p', { id, class: 'fld__err', 'aria-live': 'polite' }, msg);
  e.hidden = true;
  return e;
}

export function textInput(id: string, attrs: Record<string, string> = {}): HTMLInputElement {
  return el('input', { id, class: 'inp', type: 'text', autocomplete: 'off', ...attrs });
}

/** Segmentado: botões com `aria-pressed`; `data-<key>` identifica a opção. */
export function segmented<T extends string>(key: string, options: { id: T; label: string }[], value: T, onPick: (v: T) => void) {
  const btns = options.map((o) => el('button', { type: 'button', class: 'seg__btn', [`data-${key}`]: o.id, onClick: () => set(o.id) }, o.label));
  function set(v: T): void {
    options.forEach((o, i) => {
      const b = btns[i];
      if (!b) return;
      b.setAttribute('aria-pressed', String(o.id === v));
      cls(b, 'seg__btn--on', o.id === v);
    });
    onPick(v);
  }
  set(value);
  return { node: el('div', { class: 'seg' }, ...btns), set };
}

/** Lê uma medida em metros ("5,3" ou "5.3"); NaN se vazio ou não numérico. */
export function parseM(s: string): number {
  const t = s.trim().replace(',', '.');
  return t === '' ? NaN : Number(t);
}

/** Arredonda a 0,5 m e prende ao mínimo; `fallback` se não for número. */
function cleanM(v: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.max(MIN_M, roundHalf(v));
}

/** Medida com − / campo / +. Texto com vírgula decimal (PT-PT); arredonda a 0,5 m na perda de foco. */
function measureControl(dim: 'w' | 'h', label: string, idx: number, get: () => number, set: (v: number) => void) {
  const input = el('input', {
    class: 'inp meas__inp',
    type: 'text',
    inputmode: 'decimal',
    autocomplete: 'off',
    'data-dim': dim,
    'aria-label': `${label} do ecrã E${idx + 1}, em metros`,
  });
  const show = (): void => {
    input.value = fmt(get(), 1);
  };
  input.addEventListener('blur', () => {
    set(cleanM(parseM(input.value), get()));
    show();
  });
  const btn = (dir: 1 | -1) =>
    el(
      'button',
      {
        type: 'button',
        class: dir === 1 ? 'meas__btn meas__btn--plus' : 'meas__btn',
        'data-step': `${dim}${dir === 1 ? '+' : '-'}`,
        'aria-label': `${dir === 1 ? 'Mais' : 'Menos'} ${label.toLowerCase()} E${idx + 1}`,
        onClick: () => {
          const cur = cleanM(parseM(input.value), get());
          set(Math.max(MIN_M, cur + dir * STEP_M));
          show();
        },
      },
      dir === 1 ? '+' : '−',
    );
  show();
  return el(
    'div',
    { class: 'meas' },
    el('span', { class: 'meas__lbl', 'aria-hidden': 'true' }, `${label} (m)`),
    el('div', { class: 'meas__ctl' }, btn(-1), input, btn(1)),
  );
}

/**
 * Formulário de projeto (novo / editar) numa folha.
 * Devolve o projeto com as medidas normalizadas a 0,5 m (e o picking revalidado ao editar), ou `null` se for cancelado.
 */
export function openProjectForm(p?: Project): Promise<Project | null> {
  const catalog = getCatalog();
  const base = p ?? newProject({ screens: [{ ...NEW_SCREEN }] });
  // Projeto do Draw: a controladora e a redundância escolhidas na Cablagem (`layout`) mandam (ver `projectInput`).
  const drawCtrl = catalog.controllers.find((k) => k.id === base.layout?.controllerId);
  const draft = {
    mount: base.mount,
    redundancy: base.layout?.redundancy ?? base.redundancy,
    controllerId: drawCtrl?.id ?? base.controllerId,
    brandId: base.brandId,
    screens: base.screens.map((s) => ({ ...s })),
  };
  const startRedundancy = draft.redundancy;

  return new Promise((resolve) => {
    // ---- Nome, cliente, data
    const nameErr = errorText('pf-name-err', 'Indica um nome');
    const name = textInput('pf-name', { required: '', 'aria-required': 'true', 'aria-describedby': nameErr.id, maxlength: '120' });
    name.value = base.name;
    const client = textInput('pf-client', { maxlength: '120' });
    client.value = base.client;
    const date = el('input', { id: 'pf-date', class: 'inp', type: 'date' });
    date.value = base.eventDate;
    const setNameError = (on: boolean): void => {
      nameErr.hidden = !on;
      name.setAttribute('aria-invalid', String(on));
      cls(name, 'inp--err', on);
    };
    name.addEventListener('input', () => {
      if (name.value.trim()) setNameError(false);
    });

    // ---- Montagem, redundância, controladora
    const mount = segmented('mount', MOUNTS, draft.mount, (v) => (draft.mount = v));
    const red = segmented('red', REDUNDANCY, draft.redundancy, (v) => (draft.redundancy = v));
    const ctrl = el('select', { id: 'pf-ctrl', class: 'inp' }, ...catalog.controllers.map((c) => el('option', { value: c.id }, c.name)));
    ctrl.value = draft.controllerId;
    ctrl.addEventListener('change', () => (draft.controllerId = ctrl.value));
    // Projeto do Draw: controladora só de leitura (muda-se na Cablagem do Draw).
    const ctrlField = base.layout
      ? group(
          'pf-ctrl',
          'Controladora',
          el('p', { id: 'pf-ctrl-ro', class: 'scr-note' }, (catalog.controllers.find((k) => k.id === draft.controllerId) ?? catalog.controllers[0])?.short ?? draft.controllerId),
          el('p', { id: 'pf-ctrl-note', class: 'scr-note' }, 'Escolhida no Draw'),
        )
      : field('pf-ctrl', 'Controladora', ctrl);

    // ---- Marca (2×2 como a Calculator)
    const brandBtns = catalog.brands.map((b) =>
      el(
        'button',
        { type: 'button', class: 'brand-btn', 'data-brand': b.id, onClick: () => pickBrand(b.id) },
        el('span', { class: 'brand-btn__name' }, b.name),
        el('span', { class: 'brand-btn__stock brand-btn__stock--plain' }, `stock ${fmtInt(b.stock)}`),
      ),
    );
    function pickBrand(id: string): void {
      draft.brandId = id;
      brandBtns.forEach((btn, i) => {
        const on = catalog.brands[i]?.id === id;
        btn.setAttribute('aria-pressed', String(on));
        cls(btn, 'brand-btn--on', on);
      });
    }
    pickBrand(draft.brandId);

    // ---- Ecrãs
    const list = el('div', { class: 'scr-list' });
    const add = el('button', { type: 'button', id: 'pf-add', class: 'btn scr-add', onClick: () => addScreen() }, icon('M12 5v14M5 12h14'), 'Adicionar ecrã');
    const empty = el('p', { class: 'scr-empty' }, 'Sem ecrãs. Adiciona pelo menos um para guardar.');
    // Projeto feito no Draw: os ecrãs vêm da mesa (forma livre) e aqui só se veem; mudam-se no Draw.
    const layout = base.layout;
    const toDraw = el(
      'button',
      {
        type: 'button',
        id: 'pf-draw',
        class: 'btn scr-add',
        onClick: () => {
          sheet.close();
          resolve(null);
          window.location.hash = '#draw/' + base.id;
        },
      },
      'Abrir no Draw',
    );

    function renderScreens(): void {
      if (layout) {
        const rows = detectScreens(layout).map((s, i) =>
          el(
            'div',
            { class: 'scr-row scr-row--ro' },
            el('div', { class: 'scr-row__head' }, el('span', { class: 'scr-row__id' }, `E${i + 1}`), el('span', { class: 'scr-row__meta' }, `${s.tw} × ${s.th} · ${plural(s.tt, 'tile', 'tiles')}`)),
          ),
        );
        list.replaceChildren(...rows);
        empty.hidden = true;
        return;
      }
      list.replaceChildren(...draft.screens.map((_, i) => screenRow(i)));
      empty.hidden = draft.screens.length > 0;
      const save = sheet.buttons[1];
      if (save) save.disabled = draft.screens.length === 0;
    }

    function move(i: number, d: -1 | 1): void {
      const j = i + d;
      const a = draft.screens[i];
      const b = draft.screens[j];
      if (!a || !b) return;
      draft.screens[i] = b;
      draft.screens[j] = a;
      renderScreens();
      const row = list.querySelectorAll<HTMLElement>('.scr-row')[j];
      const same = row?.querySelector<HTMLButtonElement>(`[data-act="${d === -1 ? 'up' : 'down'}"]`);
      (same && !same.disabled ? same : row?.querySelector<HTMLButtonElement>('[data-act="remove"]'))?.focus();
    }

    function screenRow(i: number): HTMLElement {
      const s = draft.screens[i]!;
      const info = el('span', { class: 'scr-row__meta' });
      const upd = (): void => {
        const t = tilesFor(s.wM, s.hM, catalog.tile);
        info.textContent = `${t.tw} × ${t.th} · ${fmtInt(t.tt)} tiles`;
      };
      const w = measureControl('w', 'Largura', i, () => s.wM, (v) => {
        s.wM = v;
        upd();
      });
      const h = measureControl('h', 'Altura', i, () => s.hM, (v) => {
        s.hM = v;
        upd();
      });
      upd();
      const n = draft.screens.length;
      const act = (a: 'up' | 'down' | 'remove', label: string, d: string, onClick: () => void, disabled = false) =>
        el('button', { type: 'button', class: `scr-row__act scr-row__act--${a}`, 'data-act': a, 'aria-label': `${label} E${i + 1}`, disabled, onClick }, icon(d));
      return el(
        'div',
        { class: 'scr-row' },
        el(
          'div',
          { class: 'scr-row__head' },
          el('span', { class: 'scr-row__id' }, `E${i + 1}`),
          info,
          el(
            'div',
            { class: 'scr-row__acts' },
            act('up', 'Subir', 'M12 19V5M6 11l6-6 6 6', () => move(i, -1), i === 0),
            act('down', 'Descer', 'M12 5v14M6 13l6 6 6-6', () => move(i, 1), i === n - 1),
            act('remove', 'Remover', 'M5 7h14M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3', () => {
              draft.screens.splice(i, 1);
              renderScreens();
              add.focus();
            }),
          ),
        ),
        el('div', { class: 'scr-row__meas' }, w, h),
      );
    }

    function addScreen(): void {
      const last = draft.screens[draft.screens.length - 1];
      draft.screens.push(last ? { wM: last.wM, hM: last.hM } : { ...NEW_SCREEN });
      renderScreens();
      list.querySelector<HTMLElement>('.scr-row:last-child [data-dim="w"]')?.focus();
    }

    // ---- Submeter
    function submit(): void {
      // Arredonda um campo ainda em edição (sem perda de foco).
      list.querySelectorAll<HTMLInputElement>('[data-dim]').forEach((inp) => inp.dispatchEvent(new Event('blur')));
      if (!name.value.trim()) {
        setNameError(true);
        name.focus();
        return;
      }
      if (!layout && draft.screens.length === 0) return;
      const input = normalizeProjectInput({
        brandId: draft.brandId,
        controllerId: draft.controllerId,
        mount: draft.mount,
        redundancy: draft.redundancy,
        gapM: base.gapM,
        // Com layout, `screens` são sempre os derivados da mesa (caixas envolventes).
        screens: layout ? layoutToScreens(layout) : draft.screens,
      });
      let out: Project = {
        ...base,
        ...input,
        name: name.value.trim(),
        client: client.value.trim(),
        eventDate: date.value,
        // Projeto do Draw: a redundância mudada aqui vale também na Cablagem (`layout.redundancy` tem precedência).
        ...(layout && draft.redundancy !== startRedundancy ? { layout: { ...layout, redundancy: draft.redundancy } } : {}),
        // Todo o guardar marca a regra da 2.2 (`routing: 4`): o picking já foi revalidado aqui com a semântica atual.
        routing: 4 as const,
        ...(p ? {} : { source: { kind: 'manual' as const, at: new Date().toISOString() } }),
      };
      if (p && p.screens.length > 0) {
        const prev = projectItems(p, catalog);
        const next = projectItems(out, catalog);
        out = revalidatePicking(out, prev, next);
      }
      sheet.close();
      resolve(out);
    }

    const form = el(
      'form',
      { class: 'form', novalidate: true },
      field('pf-name', 'Nome do projeto', name, nameErr),
      el('div', { class: 'form__row' }, field('pf-client', 'Cliente', client), field('pf-date', 'Data do evento', date)),
      group('pf-mount', 'Montagem', mount.node),
      group('pf-red', 'Redundância', red.node),
      ctrlField,
      group('pf-brand', 'Marca', el('div', { class: 'brands__grid' }, ...brandBtns)),
      layout
        ? group('pf-scr', 'Ecrãs', el('p', { id: 'pf-scr-note', class: 'scr-note' }, 'Ecrãs definidos no Draw — abre no Draw para os alterar'), list, toDraw)
        : group('pf-scr', 'Ecrãs', list, empty, add),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submit();
    });

    const sheet = openSheet({
      title: p ? 'Editar projeto' : 'Novo projeto',
      body: form,
      actions: [
        {
          label: 'Cancelar',
          id: 'pf-cancel',
          onClick: () => {
            sheet.close();
            resolve(null);
          },
        },
        { label: 'Guardar projeto', id: 'pf-save', primary: true, onClick: submit },
      ],
      onClose: () => resolve(null),
    });
    renderScreens();
  });
}
