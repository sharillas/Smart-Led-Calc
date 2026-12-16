/** Tiles por circuito (regra signalChainTiles da v1.6.0): colunas inteiras de altura `th` até `cap` tiles. */
export function circuitTiles(th: number, cap: number): number {
  let cols = Math.floor(cap / th);
  if (cols < 2 && th >= 9) cols = 2;
  if (cols < 1) cols = 1;
  return cols * th;
}

/** Divide `tt` tiles em circuitos de `perCircuit`; o último leva o resto. */
export function circuitSizes(tt: number, perCircuit: number): number[] {
  const n = Math.ceil(tt / perCircuit);
  const sizes: number[] = [];
  for (let i = 0; i < n; i++) sizes.push(i < n - 1 ? perCircuit : tt - perCircuit * (n - 1));
  return sizes;
}
