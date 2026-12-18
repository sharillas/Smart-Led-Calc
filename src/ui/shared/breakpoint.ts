import { hasOpenSheets, whenSheetsClosed } from './sheet';

/** O que usamos de um `MediaQueryList` (injetável nos testes). */
export type MqLike = {
  readonly matches: boolean;
  addEventListener?(type: 'change', cb: () => void): void;
  removeEventListener?(type: 'change', cb: () => void): void;
  /** Safari < 14: só tem `addListener` / `removeListener`. */
  addListener?(cb: () => void): void;
  removeListener?(cb: () => void): void;
};

/**
 * Chama `onSwitch(wide)` quando o breakpoint muda. Com uma folha aberta (Editar, Conferir…) a troca de
 * layout espera que a folha feche: a página por baixo não é destruída e o que se está a editar não se perde.
 * Devolve a função que desliga o observador.
 */
export function watchBreakpoint(mq: MqLike, onSwitch: (wide: boolean) => void): () => void {
  let applied = mq.matches;
  let waiting = false;
  let alive = true;

  const apply = (): void => {
    waiting = false;
    if (!alive || mq.matches === applied) return;
    applied = mq.matches;
    onSwitch(applied);
  };
  const onChange = (): void => {
    if (!hasOpenSheets()) {
      apply();
      return;
    }
    if (waiting) return;
    waiting = true;
    whenSheetsClosed(apply);
  };
  if (mq.addEventListener) mq.addEventListener('change', onChange);
  else mq.addListener?.(onChange);
  return () => {
    alive = false;
    if (mq.removeEventListener) mq.removeEventListener('change', onChange);
    else mq.removeListener?.(onChange);
  };
}
