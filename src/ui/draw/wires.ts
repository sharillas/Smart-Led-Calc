import type { LayoutScreen } from '../../core/layout';
import type { ProjectResult } from '../../core/types';
import { svg } from '../shared/dom';

/** Cores de porta (`.c-0…c-7` em draw.css). */
const PAL_N = 8;
/** Cada seta começa e acaba a esta distância (em células) do centro do tile. */
export const WIRE_SHORTEN = 0.3;
/**
 * Comprimento e largura da cabeça da seta, em células (1 célula = 18 px a `s = 1`): 0,38 × 18 ≈ 6,8 px a 1×.
 * Entre dois tiles vizinhos a seta mede 1 − 2 × 0,3 = 0,4 células, quase toda cabeça: um chevron sobre a fronteira.
 */
export const WIRE_HEAD = 0.38;
/** Tamanho mínimo da cabeça no ecrã (px CSS) em zoom pequeno, e o teto em células. */
export const WIRE_HEAD_MIN_PX = 7.5;
export const WIRE_HEAD_MAX = 0.6;
/** Lado da célula a `s = 1` (= `CELL` da mesa). */
const CELL_PX = 18;

const r2 = (n: number): string => String(Math.round(n * 100) / 100);

/**
 * Camada SVG das setas da vista Sinal (sobre a grelha, com o mesmo transform; `pointer-events: none`).
 * `viewBox 0 0 24 12`: uma unidade = uma célula da mesa. Um `path` por par de tiles consecutivos de cada circuito,
 * do centro ao centro encurtado `WIRE_SHORTEN` de cada lado, com `marker-end` na cor da porta (`c-k`, `k = g % 8`).
 */
/** Contador de instâncias: os ids dos marcadores são globais no documento, por isso cada camada tem o seu prefixo. */
let instances = 0;

export function createWires() {
  const uid = instances++;
  const markerId = (k: number): string => (uid === 0 ? `dw-arrow-${k}` : `dw-arrow-${uid}-${k}`);
  const markers = Array.from({ length: PAL_N }, (_, k) =>
    svg(
      'marker',
      {
        id: markerId(k),
        class: `dw-wires__head c-${k}`,
        viewBox: '0 0 10 10',
        refX: '10',
        refY: '5',
        markerUnits: 'userSpaceOnUse',
        markerWidth: String(WIRE_HEAD),
        markerHeight: String(WIRE_HEAD),
        orient: 'auto',
      },
      svg('path', { d: 'M0 0L10 5L0 10z' }),
    ),
  );
  const layer = svg('g', { class: 'dw-wires__g' });
  const node = svg(
    'svg',
    { class: 'dw-wires', viewBox: '0 0 24 12', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' },
    svg('defs', {}, ...markers),
    layer,
  ) as SVGSVGElement;

  /** Desenha as setas de todas as portas main (as backups repetem o circuito da main: sem setas próprias). */
  function render(r: ProjectResult, boxes: LayoutScreen[], _unitsMain: number): void {
    const P = Math.max(1, r.controller.ctrl.ports);
    const paths: SVGElement[] = [];
    for (const p of r.ports) {
      if (p.backupOf !== undefined || !p.path) continue;
      const box = boxes[p.screen];
      if (!box) continue;
      const k = (p.unit * P + p.port) % PAL_N;
      for (let t = 1; t < p.path.length; t++) {
        const a = p.path[t - 1];
        const b = p.path[t];
        if (!a || !b) continue;
        const ax = box.minCol + a.col + 0.5;
        const ay = box.minRow + a.row + 0.5;
        const bx = box.minCol + b.col + 0.5;
        const by = box.minRow + b.row + 0.5;
        const len = Math.hypot(bx - ax, by - ay);
        if (len <= 2 * WIRE_SHORTEN) continue;
        const ux = (bx - ax) / len;
        const uy = (by - ay) / len;
        paths.push(
          svg('path', {
            class: `dw-wire c-${k}`,
            d: `M${r2(ax + ux * WIRE_SHORTEN)} ${r2(ay + uy * WIRE_SHORTEN)}L${r2(bx - ux * WIRE_SHORTEN)} ${r2(by - uy * WIRE_SHORTEN)}`,
            'marker-end': `url(#${markerId(k)})`,
          }),
        );
      }
    }
    layer.replaceChildren(...paths);
  }

  /** Sem setas (vistas Plano e Power). */
  function clear(): void {
    layer.replaceChildren();
  }

  /**
   * Escala atual da mesa (`View.s`): a cabeça nunca fica abaixo de `WIRE_HEAD_MIN_PX` no ecrã (mesa inteira num
   * telemóvel, `s ≈ 0,8`), nem acima de `WIRE_HEAD_MAX` células.
   */
  let head = WIRE_HEAD;
  function setScale(s: number): void {
    if (!(s > 0)) return;
    const h = Math.round(Math.min(WIRE_HEAD_MAX, Math.max(WIRE_HEAD, WIRE_HEAD_MIN_PX / (CELL_PX * s))) * 1000) / 1000;
    if (h === head) return;
    head = h;
    for (const m of markers) {
      m.setAttribute('markerWidth', String(h));
      m.setAttribute('markerHeight', String(h));
    }
  }

  return { node, render, clear, setScale };
}
