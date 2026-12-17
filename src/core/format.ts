/** Número com vírgula decimal e sem separador de milhares. */
export function fmt(n: number, d = 1): string {
  return n.toFixed(d).replace('.', ',');
}

/** Inteiro com milhares separados por espaço: 1040 -> "1 040" (igual a `fmtInt` da UI). */
export function fmtInt(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
