import { expect, test, vi } from 'vitest';
import { toast } from '../src/ui/shared/toast';

test('toast simples esconde-se sozinho', () => {
  vi.useFakeTimers();
  toast('Resumo copiado');
  const box = document.querySelector('.toast')!;
  expect(box.textContent).toBe('Resumo copiado');
  expect(box.classList.contains('toast--on')).toBe(true);
  expect(box.querySelector('button')).toBeNull();
  vi.advanceTimersByTime(2100);
  expect(box.classList.contains('toast--on')).toBe(false);
  vi.useRealTimers();
});

test('toast fixo com ação: botão sem handler inline, fica até clicar', () => {
  vi.useFakeTimers();
  const onClick = vi.fn();
  toast('Nova versão disponível', 0, { label: 'Atualizar', onClick });
  const box = document.querySelector('.toast')!;
  vi.advanceTimersByTime(60000);
  expect(box.classList.contains('toast--on')).toBe(true);
  expect(box.classList.contains('toast--action')).toBe(true);
  const btn = box.querySelector<HTMLButtonElement>('button.toast__action')!;
  expect(btn.textContent).toBe('Atualizar');
  expect(box.innerHTML).not.toMatch(/ on\w+=/);
  btn.click();
  expect(onClick).toHaveBeenCalledOnce();
  expect(box.classList.contains('toast--on')).toBe(false);
  vi.useRealTimers();
});
