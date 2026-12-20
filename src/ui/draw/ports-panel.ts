import type { Catalog, Redundancy } from '../../core/types';
import { isBackupSlot } from '../../core/ports';
import { controllerById } from '../../data/catalog';
import { cls, el } from '../shared/dom';
import { openSheet } from '../shared/sheet';
import { toast } from '../shared/toast';
import type { DrawState, DrawStore } from './store';

/** Cores de porta (`.c-0…c-7` em draw.css). */
const PAL_N = 8;
const REDS: { id: Redundancy; label: string }[] = [
  { id: 'none', label: 'Sem' },
  { id: 'ports', label: 'Portas' },
  { id: 'unit', label: 'Unidade' },
];
const CHIP_STATES = ['is-free', 'is-auto', 'is-manual', 'is-full', 'is-backup'];

type PortsView = ReturnType<DrawStore['portsView']>;

/** Segmentado com `aria-pressed` (mesmo aspeto da barra). */
function seg<T extends string>(key: string, labelId: string, options: { id: T; label: string }[], onPick: (v: T) => void) {
  const btns = options.map((o) =>
    el('button', { type: 'button', class: 'seg__btn', [`data-${key}`]: o.id, 'aria-pressed': 'false', onClick: () => onPick(o.id) }, o.label),
  );
  const node = el('div', { class: 'seg seg--fit dw-seg', role: 'group', 'aria-labelledby': labelId }, ...btns);
  return {
    node,
    update(v: T): void {
      options.forEach((o, i) => {
        const b = btns[i];
        if (!b) return;
        b.setAttribute('aria-pressed', String(o.id === v));
        cls(b, 'seg__btn--on', o.id === v);
      });
    },
  };
}

/**
 * Painel da Cablagem (sobre a mesa): controladora, redundância, separadores por unidade (`Ctrl n · usadas/total portas`,
 * sem %), uma chip por porta da unidade visível (`P1 · 75 %` = tiles na porta ÷ tiles por porta; `P9 ← P1` nas backups)
 * e `Repor automático` (com confirmação). A porta escolhida é a que o arrasto liga (`store.selectPort`).
 */
export function createPortsPanel(store: DrawStore, catalog: Catalog) {
  const ctrls = seg(
    'ctrl',
    'dw-pp-ctrl-lbl',
    catalog.controllers.map((c) => ({ id: c.id, label: c.short ?? c.name })),
    (id) => store.setController(id),
  );
  const reds = seg('red', 'dw-pp-red-lbl', REDS, (r) => store.setRedundancy(r));
  const reset = el('button', { type: 'button', id: 'dw-link-reset', class: 'btn dw-bar__btn', onClick: () => askReset() }, 'Repor automático');
  const tabs = el('div', { class: 'dw-ports__tabs', role: 'tablist', 'aria-label': 'Controladoras' });
  // As chips são o painel do separador selecionado.
  const chips = el('div', { id: 'dw-ports-chips', class: 'dw-ports__chips', role: 'tabpanel' });
  const ctrlGrp = el('div', { class: 'dw-bar__grp dw-bar__grp--ctrl' }, el('span', { class: 'dw-bar__lbl', id: 'dw-pp-ctrl-lbl' }, 'Controladora'), ctrls.node);
  const redGrp = el('div', { class: 'dw-bar__grp dw-bar__grp--red' }, el('span', { class: 'dw-bar__lbl', id: 'dw-pp-red-lbl' }, 'Redundância'), reds.node);
  // Ecrã largo: controladora e redundância na 1.ª linha do painel; estreito (`setCompact(true)`): vão para o `<details>`
  // da barra (ver `groups`) e por cima da mesa só ficam os separadores, `Repor automático` e a fila das chips.
  const settings = el('div', { class: 'dw-ports__row dw-ports__settings' }, ctrlGrp, redGrp);
  const node = el(
    'section',
    { class: 'dw-ports', 'aria-label': 'Cablagem' },
    settings,
    el('div', { class: 'dw-ports__row' }, tabs, reset),
    chips,
  );

  /** `true`: os segmentados saem do painel (quem os quiser usa `groups`); `false`: voltam para a 1.ª linha. */
  function setCompact(compact: boolean): void {
    if (compact) settings.remove();
    else {
      settings.replaceChildren(ctrlGrp, redGrp);
      if (!settings.parentNode) node.prepend(settings);
    }
  }

  // Separadores com foco itinerante: setas, Home e End movem e ativam.
  tabs.addEventListener('keydown', (e) => {
    const list = [...tabs.children] as HTMLButtonElement[];
    const cur = list.indexOf(e.target as HTMLButtonElement);
    if (cur < 0) return;
    const n = list.length;
    const next =
      e.key === 'ArrowRight' ? (cur + 1) % n : e.key === 'ArrowLeft' ? (cur - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    store.setUnit(next);
    list[next]?.focus();
  });

  /** Botões reaproveitados entre atualizações (o foco do teclado não se perde ao mudar a %). */
  const tabBtns: HTMLButtonElement[] = [];
  const chipBtns: HTMLButtonElement[] = [];

  function askReset(): void {
    if (!store.get().layout.manual) return;
    const sheet = openSheet({
      title: 'Repor as ligações automáticas?',
      body: el('p', { class: 'sheet__text' }, 'O desenho manual dos circuitos perde-se.'),
      actions: [
        { label: 'Cancelar', id: 'dw-reset-cancel', onClick: () => sheet.close() },
        {
          label: 'Repor',
          id: 'dw-reset-go',
          danger: true,
          onClick: () => {
            sheet.close();
            store.resetManual();
            toast('Ligações automáticas repostas');
          },
        },
      ],
    });
  }

  function tabBtn(u: number): HTMLButtonElement {
    let b = tabBtns[u];
    if (!b) {
      b = el('button', {
        type: 'button',
        role: 'tab',
        id: `dw-ports-tab-${u}`,
        class: 'dw-ports__tab',
        'data-unit': String(u),
        'aria-controls': 'dw-ports-chips',
        onClick: () => store.setUnit(u),
      });
      tabBtns[u] = b;
    }
    return b;
  }

  /**
   * Redundância "Portas" com a metade inferior da unidade cheia: escolher uma porta da superior (agora para main) avisa
   * que a cadeia seguinte obriga a controladora backup + splitter. Só avisa ao selecionar (não ao desselecionar).
   */
  function warnUpper(g: number): void {
    if (store.get().port !== g || store.get().layout.redundancy !== 'ports') return;
    const r = store.result();
    const P = Math.max(1, controllerById(catalog, r.controllerId).ports);
    const half = Math.floor(P / 2);
    if (g % P < half) return;
    const m = r.ports.filter((p) => p.backupOf === undefined && p.unit === Math.floor(g / P)).length;
    if (m === half) toast(`A partir da ${half + 1}.ª cadeia a controladora passa a precisar de uma unidade backup + splitter`);
  }

  function chipBtn(q: number): HTMLButtonElement {
    let b = chipBtns[q];
    if (!b) {
      const bar = el('span', { class: 'dw-chip__bar', 'aria-hidden': 'true' });
      b = el('button', { type: 'button', class: 'dw-chip', 'data-q': String(q) }, el('span', { class: 'dw-chip__t' }), bar);
      b.addEventListener('click', () => {
        const g = Number(b?.dataset.port);
        if (!Number.isInteger(g)) return;
        store.selectPort(store.get().port === g ? null : g);
        warnUpper(g);
      });
      chipBtns[q] = b;
    }
    return b;
  }

  function update(s: DrawState, pv: PortsView): void {
    const r = store.result();
    const ctrl = controllerById(catalog, r.controllerId);
    const P = Math.max(1, ctrl.ports);
    ctrls.update(r.controllerId);
    reds.update(s.layout.redundancy ?? 'none');
    reset.disabled = !s.layout.manual;

    // Separadores: as unidades com portas, a visível e, com a última cheia, a seguinte (para continuar a cablar).
    const used = (u: number): number => pv.ports.filter((p) => p.unit === u).length;
    let n = Math.max(1, pv.units.length, s.unit + 1);
    if (pv.units.length > 0 && used(pv.units.length - 1) >= P) n = Math.max(n, pv.units.length + 1);
    const unit = Math.min(s.unit, n - 1);
    const tbs: HTMLButtonElement[] = [];
    for (let u = 0; u < n; u++) {
      const b = tabBtn(u);
      b.textContent = `Ctrl ${u + 1} · ${used(u)}/${P} portas`;
      b.setAttribute('aria-selected', String(u === unit));
      b.tabIndex = u === unit ? 0 : -1;
      cls(b, 'is-on', u === unit);
      tbs.push(b);
    }
    if (tabs.children.length !== tbs.length || tbs.some((b, k) => tabs.children[k] !== b)) tabs.replaceChildren(...tbs);
    chips.setAttribute('aria-labelledby', `dw-ports-tab-${unit}`);

    // Chips da unidade visível, por ordem de porta (as backups ficam no seu lugar: a seguir às main).
    const byPort = new Map(pv.ports.filter((p) => p.unit === unit).map((p) => [p.port, p]));
    for (let q = 0; q < P; q++) {
      const b = chipBtn(q);
      const g = unit * P + q;
      const p = byPort.get(q);
      const t = b.firstElementChild as HTMLElement;
      for (const c of CHIP_STATES) b.classList.remove(c);
      for (let k = 0; k < PAL_N; k++) b.classList.remove(`c-${k}`);
      b.classList.add(`c-${g % PAL_N}`);
      b.dataset.port = String(g);
      // Redundância "Portas": com menos de metade das portas em main, a metade superior da unidade é das backups
      // (`P9 ← P1`; ainda sem main: `P9 · backup`, desativadas). Com a inferior cheia as backups mostram-se igual mas
      // as chips ficam escolhíveis para main (a cadeia seguinte passa a pedir unidade backup + splitter).
      const slot = isBackupSlot(pv.ports, g, P, s.layout.redundancy);
      if (slot || (p && p.backupOf !== undefined)) {
        const main = p && p.backupOf !== undefined ? pv.ports[p.backupOf] : undefined;
        t.textContent = main ? `P${q + 1} ← P${main.port + 1}` : `P${q + 1} · backup`;
        b.classList.add('is-backup');
        b.disabled = slot;
        b.setAttribute('aria-pressed', String(!slot && s.port === g));
        b.style.setProperty('--pct', String(main && p ? p.pct / 100 : 0));
        continue;
      }
      const pct = p ? p.pct : 0;
      t.textContent = `P${q + 1} · ${Math.round(pct)} %`;
      b.classList.add(!p ? 'is-free' : p.manual ? 'is-manual' : 'is-auto');
      if (pct >= 100) b.classList.add('is-full');
      b.disabled = false;
      b.setAttribute('aria-pressed', String(s.port === g));
      b.style.setProperty('--pct', String(pct / 100));
    }
    const all = Array.from({ length: P }, (_, q) => chipBtn(q));
    if (chips.children.length !== all.length || all.some((b, k) => chips.children[k] !== b)) chips.replaceChildren(...all);
  }

  return { node, update, setCompact, groups: [ctrlGrp, redGrp] as HTMLElement[] };
}
