import type { jsPDF } from 'jspdf';
import { isMasked, labelAnchor, planGeometry, screenTiles, SOFT_PAPER } from '../core/plan-geometry';
import type { ProjectResult } from '../core/types';
import { BODY, DIM, FAINT, fitText, fmtM, INK, MUTED, pdfCopyright, pdfFrame } from './draw';
import { pdfHeader, pdfTitleBlock } from './header';
import type { Logos } from './logos';

const PX_PER_TILE = 192;
const TILE_MM = 500;
/** Espaçamento mínimo entre ecrãs no papel (mm), como na v1.6.0. */
const MIN_GAP_MM = 28;

const gapTxt = (m: number): string => m.toFixed(3).replace('.', ',') + ' m';

/** Área do desenho do plano (mm): linha de chão a 125 mm, como na v1.6.0. */
export const PLAN_AREA = { left: 20, right: 297 - 21, groundY: 125, top: 125 - 34 };

export type PlanMultiLayout = {
  tile: number;
  gapMM: number;
  ox: number;
  totalW: number;
  scaleTxt: string;
  /** Posição absoluta (mm) de cada ecrã. */
  screens: { x: number; y: number; w: number; h: number }[];
};

/**
 * Escala e posições do plano: duas passagens como na v1.6.0 (gap ≥ 28 mm ou o espaçamento real à escala),
 * mas o gap encolhe com o número de ecrãs para que ecrãs + gaps caibam sempre na largura útil.
 */
export function planMultiLayout(r: Pick<ProjectResult, 'screens' | 'gapM'>): PlanMultiLayout {
  const n = r.screens.length;
  const areaW = PLAN_AREA.right - PLAN_AREA.left;
  const box = { w: areaW, h: PLAN_AREA.groundY - 34 };
  // Teto do gap: até 30 % da largura (mín. 6 mm), e nunca mais de metade da largura no total.
  const gapCap = n > 1 ? Math.min(Math.max(6, (areaW * 0.3) / (n - 1)), (areaW * 0.5) / (n - 1)) : MIN_GAP_MM;
  const minGap = Math.min(MIN_GAP_MM, gapCap);
  const first = planGeometry(r, box, { gapPx: minGap, maxScale: Infinity });
  const gapMM = Math.min(gapCap, Math.max(minGap, r.gapM * 2 * first.scale));
  const g = planGeometry(r, box, { gapPx: gapMM, maxScale: Infinity });
  const ox = PLAN_AREA.left + (areaW - g.totalW) / 2;
  const top = PLAN_AREA.groundY - g.groundY;
  return {
    tile: g.scale,
    gapMM,
    ox,
    totalW: g.totalW,
    scaleTxt: '1:' + Math.round(TILE_MM / g.scale),
    screens: g.screens.map((s) => ({ x: ox + s.x, y: top + s.y, w: s.w, h: s.h })),
  };
}

/**
 * Que ecrãs levam a cota de altura (no vão à direita). Todos quando o vão é ≥ 10 mm; com vão estreito
 * (< 10 mm, muitos ecrãs) só o último, porque os textos rodados colidiriam — as alturas vão então para as
 * notas (`heightGroups`).
 */
export function heightDims(screens: unknown[], gapMM: number): boolean[] {
  return screens.map((_, i) => gapMM >= 10 || i === screens.length - 1);
}

/**
 * Alturas por ecrã agrupadas em intervalos consecutivos: `E1–E2 3,0 m · E3–E5 2,5 m · E6 3,0 m`.
 * Vazio quando todos os ecrãs têm a mesma altura (a altura máxima já está nas notas).
 */
export function heightGroups(screens: { hM: number }[]): string {
  if (screens.every((s) => s.hM === screens[0]!.hM)) return '';
  const out: string[] = [];
  for (let i = 0; i < screens.length; ) {
    let j = i;
    while (j + 1 < screens.length && screens[j + 1]!.hM === screens[i]!.hM) j++;
    out.push(`${j > i ? `E${i + 1}–E${j + 1}` : `E${i + 1}`} ${fmtM(screens[i]!.hM)}`);
    i = j + 1;
  }
  return out.join(' · ');
}

/**
 * Unidade `u` (m) da barra de escala (0 · u · 2u): a maior de 100/50/20/10/5/2/1/0,5 m que cabe em 30 mm.
 * Os valores ≥ 10 m existem para planos muito pequenos à escala (~1:1000), onde 5 m ficava ilegível;
 * para planos até ~1:333 o resultado é o de sempre.
 */
export function scaleBarUnit(tile: number): number {
  const mmPerM = (1000 / TILE_MM) * tile;
  return [100, 50, 20, 10, 5, 2, 1, 0.5].find((u) => u * mmPerM <= 30) ?? 0.5;
}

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
  const { groundY, left: leftX, right: rightX } = PLAN_AREA;
  const L = planMultiLayout(r);
  const { tile, gapMM, ox, scaleTxt } = L;
  const g = { totalW: L.totalW, screens: L.screens.map((s, i) => ({ ...s, tw: secs[i]!.tw, th: secs[i]!.th })) };

  pdf.setDrawColor(...DIM);
  pdf.setLineWidth(0.7);
  pdf.line(leftX, groundY, rightX, groundY);

  // ---- ecrãs (cor suave por ecrã; texto no interior se couber, senão só "E<n>" por cima)
  g.screens.forEach((s, i) => {
    const sc = secs[i]!;
    const { x, y } = s;
    const c = SOFT_PAPER[i % SOFT_PAPER.length]!;
    pdf.setFillColor(c[0], c[1], c[2]);
    const masked = isMasked(sc);
    if (masked) {
      // Ecrã do Draw com forma livre: só os tiles reais, com contorno fino, e a caixa envolvente a tracejado.
      pdf.setDrawColor(201, 196, 184);
      pdf.setLineWidth(0.12);
      for (const t of screenTiles(sc)) pdf.rect(x + t.col * tile, y + t.row * tile, tile, tile, 'FD');
      pdf.setDrawColor(125, 119, 107);
      pdf.setLineWidth(0.2);
      pdf.setLineDashPattern([1.2, 1], 0);
      pdf.rect(x, y, s.w, s.h, 'S');
      pdf.setLineDashPattern([], 0);
    } else {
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
    }
    const cx = x + s.w / 2;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.6);
    pdf.setTextColor(...INK);
    const pxTxt = `${sc.tw * PX_PER_TILE} × ${sc.th * PX_PER_TILE} px`;
    const nameW = pdf.getTextWidth(`ECRAN ${i + 1}`);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.4);
    const pxW = pdf.getTextWidth(pxTxt);
    pdf.setFont('helvetica', 'bold');
    const inside = nameW + 2 <= s.w && pxW + 2 <= s.w && s.h >= 14;
    if (!inside) {
      pdf.setFontSize(7.4);
      fitText(pdf, `E${i + 1}`, cx, y - 1.5, s.w + gapMM - 1, 7.4, { align: 'center' }, 3.5);
      return;
    }
    pdf.setFontSize(9.6);
    // Centrado no centróide das células reais (num retângulo, o centro da caixa).
    const a = labelAnchor(sc);
    const ax = x + a.x * tile;
    const ay = y + a.y * tile;
    // Forma livre: bloco de texto compacto (mm) para não escorregar para as células vazias; retângulo: proporcional à altura.
    const dy = masked ? [-2.4, 1.4, 4.6] : [-s.h * 0.1, s.h * 0.07, s.h * 0.24];
    pdf.text(`ECRAN ${i + 1}`, ax, ay + dy[0]!, { align: 'center' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.4);
    pdf.setTextColor(...BODY);
    pdf.text(pxTxt, ax, ay + dy[1]!, { align: 'center' });
    pdf.setFontSize(6.8);
    pdf.setTextColor(...MUTED);
    pdf.text(masked ? `${sc.tt} tiles (forma livre)` : `${sc.tt} tiles (${sc.tw}×${sc.th})`, ax, ay + dy[2]!, { align: 'center' });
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
  const hDims = heightDims(secs, gapMM);
  g.screens.forEach((s, i) => {
    const sc = secs[i]!;
    const { x, y } = s;
    extLine(x, groundY, dimY1);
    extLine(x + s.w, groundY, dimY1);
    arrowH(x, x + s.w, dimY1);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(...DIM);
    fitText(pdf, fmtM(sc.wM), x + s.w / 2, dimY1 - 1.2, s.w - 1, 7.4, { align: 'center' }, 3.5);
    if (i < n - 1) {
      extLine(x + s.w + gapMM, groundY, dimY1);
      arrowH(x + s.w, x + s.w + gapMM, dimY1);
      // Vão estreito (muitos ecrãs): a medida do espaçamento fica só nas notas e no subtítulo.
      pdf.setFontSize(7.4);
      if (pdf.getTextWidth(gapTxt(r.gapM)) + 1 <= gapMM) pdf.text(gapTxt(r.gapM), x + s.w + gapMM / 2, dimY1 - 1.2, { align: 'center' });
    }
    // Altura no vão à direita do ecrã (omitida só quando todos têm a mesma altura e o vão é estreito: ver `heightDims`).
    if (!hDims[i]) return;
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
  // Planta densa (vão < 10 mm) com alturas diferentes: as cotas de altura vão para uma linha de notas
  // (uma só linha, truncada com " …" se não couber na caixa).
  const alturas = gapMM < 10 ? heightGroups(secs) : '';
  if (alturas) {
    const maxW = 153;
    let t = `Alturas: ${alturas}`;
    if (pdf.getTextWidth(t) > maxW) {
      const parts = alturas.split(' · ');
      while (parts.length > 1 && pdf.getTextWidth(`Alturas: ${parts.join(' · ')} …`) > maxW) parts.pop();
      t = `Alturas: ${parts.join(' · ')} …`;
    }
    pdf.text(t, 14, 168.5 + notas.length * 4.5);
  }

  // ---- escala gráfica (0 · u · 2u à escala do desenho; u = maior de 100/50/20/10/5/2/1/0,5 m que cabe em 30 mm)
  const mmPerM = (1000 / TILE_MM) * tile;
  const unitM = scaleBarUnit(tile);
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
