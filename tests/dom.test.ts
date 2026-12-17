import { describe, expect, it, vi } from 'vitest';
import { cls, el, text } from '../src/ui/shared/dom';

describe('ui/shared/dom', () => {
  it('el liga onClick, classe e texto', () => {
    const spy = vi.fn();
    const node = el('button', { class: 'x', onClick: spy }, 'ok');
    node.click();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(node.className).toBe('x');
    expect(node.textContent).toBe('ok');
  });

  it('nao escreve atributos on* nem style', () => {
    const node = el('button', { class: 'x', onClick: () => {}, onInput: () => {} }, 'ok');
    expect(node.outerHTML).not.toMatch(/ on\w+=| style=/);
  });

  it('booleanos: true vira atributo vazio, false e ignorado', () => {
    const node = el('button', { disabled: true, hidden: false });
    expect(node.getAttribute('disabled')).toBe('');
    expect(node.hasAttribute('hidden')).toBe(false);
  });

  it('aceita nos filhos e aria/data', () => {
    const child = el('span', {}, 'a');
    const node = el('div', { 'aria-label': 'l', 'data-k': '1' }, child, 'b');
    expect(node.getAttribute('aria-label')).toBe('l');
    expect(node.dataset.k).toBe('1');
    expect(node.textContent).toBe('ab');
  });

  it('text e cls', () => {
    expect(text('z').nodeValue).toBe('z');
    const d = el('div');
    cls(d, 'on', true);
    expect(d.classList.contains('on')).toBe(true);
    cls(d, 'on', false);
    expect(d.classList.contains('on')).toBe(false);
  });
});
