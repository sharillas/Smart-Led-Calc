import { expect, test } from 'vitest';
import type { Layout } from '../src/core/types';
import { newProject } from '../src/storage/projects';
import { projectInput, projectItems, projectResult } from '../src/storage/project-input';

const rect = (r0: number, r1: number, c0: number, c1: number) => {
  const out: number[] = [];
  for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) out.push(r * 24 + c);
  return out;
};
// L do artboard: 3x12 em cima + perna 6x4 = 60 tiles
const LSHAPE = [...rect(2, 5, 2, 14), ...rect(5, 11, 2, 6)];
const lay = (): Layout => ({ cols: 24, rows: 12, cells: LSHAPE, maxPort: 16, pack: 'h' });

test('projectInput inclui layout e screens', () => {
  const p = newProject({ screens: [{ wM: 6, hM: 4.5 }], layout: lay() });
  const i = projectInput(p);
  expect(i.layout).toEqual(lay());
  expect(i.screens).toEqual([{ wM: 6, hM: 4.5 }]);
  expect(i.brandId).toBe(p.brandId);
});

test('projectInput sem layout dá layout undefined', () => {
  expect(projectInput(newProject({ screens: [{ wM: 2, hM: 2 }] })).layout).toBeUndefined();
});

test('projectResult de um projeto em L conta os tiles reais (60, não a caixa 108)', () => {
  const p = newProject({ screens: [{ wM: 6, hM: 4.5 }], layout: lay() });
  expect(projectResult(p).tt).toBe(60);
});

test('projectItems usa o caminho do layout', () => {
  const full = newProject({ screens: [{ wM: 6, hM: 4.5 }] });
  const l = newProject({ screens: [{ wM: 6, hM: 4.5 }], layout: lay() });
  expect(projectItems(l)).not.toEqual(projectItems(full));
  expect(projectItems(l).length).toBeGreaterThan(0);
});

test('projectInput: controllerId e redundancy do layout têm precedência sobre os do projeto', () => {
  const p = newProject({ screens: [{ wM: 6, hM: 4.5 }], layout: { ...lay(), controllerId: 'r5', redundancy: 'ports' } });
  const i = projectInput(p);
  expect(i.controllerId).toBe('r5');
  expect(i.redundancy).toBe('ports');
  expect(projectResult(p).controller.ctrl.id).toBe('r5');
  const q = newProject({ screens: [{ wM: 6, hM: 4.5 }], layout: lay() });
  expect(projectInput(q).controllerId).toBe(q.controllerId);
  expect(projectInput(q).redundancy).toBe(q.redundancy);
});
