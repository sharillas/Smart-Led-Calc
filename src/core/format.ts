/** Número com vírgula decimal e sem separador de milhares. */
export function fmt(n: number, d = 1): string {
  return n.toFixed(d).replace('.', ',');
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
