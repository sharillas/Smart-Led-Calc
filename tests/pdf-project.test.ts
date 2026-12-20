// @vitest-environment node
import 'fake-indexeddb/auto';
import { readFileSync, writeFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';
import { expect, test } from 'vitest';
import { compute } from '../src/core/compute';
import { pickingItems } from '../src/core/picking';
import { getCatalog } from '../src/data/catalog';
import { drawPickingListPdf } from '../src/pdf/list';
import { drawPlanMultiPdf, heightDims, heightGroups, PLAN_AREA, planMultiLayout, scaleBarUnit } from '../src/pdf/plan-multi';
import { buildProjectPdf, projectPdfFileName } from '../src/pdf/project';
import { isMasked, labelAnchor, screenTiles } from '../src/core/plan-geometry';
import { projectResult } from '../src/storage/project-input';
import type { ProjectInput } from '../src/core/types';
import { DIAG_AREA, diagLayout, diagTiles, drawSignalPowerPdf, markerSizes, powerRows, type Row, signalRows, TABLE_CONT, TABLE_MAIN, TABLE_TOP, tableLayout } from '../src/pdf/signal-power';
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
  expect(new Set(tiles.filter((t) => t.screen === 0).map((t) => t.c))).toEqual(new Set([0, 1, 2, 3, 4]));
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

test('projeto do Draw em L: o salto da serpentina fecha o circuito (5 circuitos no L), sem cabos de 5 m nem tracejado', () => {
  const p = drawProject();
  const r = projectResult(p, catalog);
  expect(r.screens[0]!.circuitSizes).toEqual([16, 16, 4, 16, 8]);
  // Cada circuito liga só tiles vizinhos (links de 70 cm).
  for (const path of r.screens[0]!.circuitPath!) for (let i = 1; i < path.length; i++) expect(Math.abs(path[i]!.row - path[i - 1]!.row) + Math.abs(path[i]!.col - path[i - 1]!.col)).toBe(1);
  const t = text(buildProjectPdf(p, r, { logos: noLogos, qr: null }));
  expect(t).not.toContain('saltos');
  expect(t).not.toContain('5m');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const dashes: number[][] = [];
  const orig = doc.setLineDashPattern.bind(doc);
  doc.setLineDashPattern = ((a: number[], ph: number) => {
    dashes.push(a);
    return orig(a, ph);
  }) as typeof doc.setLineDashPattern;
  expect(() => drawSignalPowerPdf(doc, r)).not.toThrow();
  // Só a caixa envolvente do L vai a tracejado (1 em Sinal + 1 em Power); nenhum fio.
  expect(dashes.filter((a) => a.length > 0)).toEqual([[1, 0.8], [1, 0.8]]);
});

// ---- Task 3: rótulos sobre tiles reais, backups explícitos, bandas, marcadores, CI
test('labelAnchor: retângulo = centro; L = célula pintada (centróide fora do L cai na célula real mais próxima)', () => {
  expect(labelAnchor({ tw: 6, th: 4, cells: undefined })).toEqual({ x: 3, y: 2 });
  const L = projectResult(drawProject(), catalog).screens[0]!;
  expect(isMasked(L)).toBe(true);
  const a = labelAnchor(L);
  expect(L.cells![Math.floor(a.y) * L.tw + Math.floor(a.x)]).toBe(true);
  // Dentro da caixa envolvente.
  expect(a.x).toBeGreaterThan(0);
  expect(a.x).toBeLessThan(L.tw);
  expect(a.y).toBeGreaterThan(0);
  expect(a.y).toBeLessThan(L.th);
  // O centro da caixa do L fica no vazio: é isso que o âncora corrige.
  expect(L.cells![Math.floor(L.th / 2) * L.tw + Math.floor(L.tw / 2)]).toBe(false);
});

test('plano do Draw em L: o texto "ECRAN 1" é escrito sobre um tile real', () => {
  const r = projectResult(drawProject(), catalog);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const seen: { t: string; x: number; y: number }[] = [];
  const orig = pdf.text.bind(pdf);
  pdf.text = ((t: string | string[], x: number, y: number, o?: unknown) => {
    if (typeof t === 'string') seen.push({ t, x, y });
    return (orig as (...a: unknown[]) => unknown)(t, x, y, o);
  }) as typeof pdf.text;
  drawPlanMultiPdf(pdf, r, 'L', noLogos);
  const lab = seen.find((s) => s.t === 'ECRAN 1');
  expect(lab).toBeDefined();
  const L = planMultiLayout(r);
  const s = L.screens[0]!;
  const sc = r.screens[0]!;
  const col = Math.floor((lab!.x - s.x) / L.tile);
  const row = Math.floor((lab!.y - s.y) / L.tile);
  expect(sc.cells![row * sc.tw + col]).toBe(true);
});

test('tabela de sinal: backups em número diferente dos main listam "BACKUP k → MAIN j"; iguais mantêm o espelho', () => {
  const r = resultOf(twelve({ redundancy: 'ports' }));
  const m = r.controller.unitsMain;
  const bands = (rr: typeof r) => signalRows(rr).filter((x) => x.kind === 'band').map((x) => (x as { text: string }).text);
  const eq = bands(r).filter((t) => t.startsWith('BACKUP'));
  expect(eq).toHaveLength(1);
  expect(eq[0]).toMatch(m === 1 ? /espelho do Main 1/ : new RegExp(`espelho dos Main 1–${m}`));
  const diff = { ...r, controller: { ...r.controller, units: m + m + 1 } };
  const b = bands(diff).filter((t) => t.startsWith('BACKUP'));
  expect(b).toHaveLength(m + 1);
  expect(b[0]).toBe('BACKUP 1 (espelho da MAIN 1)');
  expect(b[m]).toBe(`BACKUP ${m + 1} (espelho da MAIN 1)`);
  expect(b.some((t) => t.includes('fim do circuito') || t.includes('→'))).toBe(false);
});

test('tableLayout: uma banda nunca fica com menos de 2 linhas no fundo de uma coluna', () => {
  let checked = 0;
  for (let blocks = 4; blocks <= 40; blocks += 3) {
    for (let per = 2; per <= 9; per++) {
      const rows: Row[] = [];
      for (let b = 0; b < blocks; b++) {
        rows.push({ kind: 'band', text: `B${b}` });
        for (let i = 0; i < per; i++) rows.push({ kind: 'row', cells: ['a', 'b', 'c', 'd'] });
      }
      const L = tableLayout(rows, TABLE_TOP);
      for (const col of L.cols) {
        col.items.forEach((it, i) => {
          if (it.row.kind !== 'band' || it.row.text.endsWith('(cont.)')) return;
          checked++;
          // Cada banda tem `per` linhas a seguir; se `per` ≥ 2, têm de caber ≥ 2 na mesma coluna.
          const after = col.items.slice(i + 1).filter((x) => x.row.kind === 'row').length;
          expect(after).toBeGreaterThanOrEqual(Math.min(2, per));
        });
      }
    }
  }
  expect(checked).toBeGreaterThan(100);
});

test('markerSizes: marcadores e rótulos nunca passam de 60 % do tile (tile minúsculo e grande)', () => {
  const tiny = markerSizes(2);
  expect(tiny.rad).toBeLessThanOrEqual(2 * 0.6 + 1e-9);
  expect(tiny.labelPt * 0.3528).toBeLessThanOrEqual(2 * 0.6 + 1e-9);
  const big = markerSizes(16);
  expect(big.rad).toBeGreaterThan(tiny.rad);
  expect(big.rad).toBeGreaterThan(4);
  expect(big.labelPt).toBe(8);
  for (const t of [0.5, 1, 2, 3, 3.5, 5, 8, 16]) {
    const m = markerSizes(t);
    // Raio e meia-largura do triângulo ≤ 60 % do tile e o diâmetro nunca passa do tile.
    expect(m.rad).toBeLessThanOrEqual(t * 0.6 + 1e-9);
    expect(m.rad * 2).toBeLessThanOrEqual(t + 1e-9);
    expect(m.tri).toBeLessThanOrEqual(t * 0.6 + 1e-9);
    expect(m.tri * 2).toBeLessThanOrEqual(t + 1e-9);
    expect(m.labelPt * 0.3528).toBeLessThanOrEqual(t * 0.6 + 1e-9);
    expect(m.labelH).toBeLessThanOrEqual(t * 0.6 + 1e-9);
  }
});

test('CI: o job android corre quando não é cancelado e o check passou', () => {
  const yml = readFileSync('.github/workflows/release.yml', 'utf8');
  const start = yml.indexOf('\n  android:');
  expect(start).toBeGreaterThan(-1);
  const rest = yml.slice(start + 1);
  // O bloco do job termina na próxima chave de job (2 espaços de indentação) ou no fim do ficheiro.
  const end = rest.slice(1).search(/\r?\n {2}[a-z][\w-]*:/);
  const android = end < 0 ? rest : rest.slice(0, end + 1);
  expect(android).toContain("if: ${{ !cancelled() && needs.check.result == 'success' }}");
  expect(android).toMatch(/needs: \[check, desktop\]/);
});

test('labelAnchor: U e braço de 1 tile de largura também caem numa célula pintada', () => {
  const mk = (tw: number, th: number, on: (r: number, c: number) => boolean) => ({ tw, th, cells: Array.from({ length: tw * th }, (_, i) => on(Math.floor(i / tw), i % tw)) });
  const u = mk(8, 6, (r, c) => c < 2 || c >= 6 || r >= 4);
  const thin = mk(5, 5, (r, c) => c === 0 || r === 4);
  for (const s of [u, thin]) {
    expect(isMasked(s)).toBe(true);
    const a = labelAnchor(s);
    expect(s.cells[Math.floor(a.y) * s.tw + Math.floor(a.x)]).toBe(true);
  }
  // No U o centróide (4; 3,5) cai no vazio entre os braços.
  expect(u.cells[3 * 8 + 4]).toBe(false);
});

test('heightDims: vão estreito + mesma altura → só o último; alturas diferentes ou poucos ecrãs → todos', () => {
  const gapOf = (screens: { wM: number; hM: number }[]) => planMultiLayout(resultOf(project({ screens }))).gapMM;
  const same = Array.from({ length: 30 }, () => ({ wM: 5, hM: 3 }));
  expect(gapOf(same)).toBeLessThan(10);
  const a = heightDims(resultOf(project({ screens: same })).screens, gapOf(same));
  expect(a.filter(Boolean)).toHaveLength(1);
  expect(a[29]).toBe(true);
  const mixed = Array.from({ length: 30 }, (_, i) => ({ wM: 5, hM: i % 2 ? 3 : 4.5 }));
  expect(gapOf(mixed)).toBeLessThan(10);
  // Vão estreito: só o último, mesmo com alturas diferentes; as alturas vão para a nota "Alturas".
  const m = heightDims(resultOf(project({ screens: mixed })).screens, gapOf(mixed));
  expect(m.filter(Boolean)).toHaveLength(1);
  expect(m[29]).toBe(true);
  expect(heightGroups(resultOf(project({ screens: mixed })).screens)).toContain('E1 4,5 m · E2 3,0 m');
  for (const n of [1, 3]) {
    const sc = Array.from({ length: n }, () => ({ wM: 5, hM: 3 }));
    expect(gapOf(sc)).toBeGreaterThanOrEqual(10);
    expect(heightDims(resultOf(project({ screens: sc })).screens, gapOf(sc))).toEqual(sc.map(() => true));
  }
});

test('heightGroups: agrupa ecrãs consecutivos com a mesma altura; iguais → vazio', () => {
  expect(heightGroups([{ hM: 3 }, { hM: 3 }, { hM: 3 }])).toBe('');
  expect(heightGroups([3, 3, 2.5, 2.5, 2.5, 3].map((hM) => ({ hM })))).toBe('E1–E2 3,0 m · E3–E5 2,5 m · E6 3,0 m');
});

test('plano denso com alturas diferentes: linha "Alturas" nas notas; iguais: sem linha', () => {
  const textOf = (screens: { wM: number; hM: number }[]) => {
    const p = project({ screens });
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    drawPlanMultiPdf(pdf, resultOf(p), p.name, noLogos);
    return text(pdf);
  };
  expect(textOf(Array.from({ length: 30 }, (_, i) => ({ wM: 5, hM: i < 10 ? 3 : 2.5 })))).toContain('Alturas: E1–E10 3,0 m · E11–E30 2,5 m');
  expect(textOf(Array.from({ length: 30 }, () => ({ wM: 5, hM: 3 })))).not.toContain('Alturas:');
  expect(textOf([{ wM: 5, hM: 3 }, { wM: 5, hM: 2 }])).not.toContain('Alturas:');
});

test('barra de escala: plano 1:49 mantém 0/1/2 m; plano ~1:1172 (150 circuitos) passa a 0/20/40 m', () => {
  const small = planMultiLayout(projectResult(drawProject(), catalog));
  expect(small.scaleTxt).toBe('1:49');
  expect(scaleBarUnit(small.tile)).toBe(1);
  // Plano típico de 6×3 m (um só ecrã): a unidade nunca passa de 5 m e a barra cabe em 30 mm (como antes). O plano de Calculator (`plan.ts`) não tem barra de escala.
  const typ = planMultiLayout(resultOf(project({ screens: [{ wM: 6, hM: 3 }] })));
  expect(scaleBarUnit(typ.tile)).toBeLessThanOrEqual(5);
  expect(scaleBarUnit(typ.tile) * ((1000 / 500) * typ.tile)).toBeLessThanOrEqual(30);
  const big = planMultiLayout(resultOf(project({ screens: Array.from({ length: 30 }, () => ({ wM: 5, hM: 3 })) })));
  expect(big.scaleTxt).toBe('1:1172');
  expect(scaleBarUnit(big.tile)).toBe(20);
});

// ---- Ecrãs sem circuitos (ligações manuais incompletas) e aviso de tiles por ligar
import { layoutToScreens } from '../src/core/layout';
import type { Layout } from '../src/core/types';

const TWO_SCREENS = [0, 1, 24, 25, 10, 11, 34, 35];
const partial = (manual: number[][]): Project => {
  const layout: Layout = { cols: 24, rows: 12, cells: [...TWO_SCREENS].sort((a, b) => a - b), maxPort: 16, pack: 'h', manual };
  return newProject({ name: 'Parcial', createdBy: 'draw', layout, screens: layoutToScreens(layout) });
};

test.each([
  ['circuito manual parcial só no 1.º ecrã', [[25, 24]], 0],
  ['circuito manual parcial só no 2.º ecrã', [[10, 11]], 1],
])('tiles por ligar (%s): o outro ecrã fica em serpentina; resultado, picking e PDF avisam', (_n, manual, linkedScreen) => {
  const p = partial(manual);
  const r = projectResult(p, catalog);
  expect(r.tt).toBe(8);
  expect(r.unlinked).toBe(2);
  expect(r.circuits).toEqual(linkedScreen === 0 ? [2, 4] : [4, 2]);
  expect(r.screens[linkedScreen]).toMatchObject({ circuits: 1, unlinked: 2 });
  expect(r.screens[1 - linkedScreen]).toMatchObject({ circuits: 1, circuitSizes: [4], unlinked: 0 });
  const items = pickingItems(r, catalog);
  expect(items.find((i) => i.key === 'layout:porligar')).toMatchObject({
    group: 'ctrl', name: 'Tiles por ligar', rule: 'sem circuito nem porta — liga-os no Draw', qty: 2, unit: 'tiles', warn: true,
  });
  // Cabos link contam todos os tiles; portas só os ligados.
  expect(items.find((i) => i.key === 'cab:link70')!.qty).toBe(8);
  expect(signalRows(r).length).toBeGreaterThan(0);
  expect(powerRows(r).length).toBeGreaterThan(0);
  expect(diagTiles(r, diagLayout(r)).length).toBe(6);
  const pdf = buildProjectPdf(p, r, { logos: noLogos, qr: null });
  expect(pdf.getNumberOfPages()).toBeGreaterThanOrEqual(4);
  // Aviso nas páginas Sinal e Power.
  expect(text(pdf).split('2 tiles por ligar').length - 1).toBe(2);
});

test('sem ligações manuais ou todas ligadas: sem item layout:porligar nem aviso no PDF', () => {
  const layout: Layout = { cols: 24, rows: 12, cells: [0, 1, 24, 25], maxPort: 16, pack: 'h' };
  const auto = newProject({ name: 'Auto', createdBy: 'draw', layout, screens: layoutToScreens(layout) });
  const full = newProject({ name: 'Cheio', createdBy: 'draw', layout: { ...layout, manual: [[24, 25, 1, 0]] }, screens: layoutToScreens(layout) });
  for (const p of [auto, full]) {
    const r = projectResult(p, catalog);
    expect(r.unlinked).toBe(0);
    expect(pickingItems(r, catalog).some((i) => i.key === 'layout:porligar')).toBe(false);
    expect(text(buildProjectPdf(p, r, { logos: noLogos, qr: null }))).not.toContain('por ligar');
  }
});

test('PDF Sinal/Power de um ecrã retangular do Draw desenha pelo circuitPath (manual), não por uma serpentina refeita', () => {
  // Retângulo 2×2 sem células vazias (não mascarado) com circuito manual "ao contrário": o início é o tile 25.
  const p = partial([[25, 24, 0, 1]]);
  const r = projectResult(p, catalog);
  const s = r.screens[0]!;
  expect(isMasked(s)).toBe(false);
  expect(s.circuitPath![0]![0]).toEqual({ row: 1, col: 1 });
  const L = diagLayout(r);
  const first = diagTiles(r, L).filter((t) => t.screen === 0)[0]!;
  // O primeiro tile desenhado do circuito 1 é o do canto inferior direito (o início manual).
  expect(first.y).toBeGreaterThan(L.screens[0]!.y);
  expect(first.x).toBeGreaterThan(L.screens[0]!.x);
});

// ---- 2.2: tabela de sinal por porta (`r.ports`): portas pedidas, backups nas portas livres da mesma unidade
/** `n` circuitos de 16 tiles (uma fila de 16 cada) numa MCTRL 4K; `extra` acrescenta `manual`/`manualPorts`. */
function chainsLayoutResult(n: number, redundancy: ProjectInput['redundancy'], extra: Partial<NonNullable<ProjectInput['layout']>> = {}, controllerId = 'mctrl4k') {
  const cells = Array.from({ length: n * 16 }, (_, i) => Math.floor(i / 16) * 24 + (i % 16));
  return compute({ brandId: 'reto', controllerId, redundancy, mount: 'chao', gapM: 0.5, screens: [], layout: { cols: 24, rows: 12, cells, maxPort: 16, pack: 'h', ...extra } }, catalog);
}
const dataRows = (rows: Row[]): string[][] => rows.filter((x): x is Extract<Row, { kind: 'row' }> => x.kind === 'row').map((x) => x.cells);
const bandsOf = (rows: Row[]): string[] => rows.filter((x): x is Extract<Row, { kind: 'band' }> => x.kind === 'band').map((x) => x.text);

test('tabela de sinal: porta pedida (manualPorts [3]) aparece como P4 na unidade 1', () => {
  const r = chainsLayoutResult(1, 'none', { manual: [Array.from({ length: 16 }, (_, i) => i)], manualPorts: [3] });
  const rows = signalRows(r);
  expect(bandsOf(rows)).toEqual(['MAIN 1 · NovaStar MCTRL 4K']);
  expect(dataRows(rows)).toEqual([['P4', 'E1', 'C1', '16']]);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  drawSignalPowerPdf(pdf, r);
  expect(text(pdf)).toContain('(P4)');
});

test('tabela de sinal: 3 cadeias com Portas → P9 ← P1… na mesma unidade e sem faixa BACKUP', () => {
  const rows = signalRows(chainsLayoutResult(3, 'ports'));
  expect(dataRows(rows)).toEqual([
    ['P1', 'E1', 'C1', '16'], ['P2', 'E1', 'C2', '16'], ['P3', 'E1', 'C3', '16'],
    ['P9 ← P1', 'E1', 'C1', '16'], ['P10 ← P2', 'E1', 'C2', '16'], ['P11 ← P3', 'E1', 'C3', '16'],
  ]);
  expect(bandsOf(rows)).toEqual(['MAIN 1 · NovaStar MCTRL 4K']);
});

test('tabela de sinal: 8 cadeias com Portas → P1–P8 e P9 ← P1 … P16 ← P8 (uma unidade, sem BACKUP)', () => {
  const rows = signalRows(chainsLayoutResult(8, 'ports'));
  const cells = dataRows(rows).map((c) => c[0]);
  expect(cells).toHaveLength(16);
  expect(cells.slice(0, 8)).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8']);
  expect(cells[8]).toBe('P9 ← P1');
  expect(cells[15]).toBe('P16 ← P8');
  expect(bandsOf(rows).some((b) => b.startsWith('BACKUP'))).toBe(false);
  // Para ver a pagina Sinal: PDF_OUT_PORTS=tmp/pdf/ports-212.pdf npx vitest run tests/pdf-project.test.ts
  if (process.env.PDF_OUT_PORTS) {
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    drawSignalPowerPdf(pdf, chainsLayoutResult(8, 'ports'));
    writeFileSync(process.env.PDF_OUT_PORTS, new Uint8Array(pdf.output('arraybuffer')));
  }
});

test('tabela de sinal: 9 cadeias com Portas → 1 main + 1 unidade backup (faixa BACKUP, espelho do Main 1)', () => {
  const r = chainsLayoutResult(9, 'ports');
  expect(r.backupUnits).toBe(1);
  const rows = signalRows(r);
  expect(bandsOf(rows)).toEqual(['MAIN 1 · NovaStar MCTRL 4K', 'BACKUP 1 · espelho do Main 1 (fim do circuito)']);
  const cells = dataRows(rows).map((c) => c[0]);
  expect(cells).toHaveLength(18);
  expect(cells.some((c) => c!.includes('←'))).toBe(false);
});

test('tabela de sinal: com 5 unidades de 8 cadeias as backups resumem-se numa nota por unidade (não cabem em linhas)', () => {
  // 40 circuitos de 1 tile, 8 por unidade (portas pedidas) numa MCTRL 4K: 5 × (faixa + 8 + 8) não cabe nas 2 colunas.
  const cells = Array.from({ length: 40 }, (_, i) => i);
  const r = compute(
    { brandId: 'reto', controllerId: 'mctrl4k', redundancy: 'ports', mount: 'chao', gapM: 0.5, screens: [], layout: { cols: 24, rows: 12, cells, maxPort: 16, pack: 'h', manual: cells.map((c) => [c]), manualPorts: cells.map((_, i) => Math.floor(i / 8) * 16 + (i % 8)) } },
    catalog,
  );
  expect(r.unitLoad).toHaveLength(5);
  expect(r.backupUnits).toBe(0);
  const rows = signalRows(r);
  const notes = rows.filter((x) => x.kind === 'note').map((x) => (x as { text: string }).text);
  expect(notes).toEqual(Array(5).fill('Backups: P9–P16 ligam ao fim de P1–P8'));
  // Sem glifos que a Helvetica não tem: nenhuma seta nas notas.
  expect(notes.some((n) => /[←→]/.test(n))).toBe(false);
  expect(dataRows(rows)).toHaveLength(40);
  // O PDF gera-se (a tabela continua pelas folhas seguintes).
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  expect(() => drawSignalPowerPdf(pdf, r)).not.toThrow();
  const t = text(pdf);
  expect(t).toContain('Backups: P9–P16 ligam ao fim de P1–P8');
  expect(t).not.toContain('←');
  if (process.env.PDF_OUT_NOTES) writeFileSync(process.env.PDF_OUT_NOTES, new Uint8Array(pdf.output('arraybuffer')));
});
