import type { jsPDF } from 'jspdf';
import type { Logos } from './logos';

type RGB = readonly [number, number, number];

const INK: RGB = [26, 24, 21]; // #1A1815
const CYAN_PAPER: RGB = [14, 154, 171]; // #0E9AAB
const MUTED: RGB = [110, 103, 90]; // #6E675A
const ICON_BG: RGB = [27, 32, 40]; // #1B2028
const ICON_TILE: RGB = [234, 244, 253]; // #EAF4FD
const ICON_CYAN: RGB = [54, 197, 217]; // #36C5D9
const ICON_RED: RGB = [255, 90, 95]; // #FF5A5F
const ICON_GREEN: RGB = [61, 220, 132]; // #3DDC84

/** Cores das 9 células do ícone (linha a linha), como no artboard "Identidade final". */
const ICON_CELLS: readonly RGB[] = [
  ICON_TILE, ICON_TILE, ICON_CYAN,
  ICON_TILE, ICON_TILE, ICON_TILE,
  ICON_RED, ICON_TILE, ICON_GREEN,
];

/** Ícone 3×3 (geometria do SVG 128×128: fundo rx 28, células 24 com passo 30 a partir de 22, rx 4). */
function drawIcon(pdf: jsPDF, x: number, y: number, size: number): void {
  const k = size / 128;
  pdf.setFillColor(...ICON_BG);
  pdf.roundedRect(x, y, size, size, 28 * k, 28 * k, 'F');
  ICON_CELLS.forEach((c, i) => {
    const cx = x + (22 + (i % 3) * 30) * k;
    const cy = y + (22 + Math.floor(i / 3) * 30) * k;
    pdf.setFillColor(...c);
    pdf.roundedRect(cx, cy, 24 * k, 24 * k, 4 * k, 4 * k, 'F');
  });
}

/**
 * Cabeçalho claro: ícone + título (Helvetica bold 12; um "Calc" final sai a ciano de papel)
 * e subtítulo cinzento por baixo.
 */
export function pdfHeader(pdf: jsPDF, title: string, subtitle: string, _pageW: number): void {
  drawIcon(pdf, 13, 12, 16);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  const accent = title.endsWith('Calc') ? 'Calc' : '';
  const head = title.slice(0, title.length - accent.length);
  pdf.setTextColor(...INK);
  pdf.text(head, 31, 21);
  if (accent) {
    pdf.setTextColor(...CYAN_PAPER);
    pdf.text(accent, 31 + pdf.getTextWidth(head), 21);
  }
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(...MUTED);
  pdf.text(subtitle, 31, 27);
}

/**
 * Carimbo (bloco de info) 110×42 mm no canto inferior direito da moldura interior:
 * banner Smartchoice nos 24 mm de cima (se carregou) e, por baixo, a grelha de texto.
 */
export function pdfTitleBlock(
  pdf: jsPDF,
  pageW: number,
  pageH: number,
  projName: string,
  pageNum: number,
  totalPages: number,
  scale: string,
  logos: Logos,
): void {
  const M = 11;
  const tbW = 110;
  const tbH = 42;
  const bx = pageW - M - tbW;
  const by = pageH - M - tbH;
  // Alias: o mesmo banner entra uma vez no ficheiro; 'FAST' comprime o PNG (sem isto fica em bruto, ~1,4 MB).
  if (logos.banner) pdf.addImage(logos.banner, 'PNG', bx, by, tbW, 24, 'banner', 'FAST');
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.35);
  pdf.rect(bx, by, tbW, tbH, 'S');
  pdf.line(bx, by + 24, bx + tbW, by + 24);
  pdf.line(bx, by + 33, bx + tbW, by + 33);
  pdf.line(bx + 55, by + 24, bx + 55, by + tbH);
  pdf.line(bx + 80, by + 24, bx + 80, by + tbH);
  const lbl = (t: string, x: number, y: number): void => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(4.5);
    pdf.setTextColor(156, 148, 132);
    pdf.text(t, x, y);
  };
  const val = (t: string, x: number, y: number, size = 7): void => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(size);
    pdf.setTextColor(...INK);
    pdf.text(t, x, y);
  };
  lbl('PROJETO', bx + 3, by + 28);
  val(projName || '(sem nome)', bx + 3, by + 31);
  lbl('DATA', bx + 58, by + 28);
  val(new Date().toLocaleDateString('pt-PT'), bx + 58, by + 31);
  lbl('ESCALA', bx + 83, by + 28);
  val(scale || '—', bx + 83, by + 31);
  lbl('DESENHADO', bx + 3, by + 37);
  val('Nelson Teixeira', bx + 3, by + 40);
  lbl('FOLHA', bx + 58, by + 37);
  val(`${pageNum} / ${totalPages}`, bx + 58, by + 40);
  lbl('APROVADO POR', bx + 83, by + 37);
  val('Direção Técnica Smartchoice', bx + 83, by + 40, 5.5);
}
