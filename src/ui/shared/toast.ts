import { cls, el } from './dom';

export type ToastAction = { label: string; onClick: () => void };

let box: HTMLDivElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * Mostra uma mensagem curta em baixo. `ms = 0` deixa-a fixa (até outra a substituir).
 * `action` acrescenta um botão (ex.: "Atualizar"); o listener vem do `el`, sem handlers inline.
 */
export function toast(msg: string, ms = 2000, action?: ToastAction): void {
  if (!box) {
    box = el('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
  }
  // Volta a ligar-se se alguém limpou o <body> (ex.: entre testes).
  if (!box.isConnected) document.body.append(box);
  const current = box;
  const children: (Node | string)[] = [el('span', { class: 'toast__msg' }, msg)];
  if (action) {
    children.push(
      el(
        'button',
        {
          type: 'button',
          class: 'toast__action',
          onClick: () => {
            current.classList.remove('toast--on');
            action.onClick();
          },
        },
        action.label,
      ),
    );
  }
  current.replaceChildren(...children);
  cls(current, 'toast--action', Boolean(action));
  current.classList.add('toast--on');
  clearTimeout(timer);
  timer = ms > 0 ? setTimeout(() => current.classList.remove('toast--on'), ms) : undefined;
}
