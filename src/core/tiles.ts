import type { Catalog } from './types';

/** Metros → tiles de 0,5 m. Arredonda ao milímetro antes do ceil para evitar erros de vírgula flutuante. */
export function metersToTiles(m: number): number {
  return Math.max(1, Math.ceil(Math.round(m * 1000) / 500));
}

export function tilesFor(wM: number, hM: number, tile: Catalog['tile']) {
  const tw = metersToTiles(wM);
  const th = metersToTiles(hM);
  const tt = tw * th;
  return {
    tw,
    th,
    tt,
    pxW: tw * tile.pxPerTile,
    pxH: th * tile.pxPerTile,
    areaM2: wM * hM,
    weightKg: tt * tile.weightKg,
  };
}
