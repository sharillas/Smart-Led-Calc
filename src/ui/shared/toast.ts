import { el } from './dom';

let box: HTMLDivElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

export function toast(msg: string, ms = 2000): void {
  if (!box) {
    box = el('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(box);
  }
  box.textContent = msg;
  box.classList.add('toast--on');
  clearTimeout(timer);
  const current = box;
  timer = setTimeout(() => current.classList.remove('toast--on'), ms);
}
