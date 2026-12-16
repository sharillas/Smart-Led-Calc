import type { computeScreen } from '../../core/compute';
import { fmt, fmtInt } from '../shared/format';
import { getCatalog } from '../../data/catalog';

type Result = ReturnType<typeof computeScreen>;

export function summaryText(r: Result): string {
  const sc = r.screens[0];
  if (!sc) return '';
  const wM = sc.tw * 0.5;
  const hM = sc.th * 0.5;
  const ratio =
    r.ratio.mode === 'custom'
      ? `mais perto de ${r.ratio.nearest === '169' ? '16:9' : '4:3'} (${fmt(r.ratio.exactWidthM, 1)} × ${fmt(hM, 1)} m)`
      : `${r.ratio.mode === '169' ? '16:9' : '4:3'} exato`;
  const stock = r.stock.ok
    ? `stock ${r.stock.brand.stock} ✓`
    : `faltam ${fmtInt(r.stock.missing)} ${r.stock.missing === 1 ? 'tile' : 'tiles'}`;
  const n = r.circuits.length;
  return [
    'Smart Led Calc — ecrã LED',
    `Medidas: ${fmt(wM, 1)} × ${fmt(hM, 1)} m (${fmt(sc.areaM2, 1)} m²) · ${ratio}`,
    `Tiles: ${r.tt} (${sc.tw} × ${sc.th}) · Resolução: ${fmtInt(sc.pxW)} × ${fmtInt(sc.pxH)} px`,
    `Marca: ${r.stock.brand.name} · ${stock}`,
    `Peso: ${fmtInt(r.weightKg)} kg · Potência: ${fmt(r.electrical.watts / 1000, 1)} kW · ${fmt(r.electrical.totalA, 1)} A total · ${fmt(r.electrical.maxPhaseA, 1)} A por fase`,
    `Energia: ${r.plug.label} · ${n} ${n === 1 ? 'circuito' : 'circuitos'} · ${getCatalog().rules.voltage} V`,
    `Controladora: ${r.controller.unitsNeeded}× ${r.controller.ctrl.name}`,
  ].join('\n');
}

export async function shareSummary(
  text: string,
  nav: Pick<Navigator, 'share' | 'clipboard'> = navigator,
): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (typeof nav.share === 'function') {
    try {
      await nav.share({ text });
      return 'shared';
    } catch (e) {
      // O utilizador fechou a folha de partilha: não copiar nada nem mostrar aviso.
      if ((e as { name?: unknown } | null)?.name === 'AbortError') return 'cancelled';
      /* indisponível ou recusado: tenta a área de transferência */
    }
  }
  if (nav.clipboard?.writeText) {
    try {
      await nav.clipboard.writeText(text);
      return 'copied';
    } catch {
      /* falhou */
    }
  }
  return 'failed';
}
