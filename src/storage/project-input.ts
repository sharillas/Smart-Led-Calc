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
    controllerId: p.controllerId,
    redundancy: p.redundancy,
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
