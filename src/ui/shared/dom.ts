export type Attr = string | boolean | ((e: Event) => void);

/** Cria um elemento. Chaves `onXxx` viram listeners; nunca escreve `style` nem `on*` no HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, Attr> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (typeof value === 'function') {
      if (/^on[A-Z]/.test(key)) node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (/^on/i.test(key) || key === 'style') {
      continue;
    } else if (value === true) {
      node.setAttribute(key, '');
    } else if (value !== false) {
      node.setAttribute(key, value);
    }
  }
  for (const child of children) node.append(child);
  return node;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Cria um elemento SVG (so atributos, nunca style). */
export function svg(tag: string, attrs: Record<string, string> = {}, ...children: Element[]): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  for (const child of children) node.append(child);
  return node;
}

export function text(s: string): Text {
  return document.createTextNode(s);
}

export function cls(elm: Element, name: string, on: boolean): void {
  elm.classList.toggle(name, on);
}
