import { jsPDF } from 'jspdf';
import type { computeScreen } from '../core/compute';
import { pdfHeader, pdfTitleBlock } from './header';
import { loadLogos, type Logos } from './logos';

type Result = ReturnType<typeof computeScreen>;

const PX_PER_TILE = 192;
const TILE_MM = 500;

const fmtM = (v: number): string => v.toFixed(1).replace('.', ',') + ' m';

/** Nome do ficheiro: `Smart-Led-Calc_Plano_<slug>.pdf` (minúsculas, sem acentos, resto → `-`). */
export function planFileName(projName: string): string {
  const slug = projName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `Smart-Led-Calc_Plano_${slug || 'sem-nome'}.pdf`;
}

/** Plano do ecrã (vista frontal) numa página A4 paisagem — porta de `drawCalcPlanPDF` da 1.6.0. */
export function drawPlanPdf(pdf: jsPDF, r: Result, projName: string, logos: Logos): void {
  const W = 297;
  const H = 210;
  const sc = r.screens[0];
  if (!sc) throw new Error('sem ecrã');
  const { tw, th, tt } = sc;
  const wM = tw / 2;
  const hM = th / 2;

  // Moldura dupla
  pdf.setDrawColor(26, 24, 21);
  pdf.setLineWidth(0.7);
  pdf.rect(8, 8, 281, 194, 'S');
  pdf.setLineWidth(0.2);
  pdf.rect(11, 11, 275, 188, 'S');

  pdfHeader(pdf, 'Smart Led Calc', 'Plano de Ecrãs — LED Wall (vista frontal)', W);

  const tbX = W - 11 - 110;
  const tbY = H - 11 - 42; // canto superior-esquerdo do carimbo
  const groundY = tbY - 24; // cota horizontal fica acima do carimbo
  const leftX = 20;
  const rightX = tbX - 16; // cota vertical fica à esquerda do carimbo
  pdf.setDrawColor(60, 55, 48);
  pdf.setLineWidth(0.7);
  pdf.line(leftX, groundY, rightX, groundY);

  const areaW = rightX - leftX;
  const maxH = groundY - 40;
  const tile = Math.min(areaW / tw, maxH / th);
  const sw = tw * tile;
  const sh = th * tile;
  const ox = leftX + (areaW - sw) / 2;
  const y = groundY - sh;

  // Ecrã + grelha leve
  pdf.setFillColor(225, 237, 251);
  pdf.rect(ox, y, sw, sh, 'F');
  pdf.setDrawColor(201, 196, 184);
  pdf.setLineWidth(0.12);
  const gx = Math.max(2, Math.round(tw / 2));
  const gy = Math.max(2, Math.round(th / 2));
  for (let k = 1; k < gx; k++) pdf.line(ox + (sw * k) / gx, y, ox + (sw * k) / gx, y + sh);
  for (let k = 1; k < gy; k++) pdf.line(ox, y + (sh * k) / gy, ox + sw, y + (sh * k) / gy);
  pdf.setDrawColor(125, 119, 107);
  pdf.setLineWidth(0.4);
  pdf.rect(ox, y, sw, sh, 'S');

  const cx = ox + sw / 2;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.6);
  pdf.setTextColor(26, 24, 21);
  pdf.text('ECRAN 1', cx, y + sh * 0.4, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.4);
  pdf.setTextColor(74, 68, 58);
  pdf.text(`${tw * PX_PER_TILE} × ${th * PX_PER_TILE} px`, cx, y + sh * 0.57, { align: 'center' });
  pdf.setFontSize(6.8);
  pdf.setTextColor(110, 103, 90);
  pdf.text(`${tt} ${tt === 1 ? 'tile' : 'tiles'} (${tw}×${th})`, cx, y + sh * 0.74, { align: 'center' });

  // Cotas
  const dimColor = (): void => {
    pdf.setDrawColor(60, 55, 48);
    pdf.setFillColor(60, 55, 48);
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

  const dimY1 = groundY + 9;
  extLine(ox, groundY, dimY1);
  extLine(ox + sw, groundY, dimY1);
  arrowH(ox, ox + sw, dimY1);
  pdf.setFontSize(7.4);
  pdf.setTextColor(60, 55, 48);
  pdf.text(fmtM(wM), ox + sw / 2, dimY1 - 1.2, { align: 'center' });

  const vx = ox + sw + 10;
  dimColor();
  pdf.setLineWidth(0.12);
  pdf.line(ox + sw, y, vx, y);
  pdf.line(ox + sw, groundY, vx, groundY);
  arrowV(vx, y, groundY);
  pdf.setFontSize(7.4);
  pdf.text(fmtM(hM), vx - 1.5, y + sh / 2, { angle: 90 });

  const scale = '1:' + Math.round(TILE_MM / tile);
  pdfTitleBlock(pdf, W, H, projName, 1, 1, scale, logos);
}

/** Gera e descarrega o PDF do plano. */
export async function savePlanPdf(r: Result, projName: string): Promise<void> {
  const logos = await loadLogos();
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  drawPlanPdf(pdf, r, projName, logos);
  pdf.save(planFileName(projName));
}
