import { describe, expect, it } from 'vitest';
import { fmt, fmtInt, plural } from '../src/ui/shared/format';

describe('ui/shared/format', () => {
  it('fmt usa virgula decimal', () => {
    expect(fmt(54.78)).toBe('54,8');
    expect(fmt(12, 0)).toBe('12');
  });

  it('fmtInt separa milhares com espaco normal', () => {
    expect(fmtInt(1920)).toBe('1' + String.fromCharCode(32) + '920');
    expect(fmtInt(1920)).not.toContain(String.fromCharCode(160));
    expect(fmtInt(500)).toBe('500');
    expect(fmtInt(1234567)).toBe('1 234 567');
  });

  it('plural concorda em numero', () => {
    expect(plural(1, 'tile', 'tiles')).toBe('1 tile');
    expect(plural(2, 'tile', 'tiles')).toBe('2 tiles');
  });
});
