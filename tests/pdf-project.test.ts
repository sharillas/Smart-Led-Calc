// @vitest-environment node
import 'fake-indexeddb/auto';
import { jsPDF } from 'jspdf';
import { expect, test } from 'vitest';
import { compute } from '../src/core/compute';
import { pickingItems } from '../src/core/picking';
import { getCatalog } from '../src/data/catalog';
import { drawPickingListPdf } from '../src/pdf/list';
import { drawPlanMultiPdf } from '../src/pdf/plan-multi';
import { buildProjectPdf, projectPdfFileName } from '../src/pdf/project';
import { drawSignalPowerPdf } from '../src/pdf/signal-power';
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
  expect(t).toContain('Rui');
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
