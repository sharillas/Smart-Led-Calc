// @vitest-environment node
import { jsPDF } from 'jspdf';
import { expect, test } from 'vitest';
import { computeScreen } from '../src/core/compute';
import { getCatalog } from '../src/data/catalog';
import { drawPlanPdf, planFileName } from '../src/pdf/plan';

const catalog = getCatalog();
const noLogos = { redondo: null, banner: null };

function newPdf(): jsPDF {
  return new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
}

test('plano 5×3 Reto: uma página A4 com conteúdo', () => {
  const pdf = newPdf();
  drawPlanPdf(pdf, computeScreen(5, 3, 'reto', catalog), 'Teste', noLogos);
  const out = pdf.output('arraybuffer');
  expect(out.byteLength).toBeGreaterThan(2000);
  expect(pdf.getNumberOfPages()).toBe(1);
});

test('plano 0,5×0,5 Unilumin sem logos não lança', () => {
  const pdf = newPdf();
  expect(() => drawPlanPdf(pdf, computeScreen(0.5, 0.5, 'uni', catalog), '(sem nome)', noLogos)).not.toThrow();
  expect(pdf.getNumberOfPages()).toBe(1);
});

test('nome do ficheiro: slug sem acentos, ou sem-nome', () => {
  expect(planFileName('Concerto São João 2027')).toBe('Smart-Led-Calc_Plano_concerto-sao-joao-2027.pdf');
  expect(planFileName('(sem nome)')).toBe('Smart-Led-Calc_Plano_sem-nome.pdf');
  expect(planFileName('   ')).toBe('Smart-Led-Calc_Plano_sem-nome.pdf');
});
