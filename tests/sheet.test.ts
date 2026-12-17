import { afterEach, expect, test, vi } from 'vitest';
import { el } from '../src/ui/shared/dom';
import { closeAllSheets, openSheet } from '../src/ui/shared/sheet';

const wait = (ms = 300) => new Promise((r) => setTimeout(r, ms));

function key(target: Element, k: string, shift = false): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true, cancelable: true }));
}

afterEach(() => {
  document.body.replaceChildren();
  document.body.className = '';
});

function setup(onClose = vi.fn()) {
  const opener = el('button', { type: 'button' }, 'Abrir');
  document.body.append(opener);
  opener.focus();
  const a = el('input', { id: 'a' });
  const b = el('input', { id: 'b' });
  const onSave = vi.fn();
  const sheet = openSheet({
    title: 'Teste',
    body: el('div', {}, a, b),
    actions: [
      { label: 'Cancelar', onClick: () => sheet.close() },
      { label: 'Guardar', primary: true, id: 'sv', onClick: onSave },
    ],
    onClose,
  });
  const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
  return { opener, a, b, sheet, dialog, onSave, onClose };
}

test('dialog acessível: role, aria-modal, título e sem style/on*', () => {
  const { dialog } = setup();
  expect(dialog).not.toBeNull();
  expect(dialog.getAttribute('aria-modal')).toBe('true');
  const labelId = dialog.getAttribute('aria-labelledby')!;
  expect(document.getElementById(labelId)!.textContent).toBe('Teste');
  expect(document.body.innerHTML).not.toMatch(/ on\w+=/);
  expect(document.querySelectorAll('.sheet-scrim [style]').length).toBe(0);
  expect(document.body.classList.contains('sheet-open')).toBe(true);
});

test('foco vai para o primeiro controlo do conteúdo', () => {
  const { a } = setup();
  expect(document.activeElement).toBe(a);
});

test('Tab e Shift+Tab circulam dentro da folha', () => {
  const { dialog } = setup();
  const sv = document.getElementById('sv') as HTMLButtonElement;
  const focusables = [...dialog.querySelectorAll<HTMLElement>('button, input')];
  const first = focusables[0]!;
  sv.focus();
  key(sv, 'Tab');
  expect(document.activeElement).toBe(first);
  key(first, 'Tab', true);
  expect(document.activeElement).toBe(sv);
});

test('Esc fecha, chama onClose e devolve o foco a quem abriu', async () => {
  const { opener, a, onClose } = setup();
  key(a, 'Escape');
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(opener);
  await wait();
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(document.body.classList.contains('sheet-open')).toBe(false);
});

test('Esc com o foco no <body> (clique em zona não focável) fecha na mesma', () => {
  const { onClose } = setup();
  (document.activeElement as HTMLElement).blur();
  expect(document.activeElement).toBe(document.body);
  key(document.body, 'Escape');
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('Tab com o foco no <body> volta para dentro da folha', () => {
  const { dialog } = setup();
  (document.activeElement as HTMLElement).blur();
  key(document.body, 'Tab');
  expect(dialog.contains(document.activeElement)).toBe(true);
});

test('#app fica inert enquanto a folha está aberta e volta ao normal ao fechar', () => {
  const app = el('div', { id: 'app' }, el('button', { type: 'button', id: 'behind' }, 'Atrás'));
  document.body.append(app);
  const { a } = setup();
  expect(app.hasAttribute('inert')).toBe(true);
  key(a, 'Escape');
  expect(app.hasAttribute('inert')).toBe(false);
});

test('folhas empilhadas: Esc fecha só a do topo', () => {
  const first = setup();
  const onClose2 = vi.fn();
  openSheet({ title: 'Topo', body: el('input', { id: 'c' }), actions: [], onClose: onClose2 });
  key(document.getElementById('c')!, 'Escape');
  expect(onClose2).toHaveBeenCalledTimes(1);
  expect(first.onClose).not.toHaveBeenCalled();
  key(first.a, 'Escape');
  expect(first.onClose).toHaveBeenCalledTimes(1);
});

test('close() programático não chama onClose; ações chamam onClick', async () => {
  const { sheet, onSave, onClose } = setup();
  (document.getElementById('sv') as HTMLButtonElement).click();
  expect(onSave).toHaveBeenCalledTimes(1);
  sheet.close();
  sheet.close();
  expect(onClose).not.toHaveBeenCalled();
  await wait();
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});

test('clicar no fundo fecha como Esc', () => {
  const { onClose } = setup();
  const scrim = document.querySelector('.sheet-scrim') as HTMLElement;
  scrim.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('foco inicial: sem controlos no conteúdo vai para a ação principal; sem ações vai para o X', () => {
  openSheet({ title: 'Só texto', body: el('p', {}, 'Olá'), actions: [{ label: 'Cancelar', onClick: () => {} }, { label: 'Abrir', primary: true, id: 'go', onClick: () => {} }] });
  expect(document.activeElement).toBe(document.getElementById('go'));
  closeAllSheets();
  openSheet({ title: 'Sem ações', body: el('p', {}, 'Olá'), actions: [] });
  expect((document.activeElement as HTMLElement).getAttribute('aria-label')).toBe('Fechar');
});

test('closeAllSheets fecha todas as folhas (mudança de página) e chama onClose de cada uma', async () => {
  const app = el('div', { id: 'app' });
  document.body.append(app);
  const first = setup();
  const onClose2 = vi.fn();
  openSheet({ title: 'Topo', body: el('input', { id: 'c' }), actions: [], onClose: onClose2 });
  closeAllSheets();
  expect(first.onClose).toHaveBeenCalledTimes(1);
  expect(onClose2).toHaveBeenCalledTimes(1);
  expect(app.hasAttribute('inert')).toBe(false);
  expect(document.body.classList.contains('sheet-open')).toBe(false);
  // Esc depois já não faz nada; uma segunda chamada também não.
  closeAllSheets();
  expect(first.onClose).toHaveBeenCalledTimes(1);
  await wait();
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});
