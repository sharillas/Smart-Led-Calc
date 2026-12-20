import { compute } from '../core/compute';
import { pickingItems } from '../core/picking';
import type { Catalog, PickingItem, ProjectInput, ProjectResult } from '../core/types';
import { getCatalog } from '../data/catalog';
import type { Project } from './projects';

/** Única forma de montar o `ProjectInput` de um projeto: com `layout` o cálculo usa a mesa do Draw. */
export function projectInput(p: Project): ProjectInput {
  return {
    screens: p.screens,
    brandId: p.brandId,
    // Decisão (2.2): a controladora e a redundância escolhidas no Draw (`layout.controllerId`/`layout.redundancy`)
    // têm precedência sobre `project.controllerId`/`project.redundancy` (a Cablagem é onde o dono as escolhe);
    // uma controladora do layout que o catálogo não conhece é ignorada.
    controllerId: getCatalog().controllers.some((k) => k.id === p.layout?.controllerId) ? (p.layout?.controllerId as string) : p.controllerId,
    redundancy: p.layout?.redundancy ?? p.redundancy,
    mount: p.mount,
    gapM: p.gapM,
    layout: p.layout ?? undefined,
  };
}

export function projectResult(p: Project, c: Catalog = getCatalog()): ProjectResult {
  return compute(projectInput(p), c);
}

export function projectItems(p: Project, c: Catalog = getCatalog()): PickingItem[] {
  return pickingItems(projectResult(p, c), c);
}
