import type { jsPDF } from 'jspdf';
import { fmt, plural } from '../core/format';
import { circuitGlobal, circuitOffsets, circuitPaths, DIAG_PAL, isMasked, PHASE_COLORS, planGeometry } from '../core/plan-geometry';
import type { PortInfo } from '../core/ports';
import type { ProjectResult, ScreenResult } from '../core/types';
import { ALERT, arrowRight, BODY, DIM, FAINT, fitText, hexRgb, INK, markEnd, markStart, MUTED, onPaper, pdfCopyright, pdfFrame, type RGB } from './draw';
import { pdfHeader } from './header';

const W = 297;
const H = 210;
const TILE_MM = 500;
/** Zona do desenho (à esquerda), acima das notas e do carimbo (y 157). */
export const DIAG_AREA = { x: 15, y: 36, w: 178, h: 116 };
/** Tabela na página principal (à direita do desenho) e nas páginas de continuação (página inteira, sem carimbo). */
export const TABLE_MAIN = { x: 199, right: 284, top: 36, bottom: 152 };
export const TABLE_CONT = { x: 15, right: 284, top: 36, bottom: 194 };
const CONT_COLS = 6;
const GUTTER = 3;
/** Cabeçalho de coluna (rótulos + linha). */
const HEAD_H = 3.6;
/** Altura mínima de linha legível (mm); abaixo disto a tabela passa para 2 colunas / página seguinte. */
const MIN_ROW_H = 2.8;
/** Espaço por linha de ecrãs no desenho: nome por cima (5 mm) e medidas por baixo (6 mm). */
const ROW_LABEL = 5;
const ROW_EXTRA = ROW_LABEL + 6;
const DIAG_GAP = 8;

export type Row = { kind: 'band'; text: string } | { kind: 'row'; cells: string[]; color?: RGB } | { kind: 'note'; text: string };
export type TableCol = { page: number; x: number; w: number; top: number; bottom: number; items: { row: Row; y: number; h: number }[] };
export type TableLayout = { rowH: number; size: number; cols: TableCol[]; pages: number };
export type DiagLayout = { scale: number; screens: { x: number; y: number; w: number; h: number }[]; groundY: number[] };

const metres = (m: number): string => (Number.isInteger(m) ? String(m) : fmt(m, 1));
const phaseRgb = (ph: number): RGB => hexRgb(PHASE_COLORS[ph] ?? PHASE_COLORS[0]!);
const unitsOf = (r: Row): number => (r.kind === 'band' ? 1.25 : 1);

/** 1 pt = 0,3528 mm. */
const PT_MM = 0.3528;
/** Marcadores e rótulos nunca passam de 60 % da aresta do tile (e o diâmetro nunca passa do tile). */
const MARK_CAP = 0.6;

/**
 * Tamanhos (mm; `labelPt` em pt) dos marcadores ●/▲ e do rótulo `CEn` para um tile de `tile` mm.
 * `rad` = raio do ●, `tri` = meia-largura do ▲, `labelPt` = corpo do rótulo, `labelH` = altura da pastilha.
 * Os mínimos de legibilidade (1,1 mm, 0,7 mm, 2,5 pt) cedem ao teto de 60 % do tile.
 */
export function markerSizes(tile: number): { rad: number; tri: number; labelPt: number; labelH: number } {
  const cap = tile * MARK_CAP;
  const radRaw = tile >= 3 ? Math.max(1.1, tile * 0.36) : tile * 0.42;
  const triRaw = tile >= 3.5 ? Math.max(0.7, tile * 0.2) : tile * 0.22;
  const rad = Math.min(radRaw, cap, tile / 2);
  const tri = Math.min(triRaw, cap, tile / 2);
  const labelPt = Math.min(Math.max(2.5, Math.min(8, tile * 1.25)), cap / PT_MM);
  const labelH = Math.min(cap, labelPt * PT_MM + 0.9);
  return { rad, tri, labelPt, labelH };
}

/** Parte os ecrãs (pela ordem) em `k` linhas com larguras parecidas. */
function splitRows(tws: number[], k: number): number[][] {
  const total = tws.reduce((a, b) => a + b, 0);
  const rows: number[][] = [[]];
  let acc = 0;
  tws.forEach((tw, i) => {
    const cur = rows[rows.length - 1]!;
    const left = tws.length - i;
    const rowsLeft = k - rows.length;
    if (cur.length && rowsLeft > 0 && (acc + tw / 2 > (total / k) * rows.length || left <= rowsLeft)) rows.push([i]);
    else cur.push(i);
    acc += tw;
  });
  return rows;
}

/**
 * Ecrãs de Sinal/Power: como o plano (lado a lado, alinhados pela base, `planGeometry`), mas partidos em
 * linhas quando isso dá tiles maiores (projetos com muitos ecrãs). Coordenadas absolutas em mm.
 */
export function diagLayout(r: Pick<ProjectResult, 'screens'>): DiagLayout {
  const s = r.screens;
  let best: { scale: number; rows: number[][] } = { scale: 0, rows: [s.map((_, i) => i)] };
  for (let k = 1; k <= s.length; k++) {
    const rows = splitRows(s.map((x) => x.tw), k);
    const scaleW = Math.min(...rows.map((row) => (DIAG_AREA.w - DIAG_GAP * (row.length - 1)) / row.reduce((a, i) => a + s[i]!.tw, 0)));
    const sumTh = rows.reduce((a, row) => a + Math.max(...row.map((i) => s[i]!.th)), 0);
    const scale = Math.min(16, scaleW, (DIAG_AREA.h - rows.length * ROW_EXTRA) / sumTh);
    if (scale > best.scale + 1e-9) best = { scale, rows };
  }
  const { scale, rows } = best;
  const heights = rows.map((row) => Math.max(...row.map((i) => s[i]!.th)) * scale + ROW_EXTRA);
  let y = DIAG_AREA.y + (DIAG_AREA.h - heights.reduce((a, b) => a + b, 0)) / 2;
  const screens: DiagLayout['screens'] = new Array(s.length);
  const groundY: number[] = new Array(s.length);
  rows.forEach((row, ri) => {
    const g = planGeometry({ screens: row.map((i) => s[i]!) }, { w: DIAG_AREA.w, h: 1e6 }, { gapPx: DIAG_GAP, maxScale: scale });
    const ox = DIAG_AREA.x + (DIAG_AREA.w - g.totalW) / 2;
    const oy = y + ROW_LABEL;
    row.forEach((i, j) => {
      const gs = g.screens[j]!;
      screens[i] = { x: ox + gs.x, y: oy + gs.y, w: gs.w, h: gs.h };
      groundY[i] = oy + g.groundY;
    });
    y += heights[ri]!;
  });
  return { scale, screens, groundY };
}

/**
 * Distribui as linhas da tabela: 1 coluna na página principal; se não couber com linhas ≥ 3 mm, 2 colunas
 * (linhas ≥ 2,8 mm); o que sobrar continua em páginas inteiras (6 colunas). Uma faixa nunca fica sozinha no
 * fim de uma coluna e uma coluna que começa a meio de uma unidade repete a faixa com "(cont.)".
 */
export function tableLayout(rows: Row[], top: number): TableLayout {
  const total = rows.reduce((a, r) => a + unitsOf(r), 0);
  const mainH = TABLE_MAIN.bottom - top - HEAD_H;
  let rowH = Math.min(4.2, mainH / Math.max(1, total));
  let mainCols = 1;
  if (rowH < 3) {
    mainCols = 2;
    rowH = Math.max(MIN_ROW_H, Math.min(3.6, (2 * mainH) / (total + 2.5)));
  }
  const colW = (x: number, right: number, n: number) => (right - x - GUTTER * (n - 1)) / n;
  const slot = (idx: number): TableCol => {
    if (idx < mainCols) {
      const w = colW(TABLE_MAIN.x, TABLE_MAIN.right, mainCols);
      return { page: 0, x: TABLE_MAIN.x + idx * (w + GUTTER), w, top: top + HEAD_H, bottom: TABLE_MAIN.bottom, items: [] };
    }
    const k = idx - mainCols;
    const w = colW(TABLE_CONT.x, TABLE_CONT.right, CONT_COLS);
    return { page: 1 + Math.floor(k / CONT_COLS), x: TABLE_CONT.x + (k % CONT_COLS) * (w + GUTTER), w, top: TABLE_CONT.top + HEAD_H, bottom: TABLE_CONT.bottom, items: [] };
  };
  const cols: TableCol[] = [slot(0)];
  let col = cols[0]!;
  let y = col.top;
  let band: string | null = null;
  for (let ri = 0; ri < rows.length; ri++) {
    const row = rows[ri]!;
    const h = unitsOf(row) * rowH;
    // Uma faixa precisa de espaço para ela e para as suas 2 primeiras linhas (ou as que tiver).
    let need = h;
    if (row.kind === 'band') {
      let follow = 0;
      while (follow < 2 && rows[ri + 1 + follow] && rows[ri + 1 + follow]!.kind !== 'band') follow++;
      need += follow * rowH;
    }
    if (y + need > col.bottom + 1e-6 && col.items.length) {
      col = slot(cols.length);
      cols.push(col);
      y = col.top;
      if (row.kind !== 'band' && band) {
        col.items.push({ row: { kind: 'band', text: `${band} (cont.)` }, y, h: 1.25 * rowH });
        y += 1.25 * rowH;
      }
    }
    col.items.push({ row, y, h });
    y += h;
    if (row.kind === 'band') band = row.text;
  }
  return { rowH, size: Math.max(5, Math.min(7.5, rowH * 1.8)), cols, pages: cols[cols.length - 1]!.page };
}

/** Separador das linhas de backup (`P9 ← P1`): a fonte do PDF (Helvetica) não tem "←", por isso a seta desenha-se. */
const BACK_ARROW = ' ← ';

/**
 * Célula `P9 ← P1` com a seta desenhada (a ponta junto à porta backup); o conjunto encolhe (mín. 3,5 pt) para caber
 * em `maxW` sem tocar na coluna seguinte. A cor do texto já está definida por quem chama.
 */
function backupCell(pdf: jsPDF, cell: string, x: number, y: number, maxW: number, size: number): void {
  const [a = '', b = ''] = cell.split(BACK_ARROW);
  let s = size;
  const widths = (): { wa: number; wb: number; gap: number; len: number } => {
    pdf.setFontSize(s);
    const em = s * PT_MM;
    return { wa: pdf.getTextWidth(a), wb: pdf.getTextWidth(b), gap: em * 0.3, len: em * 1.1 };
  };
  let m = widths();
  while (s > 3.5 && m.wa + m.wb + 2 * m.gap + m.len > maxW) {
    s -= 0.25;
    m = widths();
  }
  const yy = y - s * PT_MM * 0.3;
  const x0 = x + m.wa + m.gap;
  pdf.text(a, x, y);
  pdf.setDrawColor(...MUTED);
  pdf.setFillColor(...MUTED);
  pdf.setLineWidth(0.2);
  const head = Math.min(1.2, m.len * 0.55);
  pdf.line(x0 + head - 0.2, yy, x0 + m.len, yy);
  pdf.triangle(x0, yy, x0 + head, yy - head * 0.5, x0 + head, yy + head * 0.5, 'F');
  pdf.text(b, x0 + m.len + m.gap, y);
  pdf.setFontSize(size);
}

/** Desenha as colunas da tabela que pertencem a `page` (0 = página principal). */
function drawTable(pdf: jsPDF, L: TableLayout, page: number, head: string[]): void {
  for (const col of L.cols.filter((c) => c.page === page)) {
    const cx = [col.x + 1.2, col.x + col.w * 0.21, col.x + col.w * 0.4, col.x + col.w - 1.2];
    const right = [false, false, false, true];
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(...FAINT);
    // Coluna estreita: rótulos mais pequenos para não se tocarem.
    pdf.setFontSize(col.w > 60 ? 6 : 4.6);
    head.forEach((h, i) => pdf.text(h, cx[i]!, col.top - 2, right[i] ? { align: 'right' } : undefined));
    pdf.setDrawColor(...FAINT);
    pdf.setLineWidth(0.2);
    pdf.line(col.x, col.top - 1, col.x + col.w, col.top - 1);
    for (const { row, y, h } of col.items) {
      if (row.kind === 'band') {
        pdf.setFillColor(56, 52, 45);
        pdf.rect(col.x, y + 0.3, col.w, h - 0.6, 'F');
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(231, 226, 214);
        fitText(pdf, row.text, col.x + 1.2, y + h * 0.68, col.w - 2.4, L.size, undefined, 4);
        continue;
      }
      if (row.kind === 'note') {
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(...MUTED);
        fitText(pdf, row.text, col.x + 1.2, y + h * 0.72, col.w - 2.4, L.size, undefined, 4);
        continue;
      }
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(L.size);
      row.cells.forEach((c, i) => {
        pdf.setTextColor(...(i === 0 ? INK : BODY));
        if (i === 2 && row.color) {
          pdf.setFillColor(...row.color);
          pdf.rect(cx[i]!, y + h * 0.22, h * 0.56, h * 0.56, 'F');
          pdf.text(c, cx[i]! + h * 0.56 + 1, y + h * 0.72);
          return;
        }
        if (i === 0 && c.includes(BACK_ARROW)) {
          backupCell(pdf, c, cx[0]!, y + h * 0.72, cx[1]! - cx[0]! - 1, L.size);
          return;
        }
        pdf.text(c, cx[i]!, y + h * 0.72, right[i] ? { align: 'right' } : undefined);
      });
      pdf.setDrawColor(222, 218, 208);
      pdf.setLineWidth(0.1);
      pdf.line(col.x, y + h, col.x + col.w, y + h);
    }
  }
}

function tableTitle(pdf: jsPDF, title: string, caption: string[]): number {
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...INK);
  pdf.text(title, TABLE_MAIN.x, TABLE_MAIN.top + 2);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.8);
  pdf.setTextColor(...MUTED);
  let x = TABLE_MAIN.x;
  const y = TABLE_MAIN.top + 6.5;
  caption.forEach((c, i) => {
    pdf.text(c, x, y);
    x += pdf.getTextWidth(c) + 1;
    if (i < caption.length - 1) {
      arrowRight(pdf, x, y - 0.9, 4);
      x += 5;
    }
  });
  return y + 5;
}

/** Topo da tabela na página principal (por baixo do título e da legenda com setas). */
export const TABLE_TOP = TABLE_MAIN.top + 11.5;

function notesBox(pdf: jsPDF, title: string): void {
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.35);
  pdf.rect(11, 157, 160, 42, 'S');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...INK);
  pdf.text(title, 14, 163);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(...MUTED);
}

/** Nota das páginas Sinal/Power quando o desenho manual do Draw deixa tiles sem circuito. */
export function unlinkedNote(r: Pick<ProjectResult, 'unlinked'>): string {
  return `${plural(r.unlinked, 'tile', 'tiles')} por ligar — sem circuito nem porta`;
}

function screenOfCircuits(r: ProjectResult): number[] {
  const out: number[] = [];
  r.screens.forEach((s, i) => s.circuitSizes.forEach(() => out.push(i)));
  return out;
}

/** `P9–P16 ligam ao fim de P1–P8`: junta backups consecutivos (porta backup e porta main a crescer de 1 em 1). Sem setas: a Helvetica do PDF não as tem. */
function backupRanges(pairs: { port: number; of: number }[]): string {
  const out: string[] = [];
  let i = 0;
  while (i < pairs.length) {
    let j = i;
    while (j + 1 < pairs.length && pairs[j + 1]!.port === pairs[j]!.port + 1 && pairs[j + 1]!.of === pairs[j]!.of + 1) j++;
    const a = pairs[i]!;
    const z = pairs[j]!;
    out.push(j > i ? `P${a.port + 1}–P${z.port + 1} ligam ao fim de P${a.of + 1}–P${z.of + 1}` : `P${a.port + 1} liga ao fim de P${a.of + 1}`);
    i = j + 1;
  }
  return out.join(', ');
}

/**
 * Linhas da tabela de sinal, por `r.ports` (as portas escolhidas no Draw): `Pn  E<ecrã> · C<circuito> · <tiles>` por
 * unidade main. Backups da redundância "Portas": na metade superior das portas da mesma unidade, uma linha `Pm  Pn` (sem seta: o glifo falta na fonte do PDF) por backup
 * (ou, se não couber nas 2 colunas da página principal, uma nota por unidade `Backups: P9-P16  P1-P8`); sem portas
 * livres suficientes há unidades backup, em faixas `BACKUP n …` (espelho 1:1, sem cabos próprios).
 */
export function signalRows(r: ProjectResult): Row[] {
  const k = r.controller;
  const mains = r.ports.filter((p) => p.backupOf === undefined);
  const mainRow = (p: PortInfo): Row => ({ kind: 'row', cells: [`P${p.port + 1}`, `E${p.screen + 1}`, `C${p.circuit + 1}`, String(r.circuits[p.circuit] ?? p.tiles)] });
  const main: Row[][] = Array.from({ length: k.unitsMain }, (_, u) => mains.filter((p) => p.unit === u).map(mainRow));
  const inUnit: PortInfo[][] = Array.from({ length: k.unitsMain }, (_, u) => r.ports.filter((p) => p.unit === u && p.backupOf !== undefined));
  const backupRow = (p: PortInfo): Row => {
    const m = r.ports[p.backupOf as number];
    return { kind: 'row', cells: [`P${p.port + 1} ← P${(m?.port ?? 0) + 1}`, `E${p.screen + 1}`, `C${p.circuit + 1}`, String(r.circuits[p.circuit] ?? p.tiles)] };
  };
  const backupNote = (list: PortInfo[]): Row => ({
    kind: 'note',
    text: `Backups: ${backupRanges(list.map((p) => ({ port: p.port, of: r.ports[p.backupOf as number]?.port ?? 0 })))}`,
  });
  const mainFull = (detail: boolean): Row[] => {
    const out: Row[] = [];
    main.forEach((rows, u) => {
      out.push({ kind: 'band', text: `MAIN ${u + 1} · ${k.ctrl.name}` }, ...rows);
      const list = inUnit[u] ?? [];
      if (list.length) out.push(...(detail ? list.map(backupRow) : [backupNote(list)]));
    });
    return out;
  };

  const backups = k.units - k.unitsMain;
  // Unidades main que o backup espelha: em 'ports', as sem portas livres (sem backups na unidade); em 'unit', todas.
  const atEnd = k.portsBackup > 0;
  const needy = main.map((_, u) => u).filter((u) => (inUnit[u] ?? []).length === 0 && (main[u] ?? []).length > 0);
  const target = (b: number): number => (atEnd && needy.length === backups ? needy[b] : undefined) ?? b % Math.max(1, k.unitsMain);
  const size = (rows: Row[]): number => rows.reduce((a, x) => a + unitsOf(x), 0);
  // Se o espelho completo não cabe em 2 colunas da página principal, os backups resumem-se.
  const cap = (2 * (TABLE_MAIN.bottom - TABLE_TOP - HEAD_H)) / MIN_ROW_H;
  const withMirror = (full: Row[]): Row[] => {
    const rows: Row[] = [...full];
    for (let b = 0; b < backups; b++) {
      const u = target(b);
      const text = atEnd ? `BACKUP ${b + 1} · espelho do Main ${u + 1} (fim do circuito)` : `BACKUP ${b + 1} · reserva 1:1 do Main ${u + 1}`;
      rows.push({ kind: 'band', text }, ...(main[u] ?? []));
    }
    return rows;
  };

  // 1.º linhas por backup nas portas livres; 2.º uma nota por unidade; 3.º (só com unidades backup) faixas-resumo.
  for (const detail of [true, false]) {
    const rows = withMirror(mainFull(detail));
    if (size(rows) <= cap) return rows;
  }
  const full = mainFull(false);
  if (backups <= 0) return full;
  const note: Row = { kind: 'note', text: atEnd ? 'Mesmas portas, no fim de cada circuito.' : 'Mesmas portas (reserva 1:1).' };
  // Backups em número diferente dos main: a correspondência lista-se explicitamente (BACKUP k (espelho da MAIN j)).
  if (backups !== k.unitsMain) {
    const explicit: Row[] = [...full];
    for (let b = 0; b < backups; b++) explicit.push({ kind: 'band', text: `BACKUP ${b + 1} (espelho da MAIN ${target(b) + 1})` });
    return [...explicit, note];
  }
  const band = backups === 1 ? 'BACKUP 1 · espelho do Main 1' : `BACKUP 1–${backups} · espelho dos Main 1–${k.unitsMain}`;
  return [...full, { kind: 'band', text: band }, note];
}

/** Linhas da tabela de power: CE → ecrã → fase → A, e o total por fase. */
export function powerRows(r: ProjectResult): Row[] {
  const e = r.electrical;
  const screenOf = screenOfCircuits(r);
  const rows: Row[] = r.circuits.map((_, c) => {
    const ph = e.phases[c] ?? 0;
    return { kind: 'row', cells: [`CE${c + 1}`, `E${(screenOf[c] ?? 0) + 1}`, `L${ph + 1}`, `${fmt(e.amps[c] ?? 0, 1)} A`], color: phaseRgb(ph) };
  });
  rows.push({ kind: 'band', text: 'TOTAL POR FASE' });
  e.loads.forEach((a, p) => rows.push({ kind: 'row', cells: ['', '', `L${p + 1}`, `${fmt(a, 1)} A`], color: phaseRgb(p) }));
  return rows;
}

/** Nome por cima e medidas por baixo de cada ecrã (cabem na largura do ecrã + vão). */
function screenLabels(pdf: jsPDF, r: ProjectResult, L: DiagLayout): void {
  L.screens.forEach((s, i) => {
    const sc = r.screens[i]!;
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(...INK);
    fitText(pdf, `E${i + 1}`, s.x + s.w / 2, s.y - 1.8, s.w + DIAG_GAP - 1, 8, { align: 'center' }, 3.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(...MUTED);
    fitText(pdf, `${metres(sc.wM)} × ${metres(sc.hM)} m`, s.x + s.w / 2, L.groundY[i]! + 4, s.w + DIAG_GAP - 1, 6.5, { align: 'center' }, 3.5);
  });
}

type Box = DiagLayout['screens'][number];
type CircuitFn = (box: Box, c: number, path: { row: number; col: number }[], cx: (col: number) => number, cy: (row: number) => number) => void;

/** Percorre os circuitos de cada ecrã: caixa do ecrã, circuito global, percurso e centros dos tiles. */
function eachCircuit(r: ProjectResult, L: DiagLayout, fn: CircuitFn): void {
  const offsets = circuitOffsets(r.screens);
  const s0 = L.scale;
  r.screens.forEach((sc: ScreenResult, si) => {
    const box = L.screens[si]!;
    const cx = (col: number) => box.x + col * s0 + s0 / 2;
    const cy = (row: number) => box.y + row * s0 + s0 / 2;
    circuitPaths(sc).forEach((path, local) => fn(box, circuitGlobal(r.screens, offsets, si, local), path, cx, cy));
  });
}

export type DiagTile = { screen: number; c: number; x: number; y: number };

/**
 * Tiles desenhados em Sinal/Power (canto superior esquerdo, mm): só os que pertencem a um circuito,
 * logo as células vazias dos ecrãs do Draw nunca aparecem.
 */
export function diagTiles(r: ProjectResult, L: DiagLayout): DiagTile[] {
  const out: DiagTile[] = [];
  const offsets = circuitOffsets(r.screens);
  r.screens.forEach((sc, si) => {
    const box = L.screens[si]!;
    circuitPaths(sc).forEach((path, local) => {
      for (const t of path) out.push({ screen: si, c: circuitGlobal(r.screens, offsets, si, local), x: box.x + t.col * L.scale, y: box.y + t.row * L.scale });
    });
  });
  return out;
}

function continuationPages(pdf: jsPDF, L: TableLayout, head: string[], subtitle: string): void {
  for (let page = 1; page <= L.pages; page++) {
    pdf.addPage('a4', 'landscape');
    pdfFrame(pdf, W, H);
    pdfHeader(pdf, 'Smart Led Calc', subtitle, W);
    drawTable(pdf, L, page, head);
    pdfCopyright(pdf, W, 201);
  }
}

/**
 * Sinal e Power em páginas A4 paisagem, vetoriais, a partir de `planGeometry` (simplificação consciente
 * do diagrama de cabos da v1.6.0). Sinal: tiles por circuito, número no tile de início, início/fim marcados,
 * tabela de portas. Power: tiles por fase, rótulos CEn, tabela CE → fase → A. Tabelas longas continuam em
 * páginas a seguir a cada uma. O carimbo fica para quem junta as páginas.
 */
export function drawSignalPowerPdf(pdf: jsPDF, r: ProjectResult): { signalPage: number; powerPage: number; scale: string } {
  if (!r.screens.length) throw new Error('sem ecrãs');
  const k = r.controller;
  const redundant = k.portsBackup > 0 || k.units > k.unitsMain;
  const e = r.electrical;
  const D = diagLayout(r);
  const s0 = D.scale;
  const scale = '1:' + Math.round(TILE_MM / s0);
  const frameScreens = (): void =>
    D.screens.forEach((b, i) => {
      pdf.setDrawColor(...DIM);
      // Ecrã do Draw com forma livre: a caixa envolvente fica a tracejado fino (as células vazias não se desenham).
      if (isMasked(r.screens[i]!)) {
        pdf.setLineWidth(0.15);
        pdf.setLineDashPattern([1, 0.8], 0);
        pdf.rect(b.x, b.y, b.w, b.h, 'S');
        pdf.setLineDashPattern([], 0);
        return;
      }
      pdf.setLineWidth(0.3);
      pdf.rect(b.x, b.y, b.w, b.h, 'S');
    });

  // ================= Sinal
  pdf.addPage('a4', 'landscape');
  const signalPage = pdf.getNumberOfPages();
  pdfFrame(pdf, W, H);
  pdfHeader(pdf, 'Smart Led Calc', 'Sinal — circuitos de dados por ecrã (vista frontal)', W);
  screenLabels(pdf, r, D);
  const sPad = Math.min(0.12, s0 * 0.05);
  const tiles = diagTiles(r, D);
  let last = -1;
  for (const t of tiles) {
    if (t.c !== last) pdf.setFillColor(...hexRgb(DIAG_PAL[t.c % DIAG_PAL.length]!));
    last = t.c;
    pdf.rect(t.x + sPad, t.y + sPad, s0 - 2 * sPad, s0 - 2 * sPad, 'F');
  }
  frameScreens();
  // Marcadores proporcionais ao tile (nunca maiores do que ele); o número só quando é legível.
  const { rad, tri } = markerSizes(s0);
  eachCircuit(r, D, (_box, c, path, cx, cy) => {
    const first = path[0];
    const last = path[path.length - 1];
    if (!first || !last) return;
    pdf.setDrawColor(...DIM);
    pdf.setLineWidth(Math.min(0.3, s0 * 0.1));
    for (let i = 1; i < path.length; i++) pdf.line(cx(path[i - 1]!.col), cy(path[i - 1]!.row), cx(path[i]!.col), cy(path[i]!.row));
    if (path.length > 1) markEnd(pdf, cx(last.col), cy(last.row), tri);
    markStart(pdf, cx(first.col), cy(first.row), rad);
    if (rad >= 0.9) {
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(255, 255, 255);
      fitText(pdf, String(c + 1), cx(first.col), cy(first.row) + rad * 0.36, rad * 1.8, Math.min(9, rad * 1.35 * 2.835), { align: 'center' }, 2.5);
    }
  });
  const sigHead = ['PORTA', 'ECRÃ', 'CIRCUITO', 'TILES'];
  const sigTable = tableLayout(signalRows(r), tableTitle(pdf, 'PORTAS DE SINAL', ['Porta', 'Ecrã / Circuito / Tiles']));
  drawTable(pdf, sigTable, 0, sigHead);
  notesBox(pdf, 'LEGENDA');
  markStart(pdf, 16, 168.3, 1.4);
  pdf.text(`início do circuito${redundant ? ' — porta main' : ''} (número do circuito)`, 20, 169.5);
  markEnd(pdf, 16, 173.2, 1.2);
  pdf.text(`fim do circuito${k.portsBackup > 0 ? ' — porta backup' : ''}`, 20, 174);
  const backupUnitsN = k.units - k.unitsMain;
  const unitsTxt = backupUnitsN > 0 ? `${k.unitsMain}× ${k.ctrl.name} main + ${backupUnitsN} backup` : `${k.unitsMain}× ${k.ctrl.name}`;
  pdf.text(`${plural(r.circuits.length, 'circuito', 'circuitos')} de sinal · ${k.portsMain} portas main + ${k.portsBackup} backup · ${unitsTxt}`, 14, 179);
  pdf.text(
    r.layout?.manual
      ? 'Cada cor é um circuito. Cablagem desenhada à mão no Draw (o número marca o tile onde entra o cabo da porta).'
      : 'Cada cor é um circuito. Cablagem coluna a coluna, em serpentina (1.ª coluna de baixo para cima).',
    14,
    183.5,
  );
  let ny = 188;
  if (sigTable.pages) {
    pdf.text('A tabela de portas continua na folha seguinte.', 14, ny);
    ny += 4.5;
  }
  if (k.capacityWarn) {
    pdf.setTextColor(...ALERT);
    pdf.text(`Atenção: ${r.tt} tiles excede a capacidade de ${k.unitsMain}× ${k.ctrl.name}. Verificar!`, 14, ny);
    ny += 4.5;
  }
  if (r.unlinked > 0) {
    pdf.setTextColor(...ALERT);
    pdf.text(unlinkedNote(r), 14, ny);
  }
  pdfCopyright(pdf, W, 201);
  continuationPages(pdf, sigTable, sigHead, 'Sinal — portas de sinal (continuação)');

  // ================= Power
  pdf.addPage('a4', 'landscape');
  const powerPage = pdf.getNumberOfPages();
  pdfFrame(pdf, W, H);
  pdfHeader(pdf, 'Smart Led Calc', 'Power — circuitos CE por fase (vista frontal)', W);
  screenLabels(pdf, r, D);
  const pPad = Math.min(0.2, s0 * 0.06);
  last = -1;
  for (const t of tiles) {
    if (t.c !== last) {
      const col = phaseRgb(e.phases[t.c] ?? 0);
      pdf.setFillColor(...onPaper(col, 0.22));
      pdf.setDrawColor(...col);
      pdf.setLineWidth(Math.min(0.2, s0 * 0.06));
    }
    last = t.c;
    pdf.rect(t.x + pPad, t.y + pPad, s0 - 2 * pPad, s0 - 2 * pPad, 'FD');
  }
  frameScreens();
  eachCircuit(r, D, (_box, c, path, cx, cy) => {
    const col = phaseRgb(e.phases[c] ?? 0);
    const first = path[0];
    if (!first) return;
    pdf.setDrawColor(...col);
    pdf.setLineWidth(Math.min(0.35, s0 * 0.1));
    for (let i = 1; i < path.length; i++) pdf.line(cx(path[i - 1]!.col), cy(path[i - 1]!.row), cx(path[i]!.col), cy(path[i]!.row));
    // Rótulo CEn sobre uma pastilha branca no tile de início (do tamanho do tile, no máximo).
    const label = `CE${c + 1}`;
    pdf.setFont('helvetica', 'bold');
    const { labelPt: size, labelH: th } = markerSizes(s0);
    pdf.setFontSize(size);
    const tw = Math.min(s0 * 0.96, pdf.getTextWidth(label) + 1);
    const rr = Math.min(0.6, th / 3);
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(...col);
    pdf.setLineWidth(Math.min(0.25, s0 * 0.06));
    pdf.roundedRect(cx(first.col) - tw / 2, cy(first.row) - th / 2, tw, th, rr, rr, 'FD');
    pdf.setTextColor(...col);
    fitText(pdf, label, cx(first.col), cy(first.row) + th * 0.3, tw - 0.4, size, { align: 'center' }, 1.5);
  });
  const pwrHead = ['CE', 'ECRÃ', 'FASE', 'A'];
  const pwrTable = tableLayout(powerRows(r), tableTitle(pdf, 'CIRCUITOS DE POWER', ['CE', 'Fase', 'A']));
  drawTable(pdf, pwrTable, 0, pwrHead);
  notesBox(pdf, 'LEGENDA');
  e.loads.forEach((a, p) => {
    const x = 14 + p * 40;
    pdf.setFillColor(...onPaper(phaseRgb(p), 0.22));
    pdf.setDrawColor(...phaseRgb(p));
    pdf.setLineWidth(0.3);
    pdf.rect(x, 166.6, 3.4, 3.4, 'FD');
    pdf.setTextColor(...BODY);
    pdf.text(`L${p + 1} · ${fmt(a, 1)} A`, x + 5, 169.5);
  });
  pdf.setTextColor(...MUTED);
  pdf.text(`${r.plug.label} · ${r.plug.sub}`, 14, 175);
  pdf.text(`CE1+2 = L1 · CE3+4 = L2 · CE5+6 = L3 · ${plural(r.socapex, 'socapex', 'socapex')} · ${plural(r.polvos, 'polvo', 'polvos')} 6×CE`, 14, 179.5);
  pdf.text(`1 PowerCon CE por circuito (igual ao sinal) · ${fmt(e.maxCircuitA, 1)} A máx. por circuito · ${fmt(e.totalA, 1)} A total`, 14, 184);
  let py = 188.5;
  if (pwrTable.pages) {
    pdf.text('A tabela de circuitos continua na folha seguinte.', 14, py);
    py += 4.5;
  }
  if (e.over16) {
    pdf.setTextColor(...ALERT);
    pdf.text(`Atenção: circuito de power com ${fmt(e.maxCircuitA, 1)} A — acima de 16 A. Verificar cabos CE.`, 14, py);
    py += 4.5;
  }
  if (r.unlinked > 0) {
    pdf.setTextColor(...ALERT);
    pdf.text(unlinkedNote(r), 14, py);
  }
  pdfCopyright(pdf, W, 201);
  continuationPages(pdf, pwrTable, pwrHead, 'Power — circuitos CE (continuação)');
  return { signalPage, powerPage, scale };
}
