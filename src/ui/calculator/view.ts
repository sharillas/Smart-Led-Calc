import { computeScreen } from '../../core/compute';
import type { Catalog } from '../../core/types';
import { cls, el, svg } from '../shared/dom';
import { fmt, fmtInt } from '../shared/format';
import { toast } from '../shared/toast';
import { summaryText, shareSummary } from './share';
import { mountStage, tweenNumber } from './stage3d';
import { createCalcStore, type CalcState, type CalcStore } from './store';

const RATIOS = [
  { mode: '169', label: '16:9' },
  { mode: '43', label: '4:3' },
  { mode: 'custom', label: 'Custom' },
] as const;

function icon(d: string, size = 22): SVGElement {
  return svg(
    'svg',
    { 'aria-hidden': 'true', class: 'icon', width: String(size), height: String(size), viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linejoin': 'round' },
    svg('path', { d }),
  );
}

function stepper(label: string, key: 'w' | 'h', store: CalcStore) {
  const k = key === 'w' ? 'wM' : 'hM';
  const value = el('span', { id: `calc-${key}` });
  const noun = key === 'w' ? 'largura' : 'altura';
  const btn = (dir: 1 | -1) =>
    el(
      'button',
      {
        type: 'button',
        class: dir === 1 ? 'stepper__btn stepper__btn--plus' : 'stepper__btn',
        'data-step': `${key}${dir === 1 ? '+' : '-'}`,
        'aria-label': `${dir === 1 ? 'Mais' : 'Menos'} ${noun}`,
        onClick: () => store.step(k, dir),
      },
      dir === 1 ? '+' : '−',
    );
  const node = el(
    'div',
    { class: 'panel stepper' },
    el('div', { class: 'stepper__txt' }, el('div', { class: 'label' }, label), el('div', { class: 'stepper__v' }, value, el('span', { class: 'stepper__u' }, 'm'))),
    el('div', { class: 'stepper__btns' }, btn(-1), btn(1)),
  );
  return { node, value };
}

function stat(k: string) {
  const v = el('div', { class: 'stat__v' });
  const l = el('div', { class: 'stat__l' });
  return { node: el('div', { class: 'stat', 'data-k': k }, v, l), v, l };
}

export function mountCalculator(root: HTMLElement, deps: { catalog: Catalog; store?: CalcStore }): { destroy(): void } {
  const { catalog } = deps;
  const store = deps.store ?? createCalcStore();

  // ---- Palco + números grandes
  const tiles = el('span', { id: 'calc-tiles', class: 'big__n' });
  const grid = el('span', { class: 'big__u' });
  const res = el('div', { id: 'calc-res', class: 'nums__res' });
  const dims = el('div', { id: 'calc-dims', class: 'nums__dims' });
  const stageEl = el('div', { id: 'calc-stage', class: 'stage' });
  const stage = mountStage(stageEl);
  let shownTt: number | undefined;
  const stageCard = el(
    'section',
    { class: 'stagecard', 'aria-label': 'Ecrã' },
    stageEl,
    el('div', { class: 'nums' }, el('div', { class: 'big' }, tiles, grid), el('div', { class: 'nums__right' }, res, dims)),
  );

  // ---- Proporção
  const chips = RATIOS.map((r) => el('span', { class: 'ratio-chip', 'data-mode': r.mode }, r.label));
  const hint = el('div', { id: 'calc-ratio-hint', class: 'ratio__hint', 'aria-live': 'polite' });
  const ratioRow = el('div', { class: 'panel ratio' }, el('div', { class: 'ratio__chips' }, ...chips), hint);

  // ---- Marcas
  const brandInfo = el('span', { id: 'calc-brand-info', class: 'brands__info' });
  const brandBtns = catalog.brands.map((b) => {
    const stock = el('span', { class: 'brand-btn__stock' });
    const btn = el(
      'button',
      { type: 'button', class: 'brand-btn', 'data-brand': b.id, onClick: () => store.set({ brandId: b.id }) },
      el('span', { class: 'brand-btn__name' }, b.name),
      stock,
    );
    return { b, btn, stock };
  });
  const brands = el(
    'div',
    { class: 'panel brands' },
    el('div', { class: 'brands__head' }, el('span', { class: 'label' }, 'Marca de LED'), brandInfo),
    el('div', { class: 'brands__grid' }, ...brandBtns.map((x) => x.btn)),
  );

  // ---- Medidas
  const sw = stepper('Largura', 'w', store);
  const sh = stepper('Altura', 'h', store);

  // ---- Stats
  const sKg = stat('kg');
  const sKw = stat('kw');
  const sA = stat('a');
  const sCtrl = stat('ctrl');
  sKg.l.textContent = 'peso';
  sKw.l.textContent = 'potência';
  sA.l.textContent = 'por fase';

  // ---- Energia + stock
  const plugMain = el('div', { id: 'calc-plug-main', class: 'box__main' });
  const plugSub = el('div', { id: 'calc-plug-sub', class: 'box__sub' });
  const stockTxt = el('span', { id: 'calc-stock', class: 'box__stock' });
  const plugBox = el(
    'div',
    { id: 'calc-plug', class: 'box' },
    el('div', { class: 'box__lead' }, icon('M13 2L4 14h6l-1 8 9-12h-6l1-8z'), el('div', { class: 'box__txt' }, plugMain, plugSub)),
    stockTxt,
  );

  async function onShare(): Promise<void> {
    const s = store.get();
    const res = await shareSummary(summaryText(computeScreen(s.wM, s.hM, s.brandId, catalog)));
    if (res === 'copied') toast('Resumo copiado');
    else if (res === 'failed') toast('Não foi possível partilhar');
  }

  async function onPdf(): Promise<void> {
    const s = store.get();
    try {
      // Import dinâmico: o jsPDF fica num chunk à parte e só é carregado ao carregar no botão.
      const { savePlanPdf } = await import('../../pdf/plan');
      await savePlanPdf(computeScreen(s.wM, s.hM, s.brandId, catalog), '(sem nome)');
      toast('PDF gerado');
    } catch {
      toast('Não foi possível gerar o PDF');
    }
  }

  // Duplo toque: a folha só abre depois dos imports e do IndexedDB; sem isto abriam-se duas.
  let saving = false;
  async function onSave(): Promise<void> {
    if (saving) return;
    saving = true;
    try {
      // Import dinâmico: IndexedDB e a folha só carregam quando são precisos.
      const [{ listProjects, saveProject }, { openSaveFromCalculator }] = await Promise.all([
        import('../../storage/projects'),
        import('../setup/save-sheet'),
      ]);
      const res = await openSaveFromCalculator(store.get(), await listProjects());
      if (!res) return;
      const saved = await saveProject(res.project);
      toast('Projeto guardado');
      window.location.hash = '#setup/' + saved.id;
    } catch {
      toast('Não foi possível guardar o projeto');
    } finally {
      saving = false;
    }
  }

  // ---- Ações
  const actions = el(
    'div',
    { class: 'actions' },
    el('button', { type: 'button', id: 'btn-share', class: 'btn btn-primary', onClick: () => void onShare() }, 'Partilhar resumo'),
    el('button', { type: 'button', id: 'btn-save', class: 'btn', onClick: () => void onSave() }, 'Guardar projeto'),
    el(
      'button',
      { type: 'button', id: 'btn-pdf', class: 'btn btn--pdf', 'aria-label': 'PDF do plano', onClick: () => void onPdf() },
      icon('M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6', 18),
      'PDF',
    ),
  );

  root.replaceChildren(
    el(
      'div',
      { class: 'calc' },
      stageCard,
      ratioRow,
      brands,
      el('div', { class: 'steppers' }, sw.node, sh.node),
      el('div', { class: 'panel stats' }, sKg.node, sKw.node, sA.node, sCtrl.node),
      plugBox,
      actions,
    ),
  );

  function update(s: CalcState): void {
    const r = computeScreen(s.wM, s.hM, s.brandId, catalog);
    const sc = r.screens[0];
    if (!sc) return;
    const brand = r.stock.brand;

    stage.update(sc.tw, sc.th, r.tt - r.stock.missing);
    if (shownTt === undefined) tiles.textContent = String(r.tt);
    else if (shownTt !== r.tt) tweenNumber(tiles, Number(tiles.textContent) || shownTt, r.tt);
    shownTt = r.tt;
    grid.textContent = `tiles · ${sc.tw} × ${sc.th}`;
    res.textContent = `${fmtInt(sc.pxW)} × ${fmtInt(sc.pxH)} px`;
    dims.textContent = `${fmt(s.wM, 1)} × ${fmt(s.hM, 1)} m · ${fmt(sc.areaM2, 1)} m²`;

    chips.forEach((c, i) => {
      const on = RATIOS[i]?.mode === r.ratio.mode;
      cls(c, 'ratio-chip--on', on);
    });
    const near = r.ratio.nearest === '169' ? '16:9' : '4:3';
    hint.textContent =
      r.ratio.mode === 'custom'
        ? `ratio ${fmt(r.ratio.ratio, 3)} · mais perto de ${near} (${fmt(r.ratio.exactWidthM, 1)} × ${fmt(s.hM, 1)} m)`
        : `ratio ${fmt(r.ratio.ratio, 3)} · ${r.ratio.mode === '169' ? '16:9' : '4:3'} exato`;

    brandInfo.textContent = `${brand.powerW} W/tile · ${brand.perBox} por caixa`;
    brandBtns.forEach(({ b, btn, stock }) => {
      const on = b.id === s.brandId;
      const enough = r.tt <= b.stock;
      btn.setAttribute('aria-pressed', String(on));
      cls(btn, 'brand-btn--on', on);
      stock.textContent = `stock ${b.stock} ${enough ? '✓' : '⚠'}`;
      cls(stock, 'brand-btn__stock--warn', !enough);
    });

    sw.value.textContent = fmt(s.wM, 1);
    sh.value.textContent = fmt(s.hM, 1);

    sKg.v.textContent = `${fmtInt(r.weightKg)} kg`;
    sKw.v.textContent = `${fmt(r.electrical.watts / 1000, 1)} kW`;
    sA.v.textContent = `${fmt(r.electrical.maxPhaseA, 1)} A`;
    sCtrl.v.textContent = `${r.controller.unitsNeeded}×`;
    sCtrl.l.textContent = r.controller.ctrl.name.replace(/^NovaStar /, '');

    plugMain.textContent = r.plug.label;
    plugSub.textContent = r.plug.sub;
    cls(plugBox, 'box--ok', r.stock.ok);
    cls(plugBox, 'box--err', !r.stock.ok);
    stockTxt.textContent = r.stock.ok ? `stock ${brand.stock} ✓` : `faltam ${fmtInt(r.stock.missing)} ${r.stock.missing === 1 ? 'tile' : 'tiles'}`;
  }

  update(store.get());
  const unsub = store.subscribe(update);

  return {
    destroy(): void {
      unsub();
      stage.destroy();
      root.replaceChildren();
    },
  };
}
