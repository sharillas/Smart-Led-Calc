import type { jsPDF } from 'jspdf';
import { fmt, fmtInt } from '../core/format';
import type { PickingGroup, PickingItem, ProjectResult } from '../core/types';
import { projectState, type Project } from '../storage/projects';
import { ALERT, BODY, FAINT, fitText, INK, MUTED, pdfCopyright, pdfFrame } from './draw';
import { pdfHeader } from './header';
import type { Logos } from './logos';

/** Categorias e siglas da picking list (iguais às da app e da v1.6.0). */
const GROUPS: { id: PickingGroup; label: string }[] = [
  { id: 'scr', label: 'SCR — Ecrãs' },
  { id: 'est', label: 'EST — Estrutura' },
  { id: 'cab', label: 'CAB — Cabos' },
  { id: 'pwr', label: 'PWR — Quadro' },
  { id: 'ctrl', label: 'CTRL — Controladoras' },
];

const QR_MM = 28;

/** "2027-01-14" → "14/01/2027". */
function dateTxt(s: string): string {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return d ? `${d[3]}/${d[2]}/${d[1]}` : '';
}

/** Texto do aviso no fim da lista (frases da v1.6.0 para capacidade e > 16 A). */
function warnText(it: PickingItem, r: ProjectResult): string {
  const k = r.controller;
  if (it.key === 'ctrl:capacidade') return `Atenção: ${r.tt} tiles excede a capacidade de ${k.unitsMain}× ${k.ctrl.name}. Verificar!`;
  if (it.key === 'pwr:over16') return `Atenção: circuito de power com ${fmt(r.electrical.maxCircuitA, 1)} A — acima de 16 A. Verificar cabos CE.`;
  return `Atenção: ${it.name.replace(/^\W+\s*/, '')} — ${it.rule}`;
}

/**
 * Picking list numa página A4 retrato — porta de `drawListPDF` da v1.6.0 com os itens de `pickingItems`
 * (mesmas linhas e quantidades da app). Caixas com o estado do picking (✓ separado, "falta N"),
 * resumo técnico, avisos, assinaturas e o QR do projeto (28 mm, "Abrir na app") quando há link.
 */
export function drawPickingListPdf(
  pdf: jsPDF,
  r: ProjectResult,
  items: PickingItem[],
  p: Project,
  _logos: Logos,
  qrDataUrl: string | null,
): void {
  pdf.addPage('a4', 'portrait');
  const W = 210;
  const H = 297;
  const M = 12;
  const cw = W - M * 2;
  let y = M;

  pdfFrame(pdf, W, H);
  pdfHeader(pdf, 'Smart Led Calc', 'Lista de Material — Picking List de Armazém', W);

  const k = r.controller;
  const e = r.electrical;
  const byKey = new Map(items.map((i) => [i.key, i]));
  const ctrlQty = byKey.get('ctrl:unidades')?.qty ?? Math.max(k.unitsNeeded, k.units);
  const ficha = byKey.get('pwr:ficha')?.qtyText ?? r.plug.label;
  const totalWm = r.screens.reduce((a, s) => a + s.wM, 0) + r.gapM * Math.max(0, r.screens.length - 1);
  const maxHm = Math.max(0, ...r.screens.map((s) => s.hM));
  const redun =
    p.redundancy === 'unit'
      ? ` (${k.unitsMain} main + ${k.unitsMain} backup 1:1)`
      : p.redundancy === 'ports'
        ? ` (${k.unitsMain} main + ${k.unitsBackup} backup · ${k.ctrl.ports} portas cada)`
        : ` (${k.ctrl.ports} portas · sem redundância)`;
  const head = [p.name || '(sem nome)', p.client, dateTxt(p.eventDate)].filter(Boolean).join(' · ');
  const resumo = [
    `Projeto: ${head}`,
    `Controladora: ${ctrlQty}× ${k.ctrl.name}${redun}${k.unitsNeeded > k.unitsMain ? ` · ${k.unitsNeeded} necessárias pela capacidade` : ''}`,
    `Sinal: ${k.portsMain} portas main + ${k.portsBackup} backup · Power: ${r.circuits.length} circuitos CE · ${r.socapex} socapex · ${r.polvos} polvos`,
    `${ficha.charAt(0).toUpperCase()}${ficha.slice(1)} · L1 ${fmt(e.loads[0], 1)} / L2 ${fmt(e.loads[1], 1)} / L3 ${fmt(e.loads[2], 1)} A`,
    `Total: ${fmtInt(r.tt)} tiles · ${fmt(totalWm, 1)} m largura · ${fmt(maxHm, 1)} m altura máx. · Peso ${fmtInt(r.weightKg)} kg (${fmt(r.weightKg / 1000, 2)} t) · ${r.mount === 'suspenso' ? 'Suspenso' : 'Chão'}`,
  ];
  // Projeto do Draw: mais uma linha (o passo encolhe para caber na mesma caixa).
  if (r.layout) resumo.push(`Forma livre (Draw) · ${r.layout.maxPort} tiles por porta`);
  const step = resumo.length > 5 ? 5.1 : 6;
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.35);
  pdf.rect(15, 36, 180, 42, 'S');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(...INK);
  pdf.text('RESUMO TÉCNICO', 18, 43);
  pdf.setFont('helvetica', 'normal');
  const textW = qrDataUrl ? 195 - QR_MM - 4 - 18 - 3 : 174;
  resumo.forEach((t, i) => {
    pdf.setTextColor(...BODY);
    fitText(pdf, t, 18, 50 + i * step, textW, 8.2);
  });
  if (qrDataUrl) {
    const qx = 195 - 2 - QR_MM;
    const qy = 37.5;
    pdf.addImage(qrDataUrl, 'PNG', qx, qy, QR_MM, QR_MM, 'qr', 'FAST');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(...INK);
    pdf.text('Abrir na app', qx + QR_MM / 2, qy + QR_MM + 3.6, { align: 'center' });
    pdf.setFont('helvetica', 'normal');
  }
  y = 88;

  const cbX = M + 1;
  const itemX = M + 10;
  const descX = M + 76;
  const qtdRight = W - M;
  const novaPagina = (): void => {
    pdf.addPage('a4', 'portrait');
    pdfFrame(pdf, W, H);
    pdfHeader(pdf, 'Smart Led Calc', 'Lista de Material — Picking List (continuação)', W);
    y = 36;
    colHeader();
  };
  const colHeader = (): void => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(...MUTED);
    pdf.text('ITEM', itemX, y);
    pdf.text('DESCRIÇÃO / REGRA', descX, y);
    pdf.text('QTD', qtdRight, y, { align: 'right' });
    y += 2.5;
    pdf.setDrawColor(...FAINT);
    pdf.setLineWidth(0.2);
    pdf.line(M, y, W - M, y);
    y += 4;
  };
  const catRow = (nome: string): void => {
    if (y > 268) novaPagina();
    pdf.setFillColor(56, 52, 45);
    pdf.rect(M, y - 4, cw, 7, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(231, 226, 214);
    pdf.setFontSize(9);
    pdf.text(nome.toUpperCase(), M + 3, y + 0.7);
    pdf.setFont('helvetica', 'normal');
    y += 8;
  };
  const itemRow = (it: PickingItem): void => {
    if (y > 270) novaPagina();
    const st = p.picking.items[it.key];
    const falta = st?.status === 'falta';
    const done = st?.status === 'done';
    pdf.setDrawColor(...(falta ? ALERT : FAINT));
    pdf.setLineWidth(falta ? 0.5 : 0.35);
    pdf.rect(cbX, y - 3.6, 4.5, 4.5);
    if (done) {
      // "✓" desenhado (o Helvetica do PDF não tem o glifo).
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.6);
      pdf.line(cbX + 0.9, y - 1.4, cbX + 1.9, y - 0.3);
      pdf.line(cbX + 1.9, y - 0.3, cbX + 3.7, y - 2.8);
    }
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(...INK);
    fitText(pdf, it.name, itemX, y, descX - itemX - 2, 9.5);
    pdf.setFontSize(10.5);
    const qtyW = pdf.getTextWidth(it.qtyText);
    pdf.text(it.qtyText, qtdRight, y, { align: 'right' });
    let right = qtdRight - qtyW - 3;
    if (falta) {
      const ft = `falta ${st?.missing ?? 0}`;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(...ALERT);
      pdf.text(ft, right, y, { align: 'right' });
      right -= pdf.getTextWidth(ft) + 3;
      pdf.setFont('helvetica', 'normal');
    }
    pdf.setTextColor(...MUTED);
    fitText(pdf, it.rule, descX, y, right - descX, 8.5);
    pdf.setDrawColor(...FAINT);
    pdf.setLineWidth(0.15);
    pdf.line(M, y + 1.8, W - M, y + 1.8);
    y += 7;
  };

  colHeader();
  const rows = items.filter((i) => !i.warn);
  for (const g of GROUPS) {
    const inGroup = rows.filter((i) => i.group === g.id);
    if (!inGroup.length) continue;
    catRow(g.label);
    inGroup.forEach(itemRow);
  }

  for (const w of items.filter((i) => i.warn)) {
    if (y > 270) novaPagina();
    y += 2;
    pdf.setTextColor(...ALERT);
    fitText(pdf, warnText(w, r), M, y, cw, 8.5);
    y += 5;
  }

  if (y > 250) novaPagina();
  y += 6;
  pdf.setTextColor(...MUTED);
  pdf.setFontSize(8.5);
  pdf.text('Assinalar cada item à medida que é separado no armazém.', M, y);
  y += 14;
  pdf.setDrawColor(...FAINT);
  pdf.setLineWidth(0.2);
  pdf.line(M, y, W - M, y);
  y += 9;
  // Três assinaturas em colunas iguais; "Conferido por" já preenchido quando o projeto foi conferido.
  const colW = cw / 3;
  const sign = (label: string, x: number, value: string | null): void => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(...MUTED);
    pdf.text(label, x, y);
    const lx = x + pdf.getTextWidth(label) + 1.5;
    pdf.setDrawColor(...FAINT);
    pdf.setLineWidth(0.2);
    pdf.line(lx, y + 0.8, x + colW - 4, y + 0.8);
    if (value) {
      pdf.setTextColor(...INK);
      fitText(pdf, value, lx + 1, y - 0.3, x + colW - 5 - lx, 9);
    }
  };
  sign('Preparado por:', M, null);
  // Só se o projeto ainda está Pronto (mesma regra da app: um `checkedBy` antigo não conta).
  sign('Conferido por:', M + colW, projectState(p, items) === 'pronto' ? p.picking.checkedBy : null);
  sign('Carregado por:', M + 2 * colW, null);
  pdfCopyright(pdf, W, H - 14);
}
