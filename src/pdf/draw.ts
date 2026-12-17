import type { jsPDF } from 'jspdf';

export type RGB = readonly [number, number, number];

export const INK: RGB = [26, 24, 21];
export const BODY: RGB = [74, 68, 58];
export const MUTED: RGB = [110, 103, 90];
export const FAINT: RGB = [156, 148, 132];
export const DIM: RGB = [60, 55, 48];
export const ALERT: RGB = [201, 106, 90];

/** "#D97706" → [217, 119, 6]. */
export function hexRgb(hex: string): RGB {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Mistura `c` com branco (papel): `alpha` = peso da cor. */
export function onPaper(c: RGB, alpha: number): RGB {
  return [0, 1, 2].map((i) => Math.round(c[i]! * alpha + 255 * (1 - alpha))) as unknown as RGB;
}

/** Moldura dupla da v1.6.0 (exterior 0,7 / interior 0,2). */
export function pdfFrame(pdf: jsPDF, W: number, H: number): void {
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.7);
  pdf.rect(8, 8, W - 16, H - 16, 'S');
  pdf.setLineWidth(0.2);
  pdf.rect(11, 11, W - 22, H - 22, 'S');
}

/** Linha de direitos (entre as molduras, ao fundo). */
export function pdfCopyright(pdf: jsPDF, W: number, y: number): void {
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.2);
  pdf.setTextColor(...FAINT);
  pdf.text(`Smart Led Calc v${__APP_VERSION__} — Copyright©2026 — All Rights Reserved — Nelson Teixeira`, W / 2, y, { align: 'center' });
}

/** Escreve `t` em `size` pt, a encolher até caber em `maxW` mm (mínimo `minSize`, 5 pt por omissão). */
export function fitText(
  pdf: jsPDF,
  t: string,
  x: number,
  y: number,
  maxW: number,
  size: number,
  opts?: { align?: 'left' | 'right' | 'center' },
  minSize = 5,
): void {
  let s = size;
  pdf.setFontSize(s);
  while (s > minSize && pdf.getTextWidth(t) > maxW) {
    s -= 0.25;
    pdf.setFontSize(s);
  }
  pdf.text(t, x, y, opts);
}

/** Seta horizontal vetorial (o Helvetica do PDF não tem "→"). */
export function arrowRight(pdf: jsPDF, x: number, y: number, len: number, color: RGB = MUTED): void {
  pdf.setDrawColor(...color);
  pdf.setFillColor(...color);
  pdf.setLineWidth(0.25);
  pdf.line(x, y, x + len - 1, y);
  pdf.triangle(x + len, y, x + len - 1.3, y - 0.7, x + len - 1.3, y + 0.7, 'F');
}

/** Marcador de início (círculo cheio) — "●" desenhado. */
export function markStart(pdf: jsPDF, cx: number, cy: number, r: number, fill: RGB = INK): void {
  pdf.setFillColor(...fill);
  pdf.circle(cx, cy, r, 'F');
}

/** Marcador de fim (triângulo cheio) — "▲" desenhado. */
export function markEnd(pdf: jsPDF, cx: number, cy: number, a: number, fill: RGB = INK): void {
  pdf.setFillColor(...fill);
  pdf.triangle(cx, cy - a, cx + a, cy + a * 0.8, cx - a, cy + a * 0.8, 'F');
}

/** Metros com vírgula e uma casa: "3,5 m". */
export const fmtM = (v: number): string => v.toFixed(1).replace('.', ',') + ' m';
