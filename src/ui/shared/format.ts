export { fmt, plural } from '../../core/format';

/** Inteiro com milhares separados por um espaco normal: 1920 -> "1 920". */
export function fmtInt(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
