// @vitest-environment node
import 'fake-indexeddb/auto';
import { writeFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';
import { expect, test } from 'vitest';
import { compute } from '../src/core/compute';
import { pickingItems } from '../src/core/picking';
import { getCatalog } from '../src/data/catalog';
import { drawPickingListPdf } from '../src/pdf/list';
import { drawPlanMultiPdf, PLAN_AREA, planMultiLayout } from '../src/pdf/plan-multi';
import { buildProjectPdf, projectPdfFileName } from '../src/pdf/project';
import { screenTiles } from '../src/core/plan-geometry';
import { projectResult } from '../src/storage/project-input';
import { DIAG_AREA, diagLayout, diagTiles, drawSignalPowerPdf, powerRows, signalRows, TABLE_CONT, TABLE_MAIN, TABLE_TOP, tableLayout } from '../src/pdf/signal-power';
import { newProject, type Project } from '../src/storage/projects';
import { qrDataUrl } from '../src/ui/shared/qr';

const catalog = getCatalog();
const noLogos = { redondo: null, banner: null };

function project(partial: Partial<Project> = {}): Project {
  return newProject({
    name: 'IAPMEI Batalha 2026',
    client: 'IAPMEI',
    eventDate: '2027-01-14',
    screens: [{ wM: 6, hM: 3.5 }, { wM: 3, hM: 2 }, { wM: 3, hM: 2 }],
    ...partial,
  });
}

const resultOf = (p: Project) =>
  compute({ screens: p.screens, brandId: p.brandId, controllerId: p.controllerId, redundancy: p.redundancy, mount: p.mount, gapM: p.gapM }, catalog);

/** Texto do PDF (jsPDF não comprime por omissão: os `Tj` ficam legíveis; tira os escapes `\(` `\)`). */
const text = (pdf: jsPDF): string => new TextDecoder('latin1').decode(pdf.output('arraybuffer')).replace(/\\([()\\])/g, '$1');

test('projeto composto no chão: 4 páginas e > 20 kB', async () => {
  const p = project();
  const qr = await qrDataUrl('https://led.smartvideo.tech/#p=abc', 256);
  const pdf = buildProjectPdf(p, resultOf(p), { logos: noLogos, qr });
  expect(pdf.getNumberOfPages()).toBe(4);
  expect(pdf.output('arraybuffer').byteLength).toBeGreaterThan(20_000);
  const t = text(pdf);
  expect(t).toContain('Stacks (1m)');
  expect(t).not.toContain('Spens de truss 2m');
  expect(t).toContain('Abrir na app');
  expect(t).toContain('Folha 4 / 4');
  expect(t).toContain('Ficha 63 A trifásica · L1');
});

test('suspenso: 4 páginas, Spens em vez de Stacks e tamanho diferente do chão', () => {
  const chao = project();
  const susp = project({ mount: 'suspenso' });
  const a = buildProjectPdf(chao, resultOf(chao), { logos: noLogos, qr: null });
  const b = buildProjectPdf(susp, resultOf(susp), { logos: noLogos, qr: null });
  expect(b.getNumberOfPages()).toBe(4);
  expect(b.output('arraybuffer').byteLength).not.toBe(a.output('arraybuffer').byteLength);
  const t = text(b);
  expect(t).toContain('Spens de truss 2m');
  expect(t).toContain('Manilhas');
  expect(t).not.toContain('Stacks (1m)');
});

test('drawPickingListPdf com qrDataUrl = null não lança e não escreve "Abrir na app"', () => {
  const p = project();
  const r = resultOf(p);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  expect(() => drawPickingListPdf(pdf, r, pickingItems(r, catalog), p, noLogos, null)).not.toThrow();
  expect(text(pdf)).not.toContain('Abrir na app');
});

test('lista: estado do picking impresso (falta N) e Conferido por preenchido', () => {
  const p0 = project();
  const p: Project = { ...p0, picking: { items: { 'scr:tiles': { status: 'done' }, 'scr:caixas': { status: 'falta', missing: 2 } }, checkedBy: 'Rui', checkedAt: null } };
  const r = resultOf(p);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  drawPickingListPdf(pdf, r, pickingItems(r, catalog), p, noLogos, null);
  const t = text(pdf);
  expect(t).toContain('falta 2');
  // Com uma falta o projeto não está Pronto: um `checkedBy` antigo não se imprime.
  expect(t).not.toContain('Rui');

  // Tudo separado e conferido: "Conferido por" preenchido.
  const items = pickingItems(r, catalog);
  const all = Object.fromEntries(items.filter((i) => !i.warn).map((i) => [i.key, { status: 'done' as const }]));
  const ok: Project = { ...p0, picking: { items: all, checkedBy: 'Rui', checkedAt: null } };
  const pdf2 = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  drawPickingListPdf(pdf2, r, items, ok, noLogos, null);
  expect(text(pdf2)).toContain('Rui');
});

test('plano multi-ecrã e sinal/power isolados: escala 1:N e duas páginas novas', () => {
  const p = project({ redundancy: 'unit' });
  const r = resultOf(p);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  expect(drawPlanMultiPdf(pdf, r, p.name, noLogos)).toMatch(/^1:\d+$/);
  const pages = drawSignalPowerPdf(pdf, r);
  expect(pages).toMatchObject({ signalPage: 2, powerPage: 3 });
  expect(pdf.getNumberOfPages()).toBe(3);
  const t = text(pdf);
  expect(t).toContain('ECRAN 3');
  expect(t).toContain('CE1');
  expect(t).toContain('BACKUP');
});

test('um só ecrã pequeno (0,5 × 0,5 m) não lança', () => {
  const p = project({ screens: [{ wM: 0.5, hM: 0.5 }] });
  expect(() => buildProjectPdf(p, resultOf(p), { logos: noLogos, qr: null })).not.toThrow();
});

test('nome do ficheiro: Smart-Led-Calc_Project_<slug>.pdf', () => {
  expect(projectPdfFileName(project({ name: 'Concerto São João 2027' }))).toBe('Smart-Led-Calc_Project_concerto-sao-joao-2027.pdf');
  expect(projectPdfFileName(project({ name: '' }))).toBe('Smart-Led-Calc_Project_projeto.pdf');
});

// ---- Projetos grandes: nada sai da área de desenho nem da página
const twelve = (partial: Partial<Project> = {}) => project({ name: 'Doze ecrãs', screens: Array.from({ length: 12 }, () => ({ wM: 5, hM: 3 })), ...partial });

test('plano com 12 ecrãs: ecrãs e cotas dentro da moldura; o composto mantém o gap de 28 mm', () => {
  const L = planMultiLayout(resultOf(twelve()));
  expect(L.ox).toBeGreaterThanOrEqual(PLAN_AREA.left - 1e-6);
  expect(L.ox + L.totalW).toBeLessThanOrEqual(PLAN_AREA.right + 1e-6);
  for (const s of L.screens) {
    expect(s.x).toBeGreaterThanOrEqual(PLAN_AREA.left - 1e-6);
    expect(s.x + s.w).toBeLessThanOrEqual(PLAN_AREA.right + 1e-6);
    expect(s.y).toBeGreaterThanOrEqual(34 - 1e-6);
  }
  expect(L.gapMM).toBeGreaterThanOrEqual(6);
  // 40 ecrãs: continua dentro da moldura.
  const many = planMultiLayout(resultOf(project({ screens: Array.from({ length: 40 }, () => ({ wM: 1, hM: 1 })) })));
  expect(many.ox).toBeGreaterThanOrEqual(PLAN_AREA.left - 1e-6);
  expect(many.ox + many.totalW).toBeLessThanOrEqual(PLAN_AREA.right + 1e-6);
  expect(planMultiLayout(resultOf(project())).gapMM).toBe(28);
});

test('sinal/power com 12 ecrãs: ecrãs em linhas dentro da área do desenho e tiles maiores do que numa só linha', () => {
  const D = diagLayout(resultOf(twelve()));
  expect(D.scale).toBeGreaterThan(3);
  D.screens.forEach((s, i) => {
    expect(s.x).toBeGreaterThanOrEqual(DIAG_AREA.x - 1e-6);
    expect(s.x + s.w).toBeLessThanOrEqual(DIAG_AREA.x + DIAG_AREA.w + 1e-6);
    expect(s.y - 5).toBeGreaterThanOrEqual(DIAG_AREA.y - 1e-6);
    expect(D.groundY[i]! + 6).toBeLessThanOrEqual(DIAG_AREA.y + DIAG_AREA.h + 1e-6);
  });
});

function assertInside(L: ReturnType<typeof tableLayout>): void {
  for (const col of L.cols) {
    const area = col.page === 0 ? TABLE_MAIN : TABLE_CONT;
    expect(col.x).toBeGreaterThanOrEqual(area.x - 1e-6);
    expect(col.x + col.w).toBeLessThanOrEqual(area.right + 1e-6);
    for (const it of col.items) {
      expect(it.y).toBeGreaterThanOrEqual(col.top - 1e-6);
      expect(it.y + it.h).toBeLessThanOrEqual(area.bottom + 1e-6);
    }
  }
}

test('tabelas com ~60 circuitos: todas as linhas dentro da área (2 colunas e/ou folha de continuação)', () => {
  for (const redundancy of ['none', 'ports', 'unit'] as const) {
    const r = resultOf(twelve({ redundancy }));
    expect(r.circuits.length).toBeGreaterThanOrEqual(46);
    const sig = tableLayout(signalRows(r), TABLE_TOP);
    const pwr = tableLayout(powerRows(r), TABLE_TOP);
    assertInside(sig);
    assertInside(pwr);
    expect(sig.rowH).toBeGreaterThanOrEqual(2.8);
    // Nenhuma linha se perde.
    const rows = (L: typeof sig) => L.cols.flatMap((c) => c.items).filter((i) => i.row.kind === 'row').length;
    expect(rows(pwr)).toBe(r.circuits.length + 3);
    expect(rows(sig)).toBe(signalRows(r).filter((x) => x.kind === 'row').length);
  }
  // ~150 circuitos: a tabela continua noutra folha, dentro da página.
  const big = resultOf(project({ screens: Array.from({ length: 30 }, () => ({ wM: 5, hM: 3 })) }));
  const pwr = tableLayout(powerRows(big), TABLE_TOP);
  expect(pwr.pages).toBeGreaterThanOrEqual(1);
  assertInside(pwr);
});

test('projeto com 12 ecrãs: PDF completo com ≥ 4 folhas e "Folha n / n" certa', () => {
  const p = twelve();
  const pdf = buildProjectPdf(p, resultOf(p), { logos: noLogos, qr: null });
  const n = pdf.getNumberOfPages();
  expect(n).toBeGreaterThanOrEqual(4);
  const t = text(pdf);
  expect(t).toContain(`Folha ${n} / ${n}`);
  expect(t).not.toContain('Ficha: ficha');
  if (process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT, new Uint8Array(pdf.output('arraybuffer')));
});

// ---- Projeto do Draw (forma em L + pilar): o PDF desenha só os tiles reais
const rectCells = (r0: number, r1: number, c0: number, c1: number) => { const out: number[] = []; for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) out.push(r * 24 + c); return out; };
const drawProject = () =>
  project({
    name: 'Palco em L',
    createdBy: 'draw',
    screens: [{ wM: 6, hM: 4.5 }, { wM: 1, hM: 4 }],
    layout: { cols: 24, rows: 12, cells: [...rectCells(2, 5, 2, 14), ...rectCells(5, 11, 2, 6), ...rectCells(3, 11, 18, 20)], maxPort: 16, pack: 'h' },
  });

test('projeto do Draw: 4 páginas, > 20 kB, 76 tiles e a linha "Forma livre (Draw)"', () => {
  const p = drawProject();
  const r = projectResult(p, catalog);
  expect(r.tt).toBe(76);
  const pdf = buildProjectPdf(p, r, { logos: noLogos, qr: null });
  expect(pdf.getNumberOfPages()).toBe(4);
  expect(pdf.output('arraybuffer').byteLength).toBeGreaterThan(20_000);
  const t = text(pdf);
  expect(t).toContain('Forma livre (Draw) · 16 tiles por porta');
  expect(t).toContain('Total: 76 tiles');
  expect(t).toContain('60 tiles (forma livre)');
  expect(t).not.toContain('108 tiles');
  if (process.env.PDF_OUT_DRAW) writeFileSync(process.env.PDF_OUT_DRAW, new Uint8Array(pdf.output('arraybuffer')));
});

test('projeto do Draw: sinal/power desenham 76 tiles (não 108 + 16) e o plano 60 + 16', () => {
  const r = projectResult(drawProject(), catalog);
  const tiles = diagTiles(r, diagLayout(r));
  expect(tiles).toHaveLength(76);
  expect(tiles.filter((t) => t.screen === 0)).toHaveLength(60);
  expect(new Set(tiles.filter((t) => t.screen === 0).map((t) => t.c))).toEqual(new Set([0, 1, 2, 3]));
  // Plano: os tiles reais de cada ecrã.
  expect(r.screens.map((s) => screenTiles(s).length)).toEqual([60, 16]);
  // Espião: as chamadas `rect(..., 'F')` com o tamanho de um tile na página de sinal são 76.
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const D = diagLayout(r);
  const s0 = D.scale;
  const calls: number[][] = [];
  const orig = pdf.rect.bind(pdf);
  pdf.rect = ((x: number, y: number, w: number, h: number, style?: string | null) => {
    // Página 1 vazia do jsPDF; a de sinal é a 2.ª (a de power ainda não existe).
    if (pdf.getNumberOfPages() === 2 && style === 'F' && Math.abs(w - h) < 1e-9 && w > s0 * 0.8 && w <= s0) calls.push([x, y]);
    return orig(x, y, w, h, style);
  }) as typeof pdf.rect;
  drawSignalPowerPdf(pdf, r);
  expect(calls).toHaveLength(76);
});

test('projeto retangular: diagTiles igual à caixa (nada muda)', () => {
  const r = resultOf(project());
  expect(diagTiles(r, diagLayout(r))).toHaveLength(r.tt);
  expect(r.screens.map((s) => screenTiles(s).length)).toEqual(r.screens.map((s) => s.tw * s.th));
});

test('projeto do Draw em L: a lista traz os cabos dos "saltos" e Sinal/Power tracejam o salto', () => {
  const p = drawProject();
  const r = projectResult(p, catalog);
  expect(r.jumps).toBe(1);
  const pdf = buildProjectPdf(p, r, { logos: noLogos, qr: null });
  const t = text(pdf);
  expect(t).toContain('Cabos rede 5m (saltos)');
  expect(t).toContain('Cabos link power 5m (saltos)');
  // Tracejado ligado só nos saltos: 1 em Sinal + 1 em Power (e desligado logo a seguir).
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const dashes: number[][] = [];
  const orig = doc.setLineDashPattern.bind(doc);
  doc.setLineDashPattern = ((a: number[], ph: number) => {
    dashes.push(a);
    return orig(a, ph);
  }) as typeof doc.setLineDashPattern;
  expect(() => drawSignalPowerPdf(doc, r)).not.toThrow();
  const d = Math.max(0.4, diagLayout(r).scale * 0.2);
  expect(dashes.filter((a) => a.length === 2 && a[0] === d && a[1] === d)).toHaveLength(2 * r.jumps!);
});

test('projeto de ecrãs: sem itens de saltos na lista do PDF', () => {
  const p = project();
  const pdf = buildProjectPdf(p, projectResult(p, catalog), { logos: noLogos, qr: null });
  expect(text(pdf)).not.toContain('saltos');
});
