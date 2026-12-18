import type { Pack, ProjectResult } from './types';

export type PixelMap = {
  pack: Pack;
  wTiles: number;
  hTiles: number;
  wPx: number;
  hPx: number;
  screens: { name: string; x: number; y: number; w: number; h: number; cols: number; rows: number; mask: boolean[]; tt: number }[];
};

/**
 * Pixel map empacotado: ecrãs encostados pela ordem `E1…`, lado a lado (`h`) ou empilhados (`v`),
 * cada um com a caixa envolvente em tiles e a máscara real (células vazias ficam vazias).
 */
export function pixelMap(r: ProjectResult, pack: Pack, pxPerTile = 192): PixelMap {
  let off = 0;
  const screens = r.screens.map((s, i) => {
    const x = pack === 'h' ? off : 0;
    const y = pack === 'v' ? off : 0;
    off += pack === 'h' ? s.tw : s.th;
    return {
      name: `E${i + 1}`,
      x: x * pxPerTile,
      y: y * pxPerTile,
      w: s.tw * pxPerTile,
      h: s.th * pxPerTile,
      cols: s.tw,
      rows: s.th,
      mask: s.cells ? [...s.cells] : new Array<boolean>(s.tw * s.th).fill(true),
      tt: s.tt,
    };
  });
  const sumW = r.screens.reduce((a, s) => a + s.tw, 0);
  const sumH = r.screens.reduce((a, s) => a + s.th, 0);
  const maxW = r.screens.reduce((a, s) => Math.max(a, s.tw), 0);
  const maxH = r.screens.reduce((a, s) => Math.max(a, s.th), 0);
  const wTiles = pack === 'h' ? sumW : maxW;
  const hTiles = pack === 'h' ? maxH : sumH;
  return { pack, wTiles, hTiles, wPx: wTiles * pxPerTile, hPx: hTiles * pxPerTile, screens };
}

/** Texto para o media server: cabeçalho com o canvas e uma linha por ecrã. */
export function pixelMapText(pm: PixelMap): string {
  const head = `Smart Led Calc · pixel map (${pm.pack === 'h' ? 'Horizontal' : 'Vertical'}) · canvas ${pm.wPx} × ${pm.hPx} px`;
  const lines = pm.screens.map(
    (s) => `${s.name} · x ${s.x} · y ${s.y} · ${s.w} × ${s.h} px · ${s.cols} × ${s.rows} tiles · ${s.tt} tiles`,
  );
  return [head, ...lines].join('\n');
}
