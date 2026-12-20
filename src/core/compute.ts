import { brandById, controllerById, defaultController } from '../data/catalog';
import { assembleResult, screenStructure } from './assemble';
import { circuitSizes, circuitTiles } from './circuits';
import { computeLayout } from './layout-compute';
import { ratioInfo } from './ratio';
import { tilesFor } from './tiles';
import { assertScreens } from './validate';
import type { Brand, Catalog, ProjectInput, ProjectResult, RatioInfo, ScreenResult } from './types';

function screenResult(wM: number, hM: number, brand: Brand, c: Catalog): ScreenResult {
  const rules = c.rules;
  const t = tilesFor(wM, hM, c.tile);
  // Circuitos verticais (sempre): colunas inteiras até ao limite por porta.
  const perCircuit = Math.min(circuitTiles(t.th, rules.tilesPerPortCap), t.tt);
  const sizes = circuitSizes(t.tt, perCircuit);
  const st = screenStructure(t.tw, hM, rules);
  return {
    wM,
    hM,
    ...t,
    perCircuit,
    circuitSizes: sizes,
    circuits: sizes.length,
    stacks: st.stacks,
    frames: st.frames,
    garras: st.garras,
    caixas: Math.ceil(t.tt / brand.perBox),
    pesosCount: st.pesosCount,
  };
}

/** Motor de cálculo do projeto (ecrãs + marca + controladora). Medidas já arredondadas a 0,5 m (ver `normalizeProjectInput`).
 *
 * Com `p.layout`, delega em `computeLayout` e `p.screens` é ignorado (os ecrãs são derivados do layout;
 * não passa por `assertScreens`).
 */
export function compute(p: ProjectInput, c: Catalog): ProjectResult {
  if (p.layout) return computeLayout({ ...p, layout: p.layout }, c);
  assertScreens(p.screens);
  const brand = brandById(c, p.brandId);
  const ctrl = controllerById(c, p.controllerId);
  const screens = p.screens.map((s) => screenResult(s.wM, s.hM, brand, c));
  // `legacyRouting` (só para revalidar o picking): regra de redundância da 2.1.2 (backup sempre em unidade própria).
  return assembleResult(p, screens, brand, ctrl, c, p.legacyRouting ? { newRule: false } : undefined);
}

/** Calculator: um ecrã, controladora por omissão, no chão, sem redundância. */
export function computeScreen(
  wM: number,
  hM: number,
  brandId: string,
  c: Catalog,
): ProjectResult & { ratio: RatioInfo } {
  const r = compute(
    {
      brandId,
      controllerId: defaultController(c).id,
      mount: 'chao',
      redundancy: 'none',
      gapM: 0.5,
      screens: [{ wM, hM }],
    },
    c,
  );
  return { ...r, ratio: ratioInfo(wM, hM, c.rules) };
}
