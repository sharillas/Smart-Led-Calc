import type { jsPDF } from 'jspdf';
import { fmt, plural } from '../core/format';
import { circuitOffsets, circuitPaths, DIAG_PAL, PHASE_COLORS, planGeometry, type PlanGeometry } from '../core/plan-geometry';
import type { ProjectResult } from '../core/types';
import { ALERT, arrowRight, BODY, DIM, FAINT, fitText, hexRgb, INK, markEnd, markStart, MUTED, onPaper, pdfCopyright, pdfFrame, type RGB } from './draw';
import { pdfHeader } from './header';

const W = 297;
const H = 210;
const TILE_MM = 500;
/** Zona do desenho (à esquerda) e da tabela (à direita), acima das notas e do carimbo (y 157). */
const AREA = { x: 15, y: 36, w: 178, h: 114 };
const TABLE = { x: 199, right: 284, top: 36, bottom: 152 };

type Row = { kind: 'band'; text: string } | { kind: 'row'; cells: string[]; color?: RGB } | { kind: 'note'; text: string };

const metres = (m: number): string => (Number.isInteger(m) ? String(m) : fmt(m, 1));
const phaseRgb = (ph: number): RGB => hexRgb(PHASE_COLORS[ph] ?? PHASE_COLORS[0]!);

/** Ecrãs lado a lado (geometria do plano) centrados na zona do desenho; nome por cima e medidas por baixo. */
function layout(pdf: jsPDF, r: ProjectResult): { g: PlanGeometry; ox: number; oy: number } {
  const g = planGeometry(r, { w: AREA.w, h: AREA.h - 14 }, { gapPx: 8, maxScale: 16 });
  const ox = AREA.x + (AREA.w - g.totalW) / 2;
  const oy = AREA.y + 6 + (AREA.h - 14 - g.groundY) / 2;
  g.screens.forEach((s, i) => {
    const sc = r.screens[i]!;
    const x = ox + s.x;
    const y = oy + s.y;
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(...INK);
    fitText(pdf, `E${i + 1}`, x + s.w / 2, y - 1.8, s.w + 6, 8, { align: 'center' });
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(...MUTED);
    fitText(pdf, `${metres(sc.wM)} × ${metres(sc.hM)} m`, x + s.w / 2, oy + g.groundY + 4, s.w + 6, 6.5, { align: 'center' });
  });
  return { g, ox, oy };
}

/** Desenha as linhas da tabela, encolhendo a altura das linhas para caber entre `y` e `TABLE.bottom`. */
function table(pdf: jsPDF, y: number, cols: { x: number; right?: boolean }[], head: string[], rows: Row[]): void {
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6);
  pdf.setTextColor(...FAINT);
  head.forEach((h, i) => pdf.text(h, cols[i]!.x, y, cols[i]!.right ? { align: 'right' } : undefined));
  y += 1.6;
  pdf.setDrawColor(...FAINT);
  pdf.setLineWidth(0.2);
  pdf.line(TABLE.x, y, TABLE.right, y);
  y += 1;
  const units = rows.reduce((a, rr) => a + (rr.kind === 'band' ? 1.25 : 1), 0);
  const rowH = Math.max(2.2, Math.min(4.2, (TABLE.bottom - y) / Math.max(1, units)));
  const size = Math.max(5, Math.min(7.5, rowH * 1.8));
  for (const rr of rows) {
    if (rr.kind === 'band') {
      const h = rowH * 1.25;
      pdf.setFillColor(56, 52, 45);
      pdf.rect(TABLE.x, y + 0.3, TABLE.right - TABLE.x, h - 0.6, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(231, 226, 214);
      fitText(pdf, rr.text, TABLE.x + 1.5, y + h * 0.68, TABLE.right - TABLE.x - 3, size);
      y += h;
      continue;
    }
    if (rr.kind === 'note') {
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(...MUTED);
      fitText(pdf, rr.text, TABLE.x + 1.5, y + rowH * 0.72, TABLE.right - TABLE.x - 3, size);
      y += rowH;
      continue;
    }
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(size);
    rr.cells.forEach((c, i) => {
      const col = cols[i]!;
      pdf.setTextColor(...(i === 0 ? INK : BODY));
      if (i === 2 && rr.color) {
        pdf.setFillColor(...rr.color);
        pdf.rect(col.x, y + rowH * 0.22, rowH * 0.56, rowH * 0.56, 'F');
        pdf.text(c, col.x + rowH * 0.56 + 1, y + rowH * 0.72);
        return;
      }
      pdf.text(c, col.x, y + rowH * 0.72, col.right ? { align: 'right' } : undefined);
    });
    pdf.setDrawColor(222, 218, 208);
    pdf.setLineWidth(0.1);
    pdf.line(TABLE.x, y + rowH, TABLE.right, y + rowH);
    y += rowH;
  }
}

function tableTitle(pdf: jsPDF, title: string, caption: string[]): number {
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...INK);
  pdf.text(title, TABLE.x, TABLE.top + 2);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.8);
  pdf.setTextColor(...MUTED);
  let x = TABLE.x;
  const y = TABLE.top + 6.5;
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

/** Linhas da tabela de sinal: porta → ecrã / circuito / tiles por unidade main; backups espelham o main. */
function signalRows(r: ProjectResult, screenOf: number[]): Row[] {
  const k = r.controller;
  const main: Row[][] = [];
  let c = 0;
  for (let u = 0; u < k.unitsMain; u++) {
    const rows: Row[] = [];
    const n = k.chainsPerUnit[u] ?? 0;
    for (let j = 0; j < n; j++, c++) {
      rows.push({ kind: 'row', cells: [`P${j + 1}`, `E${(screenOf[c] ?? 0) + 1}`, `C${c + 1}`, String(r.circuits[c] ?? 0)] });
    }
    main.push(rows);
  }
  const backups = k.units - k.unitsMain;
  const full: Row[] = [];
  main.forEach((rows, u) => full.push({ kind: 'band', text: `MAIN ${u + 1} · ${k.ctrl.name}` }, ...rows));
  const total = (rr: Row[]) => rr.reduce((a, x) => a + (x.kind === 'band' ? 1.25 : 1), 0);
  if (backups <= 0) return full;
  // 'ports': o backup liga ao fim de cada circuito; 'unit': unidade de reserva 1:1, sem cabos próprios.
  const atEnd = k.portsBackup > 0;
  const mirrored: Row[] = [...full];
  for (let b = 0; b < backups; b++) {
    const u = b % Math.max(1, k.unitsMain);
    const text = atEnd ? `BACKUP ${b + 1} · espelho do Main ${u + 1} (fim do circuito)` : `BACKUP ${b + 1} · reserva 1:1 do Main ${u + 1}`;
    mirrored.push({ kind: 'band', text }, ...(main[u] ?? []));
  }
  // Muitas portas: as unidades backup ficam numa linha cada (mesmas portas do main).
  if (total(mirrored) * 2.6 <= TABLE.bottom - TABLE.top - 14) return mirrored;
  const short: Row[] = [...full];
  for (let b = 0; b < backups; b++) {
    const u = b % Math.max(1, k.unitsMain);
    short.push(
      { kind: 'band', text: `BACKUP ${b + 1} · espelho do Main ${u + 1}` },
      { kind: 'note', text: atEnd ? 'Mesmas portas do main, ligadas ao fim de cada circuito.' : 'Mesmas portas do main (unidade de reserva 1:1).' },
    );
  }
  return short;
}

/**
 * Sinal e Power em duas páginas A4 paisagem, vetoriais, a partir de `planGeometry` (simplificação consciente
 * do diagrama de cabos da v1.6.0). Sinal: tiles por circuito, número no tile de início, início/fim marcados,
 * tabela de portas. Power: tiles por fase, rótulos CEn, tabela CE → fase → A. O carimbo fica para quem junta as páginas.
 */
export function drawSignalPowerPdf(pdf: jsPDF, r: ProjectResult): { signalPage: number; powerPage: number; scale: string } {
  if (!r.screens.length) throw new Error('sem ecrãs');
  const offsets = circuitOffsets(r.screens);
  const screenOf: number[] = [];
  r.screens.forEach((s, i) => s.circuitSizes.forEach(() => screenOf.push(i)));
  const k = r.controller;
  const redundant = k.units > k.unitsMain;
  const e = r.electrical;
  let scale = '';

  // ================= Sinal
  pdf.addPage('a4', 'landscape');
  const signalPage = pdf.getNumberOfPages();
  pdfFrame(pdf, W, H);
  pdfHeader(pdf, 'Smart Led Calc', 'Sinal — circuitos de dados por ecrã (vista frontal)', W);
  {
    const { g, ox, oy } = layout(pdf, r);
    scale = '1:' + Math.round(TILE_MM / g.scale);
    const s0 = g.scale;
    g.screens.forEach((gs, si) => {
      const sc = r.screens[si]!;
      const gx = ox + gs.x;
      const gy = oy + gs.y;
      const cx = (col: number) => gx + col * s0 + s0 / 2;
      const cy = (row: number) => gy + row * s0 + s0 / 2;
      const paths = circuitPaths(sc);
      paths.forEach((path, local) => {
        const fill = hexRgb(DIAG_PAL[(offsets[si]! + local) % DIAG_PAL.length]!);
        pdf.setFillColor(...fill);
        for (const t of path) pdf.rect(gx + t.col * s0 + 0.12, gy + t.row * s0 + 0.12, s0 - 0.24, s0 - 0.24, 'F');
      });
      pdf.setDrawColor(...DIM);
      pdf.setLineWidth(0.3);
      pdf.rect(gx, gy, gs.w, gs.h, 'S');
      paths.forEach((path, local) => {
        const c = offsets[si]! + local;
        const first = path[0];
        const last = path[path.length - 1];
        if (!first || !last) return;
        pdf.setDrawColor(...DIM);
        pdf.setLineWidth(0.3);
        for (let i = 1; i < path.length; i++) pdf.line(cx(path[i - 1]!.col), cy(path[i - 1]!.row), cx(path[i]!.col), cy(path[i]!.row));
        if (path.length > 1) markEnd(pdf, cx(last.col), cy(last.row), Math.max(0.7, s0 * 0.2));
        const rad = Math.max(1.1, s0 * 0.36);
        markStart(pdf, cx(first.col), cy(first.row), rad);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(255, 255, 255);
        fitText(pdf, String(c + 1), cx(first.col), cy(first.row) + rad * 0.36, rad * 1.8, Math.min(9, rad * 1.35 * 2.835), { align: 'center' });
      });
    });
    const y = tableTitle(pdf, 'PORTAS DE SINAL', ['Porta', 'Ecrã / Circuito / Tiles']);
    table(pdf, y, [{ x: TABLE.x + 1.5 }, { x: TABLE.x + 18 }, { x: TABLE.x + 34 }, { x: TABLE.right - 1.5, right: true }], ['PORTA', 'ECRÃ', 'CIRCUITO', 'TILES'], signalRows(r, screenOf));

    notesBox(pdf, 'LEGENDA');
    markStart(pdf, 16, 168.3, 1.4);
    pdf.text(`início do circuito${redundant ? ' — porta main' : ''} (número do circuito)`, 20, 169.5);
    markEnd(pdf, 16, 173.2, 1.2);
    pdf.text(`fim do circuito${k.portsBackup > 0 ? ' — porta backup' : ''}`, 20, 174);
    const unitsTxt = redundant ? `${k.unitsMain}× ${k.ctrl.name} main + ${k.units - k.unitsMain} backup` : `${k.unitsMain}× ${k.ctrl.name}`;
    pdf.text(`${plural(r.circuits.length, 'circuito', 'circuitos')} de sinal · ${k.portsMain} portas main + ${k.portsBackup} backup · ${unitsTxt}`, 14, 179);
    pdf.text('Cada cor é um circuito. Cablagem coluna a coluna, em serpentina (1.ª coluna de baixo para cima).', 14, 183.5);
    if (k.capacityWarn) {
      pdf.setTextColor(...ALERT);
      pdf.text(`Atenção: ${r.tt} tiles excede a capacidade de ${k.unitsMain}× ${k.ctrl.name}. Verificar!`, 14, 188);
    }
    pdfCopyright(pdf, W, 201);
  }

  // ================= Power
  pdf.addPage('a4', 'landscape');
  const powerPage = pdf.getNumberOfPages();
  pdfFrame(pdf, W, H);
  pdfHeader(pdf, 'Smart Led Calc', 'Power — circuitos CE por fase (vista frontal)', W);
  {
    const { g, ox, oy } = layout(pdf, r);
    const s0 = g.scale;
    g.screens.forEach((gs, si) => {
      const sc = r.screens[si]!;
      const gx = ox + gs.x;
      const gy = oy + gs.y;
      const cx = (col: number) => gx + col * s0 + s0 / 2;
      const cy = (row: number) => gy + row * s0 + s0 / 2;
      const paths = circuitPaths(sc);
      paths.forEach((path, local) => {
        const c = offsets[si]! + local;
        const col = phaseRgb(e.phases[c] ?? 0);
        pdf.setFillColor(...onPaper(col, 0.22));
        pdf.setDrawColor(...col);
        pdf.setLineWidth(0.2);
        for (const t of path) pdf.rect(gx + t.col * s0 + 0.2, gy + t.row * s0 + 0.2, s0 - 0.4, s0 - 0.4, 'FD');
      });
      pdf.setDrawColor(...DIM);
      pdf.setLineWidth(0.3);
      pdf.rect(gx, gy, gs.w, gs.h, 'S');
      paths.forEach((path, local) => {
        const c = offsets[si]! + local;
        const col = phaseRgb(e.phases[c] ?? 0);
        const first = path[0];
        if (!first) return;
        pdf.setDrawColor(...col);
        pdf.setLineWidth(0.35);
        for (let i = 1; i < path.length; i++) pdf.line(cx(path[i - 1]!.col), cy(path[i - 1]!.row), cx(path[i]!.col), cy(path[i]!.row));
        // Rótulo CEn sobre uma pastilha branca no tile de início.
        const label = `CE${c + 1}`;
        pdf.setFont('helvetica', 'bold');
        const size = Math.max(4, Math.min(8, s0 * 1.25));
        pdf.setFontSize(size);
        const tw = Math.min(s0 * 0.96, pdf.getTextWidth(label) + 1);
        const th = Math.min(s0 * 0.7, size * 0.3528 + 0.9);
        pdf.setFillColor(255, 255, 255);
        pdf.setDrawColor(...col);
        pdf.setLineWidth(0.25);
        pdf.roundedRect(cx(first.col) - tw / 2, cy(first.row) - th / 2, tw, th, 0.6, 0.6, 'FD');
        pdf.setTextColor(...col);
        fitText(pdf, label, cx(first.col), cy(first.row) + th * 0.3, tw - 0.6, size, { align: 'center' });
      });
    });

    const y = tableTitle(pdf, 'CIRCUITOS DE POWER', ['CE', 'Fase', 'A']);
    const rows: Row[] = r.circuits.map((_, c) => {
      const ph = e.phases[c] ?? 0;
      return { kind: 'row', cells: [`CE${c + 1}`, `E${(screenOf[c] ?? 0) + 1}`, `L${ph + 1}`, `${fmt(e.amps[c] ?? 0, 1)} A`], color: phaseRgb(ph) };
    });
    rows.push({ kind: 'band', text: 'TOTAL POR FASE' });
    e.loads.forEach((a, p) => rows.push({ kind: 'row', cells: ['', '', `L${p + 1}`, `${fmt(a, 1)} A`], color: phaseRgb(p) }));
    table(pdf, y, [{ x: TABLE.x + 1.5 }, { x: TABLE.x + 18 }, { x: TABLE.x + 34 }, { x: TABLE.right - 1.5, right: true }], ['CE', 'ECRÃ', 'FASE', 'A'], rows);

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
    if (e.over16) {
      pdf.setTextColor(...ALERT);
      pdf.text(`Atenção: circuito de power com ${fmt(e.maxCircuitA, 1)} A — acima de 16 A. Verificar cabos CE.`, 14, 188.5);
    }
    pdfCopyright(pdf, W, 201);
  }
  return { signalPage, powerPage, scale };
}
