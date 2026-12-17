import type { jsPDF } from 'jspdf';
import { planGeometry, SOFT_PAPER } from '../core/plan-geometry';
import type { ProjectResult } from '../core/types';
import { BODY, DIM, FAINT, fmtM, INK, MUTED, pdfCopyright, pdfFrame } from './draw';
import { pdfHeader, pdfTitleBlock } from './header';
import type { Logos } from './logos';

const PX_PER_TILE = 192;
const TILE_MM = 500;
/** Espaçamento mínimo entre ecrãs no papel (mm), como na v1.6.0. */
const MIN_GAP_MM = 28;

const gapTxt = (m: number): string => m.toFixed(3).replace('.', ',') + ' m';

/**
 * Plano multi-ecrã numa página A4 paisagem — porta de `drawPlanPDF` da v1.6.0:
 * linha de chão a 125 mm, ecrãs lado a lado com as cores `SOFT`, cotas por ecrã, espaçamentos e total,
 * notas, escala gráfica e carimbo. Desenha na página atual e devolve a escala (`1:N`).
 * `sheet = null` deixa o carimbo para quem junta as páginas (precisa do total de folhas).
 */
export function drawPlanMultiPdf(
  pdf: jsPDF,
  r: ProjectResult,
  projName: string,
  logos: Logos,
  sheet: { num: number; total: number } | null = { num: 1, total: 1 },
): string {
  const W = 297;
  const H = 210;
  const secs = r.screens;
  if (!secs.length) throw new Error('sem ecrãs');
  const n = secs.length;
  const totalM = secs.reduce((a, s) => a + s.wM, 0) + r.gapM * (n - 1);
  const maxM = Math.max(...secs.map((s) => s.hM));

  pdfFrame(pdf, W, H);
  pdfHeader(pdf, 'Smart Led Calc', `Plano de Ecrãs — LED Wall (vista frontal, espaçamento entre ecrãs: ${gapTxt(r.gapM)})`, W);

  // ---- área de desenho (linha de chão em y = 125)
  const groundY = 125;
  const leftX = 20;
  const rightX = W - 21;
  const areaW = rightX - leftX;
  const maxH = groundY - 34;
  const box = { w: areaW, h: maxH };
  // Duas passagens como na v1.6.0: escala com o gap mínimo, depois o gap real (nunca abaixo de 28 mm).
  const first = planGeometry(r, box, { gapPx: MIN_GAP_MM, maxScale: Infinity });
  const gapMM = Math.max(MIN_GAP_MM, r.gapM * 2 * first.scale);
  const g = planGeometry(r, box, { gapPx: gapMM, maxScale: Infinity });
  const tile = g.scale;
  const scaleTxt = '1:' + Math.round(TILE_MM / tile);
  const ox = leftX + (areaW - g.totalW) / 2;
  const top = groundY - g.groundY;

  pdf.setDrawColor(...DIM);
  pdf.setLineWidth(0.7);
  pdf.line(leftX, groundY, rightX, groundY);

  // ---- ecrãs (cor suave por ecrã, texto centrado no interior)
  g.screens.forEach((s, i) => {
    const sc = secs[i]!;
    const x = ox + s.x;
    const y = top + s.y;
    const c = SOFT_PAPER[i % SOFT_PAPER.length]!;
    pdf.setFillColor(c[0], c[1], c[2]);
    pdf.rect(x, y, s.w, s.h, 'F');
    pdf.setDrawColor(201, 196, 184);
    pdf.setLineWidth(0.12);
    const gx = Math.max(2, Math.round(s.tw / 2));
    const gy = Math.max(2, Math.round(s.th / 2));
    for (let k = 1; k < gx; k++) pdf.line(x + (s.w * k) / gx, y, x + (s.w * k) / gx, y + s.h);
    for (let k = 1; k < gy; k++) pdf.line(x, y + (s.h * k) / gy, x + s.w, y + (s.h * k) / gy);
    pdf.setDrawColor(125, 119, 107);
    pdf.setLineWidth(0.4);
    pdf.rect(x, y, s.w, s.h, 'S');
    const cx = x + s.w / 2;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.6);
    pdf.setTextColor(...INK);
    pdf.text(`ECRAN ${i + 1}`, cx, y + s.h * 0.4, { align: 'center' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.4);
    pdf.setTextColor(...BODY);
    pdf.text(`${sc.tw * PX_PER_TILE} × ${sc.th * PX_PER_TILE} px`, cx, y + s.h * 0.57, { align: 'center' });
    pdf.setFontSize(6.8);
    pdf.setTextColor(...MUTED);
    pdf.text(`${sc.tt} tiles (${sc.tw}×${sc.th})`, cx, y + s.h * 0.74, { align: 'center' });
  });

  // ---- cotas (cadeia horizontal + alturas + total, vírgula decimal)
  const dimColor = (): void => {
    pdf.setDrawColor(...DIM);
    pdf.setFillColor(...DIM);
  };
  const arrowH = (x1: number, x2: number, yy: number): void => {
    dimColor();
    pdf.setLineWidth(0.18);
    pdf.line(x1, yy, x2, yy);
    pdf.triangle(x1, yy, x1 + 1.6, yy - 0.8, x1 + 1.6, yy + 0.8, 'F');
    pdf.triangle(x2, yy, x2 - 1.6, yy - 0.8, x2 - 1.6, yy + 0.8, 'F');
  };
  const arrowV = (x: number, y1: number, y2: number): void => {
    dimColor();
    pdf.setLineWidth(0.18);
    pdf.line(x, y1, x, y2);
    pdf.triangle(x, y1, x - 0.8, y1 + 1.6, x + 0.8, y1 + 1.6, 'F');
    pdf.triangle(x, y2, x - 0.8, y2 - 1.6, x + 0.8, y2 - 1.6, 'F');
  };
  const extLine = (x: number, yTop: number, yBot: number): void => {
    dimColor();
    pdf.setLineWidth(0.12);
    pdf.line(x, yTop, x, yBot);
  };

  const dimY1 = groundY + 8;
  g.screens.forEach((s, i) => {
    const sc = secs[i]!;
    const x = ox + s.x;
    const y = top + s.y;
    extLine(x, groundY, dimY1);
    extLine(x + s.w, groundY, dimY1);
    arrowH(x, x + s.w, dimY1);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.4);
    pdf.setTextColor(...DIM);
    pdf.text(fmtM(sc.wM), x + s.w / 2, dimY1 - 1.2, { align: 'center' });
    if (i < n - 1) {
      extLine(x + s.w + gapMM, groundY, dimY1);
      arrowH(x + s.w, x + s.w + gapMM, dimY1);
      pdf.text(gapTxt(r.gapM), x + s.w + gapMM / 2, dimY1 - 1.2, { align: 'center' });
    }
    // Altura no vão à direita do ecrã.
    const vx = x + s.w + (i < n - 1 ? gapMM / 2 : 6);
    dimColor();
    pdf.setLineWidth(0.12);
    pdf.line(x + s.w, y, vx, y);
    pdf.line(x + s.w, groundY, vx, groundY);
    arrowV(vx, y, groundY);
    pdf.setFontSize(7.4);
    pdf.text(fmtM(sc.hM), vx - 1.5, y + s.h / 2, { angle: 90 });
  });
  const dimY2 = groundY + 17;
  extLine(ox, groundY, dimY2);
  extLine(ox + g.totalW, groundY, dimY2);
  arrowH(ox, ox + g.totalW, dimY2);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.4);
  pdf.setTextColor(...DIM);
  pdf.text(`${fmtM(totalM)} (largura total)`, ox + g.totalW / 2, dimY2 - 1.2, { align: 'center' });

  // ---- notas
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.35);
  pdf.rect(11, 157, 160, 42, 'S');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...INK);
  pdf.text('NOTAS', 14, 163);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(...MUTED);
  const notas = [
    '1. Ecrãs alinhados pela base (linha de chão).',
    `2. Cotas em metros; ${PX_PER_TILE} px por tile de ${TILE_MM} mm.`,
    `3. Espaçamento entre ecrãs: ${gapTxt(r.gapM)}.`,
    `4. Total: ${r.tt} tiles · ${fmtM(totalM)} largura · ${fmtM(maxM)} alt. máx. · ${r.mount === 'suspenso' ? 'suspenso' : 'no chão'}.`,
  ];
  notas.forEach((t, i) => pdf.text(t, 14, 168.5 + i * 4.5));

  // ---- escala gráfica (0 · u · 2u à escala do desenho; u = maior de 5/2/1/0,5 m que cabe em 30 mm)
  const mmPerM = (1000 / TILE_MM) * tile;
  const unitM = [5, 2, 1, 0.5].find((u) => u * mmPerM <= 30) ?? 0.5;
  const seg = unitM * mmPerM;
  const sx = 14;
  const sy = 189;
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.35);
  pdf.line(sx, sy, sx + 2 * seg, sy);
  pdf.setFillColor(...INK);
  pdf.rect(sx, sy, seg, 3, 'F');
  pdf.setFillColor(255, 255, 255);
  pdf.rect(sx + seg, sy, seg, 3, 'F');
  pdf.setLineWidth(0.1);
  pdf.rect(sx + seg, sy, seg, 3, 'S');
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(...MUTED);
  const lbl = (v: number): string => (v === 0 ? '0' : `${String(v).replace('.', ',')} m`);
  pdf.text(lbl(0), sx, sy + 6.5, { align: 'center' });
  pdf.text(lbl(unitM), sx + seg, sy + 6.5, { align: 'center' });
  pdf.text(lbl(unitM * 2), sx + 2 * seg, sy + 6.5, { align: 'center' });
  pdf.setFontSize(6.8);
  pdf.setTextColor(...FAINT);
  pdf.text(`escala ${scaleTxt}`, sx + 2 * seg + 5, sy + 2.2);

  pdfCopyright(pdf, W, 201);
  if (sheet) pdfTitleBlock(pdf, W, H, projName, sheet.num, sheet.total, scaleTxt, logos);
  return scaleTxt;
}
