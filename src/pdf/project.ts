import { jsPDF } from 'jspdf';
import { pickingItems } from '../core/picking';
import type { PickingItem, ProjectResult } from '../core/types';
import { getCatalog } from '../data/catalog';
import type { Project } from '../storage/projects';
import { encodeShareLink, ledcalcFileName } from '../storage/share';
import { shareBaseUrl } from '../ui/shared/origin';
import { qrDataUrl } from '../ui/shared/qr';
import { FAINT, MUTED } from './draw';
import { pdfTitleBlock } from './header';
import { drawPickingListPdf } from './list';
import { loadLogos, type Logos } from './logos';
import { drawPlanMultiPdf } from './plan-multi';
import { drawSignalPowerPdf } from './signal-power';

/** `Smart-Led-Calc_Project_<slug>.pdf` (o mesmo slug do `.ledcalc`). */
export function projectPdfFileName(p: Project): string {
  return `Smart-Led-Calc_Project_${ledcalcFileName(p).replace(/\.ledcalc$/, '')}.pdf`;
}

/**
 * Junta as páginas como `exportProject` da v1.6.0: Plano → Sinal → Power → Lista,
 * carimbo nas páginas de desenho e "Folha p / n" + data no canto de todas.
 */
export function buildProjectPdf(
  p: Project,
  r: ProjectResult,
  deps: { logos: Logos; qr: string | null; items?: PickingItem[] },
): jsPDF {
  const items = deps.items ?? pickingItems(r, getCatalog());
  const projName = p.name.trim() || '(sem nome)';
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const planScale = drawPlanMultiPdf(pdf, r, projName, deps.logos, null);
  const { signalPage, powerPage, scale } = drawSignalPowerPdf(pdf, r);
  drawPickingListPdf(pdf, r, items, p, deps.logos, deps.qr);

  const total = pdf.getNumberOfPages();
  pdf.setPage(1);
  pdfTitleBlock(pdf, 297, 210, projName, 1, total, planScale, deps.logos);
  for (const page of [signalPage, powerPage]) {
    pdf.setPage(page);
    pdfTitleBlock(pdf, 297, 210, projName, page, total, scale, deps.logos);
  }

  const date = new Date().toLocaleDateString('pt-PT');
  for (let page = 1; page <= total; page++) {
    pdf.setPage(page);
    const pw = pdf.internal.pageSize.getWidth();
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(...MUTED);
    pdf.text(`Folha ${page} / ${total}`, pw - 15, 20, { align: 'right' });
    pdf.setFontSize(7);
    pdf.setTextColor(...FAINT);
    pdf.text(`Data: ${date}`, pw - 15, 25, { align: 'right' });
  }
  return pdf;
}

/** Gera e descarrega o PDF do projeto (com o QR do link quando o link cabe no limite). */
export async function saveProjectPdf(p: Project, r: ProjectResult): Promise<void> {
  const logos = await loadLogos();
  let qr: string | null = null;
  try {
    const link = await encodeShareLink(p, shareBaseUrl());
    if (link.ok) qr = await qrDataUrl(link.url, 512);
  } catch {
    qr = null;
  }
  const pdf = buildProjectPdf(p, r, { logos, qr });
  pdf.save(projectPdfFileName(p));
}
