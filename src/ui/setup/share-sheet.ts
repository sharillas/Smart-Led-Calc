import type { Project } from '../../storage/projects';
import { encodeShareLink, LINK_LIMIT, ledcalcFileName, toLedcalc } from '../../storage/share';
import { shareSummary } from '../calculator/share';
import { el, svg } from '../shared/dom';
import { fmtInt } from '../shared/format';
import { qrDataUrl } from '../shared/qr';
import { shareBaseUrl } from '../shared/origin';
import { openSheet } from '../shared/sheet';
import { toast } from '../shared/toast';

export type ShareSheetDeps = {
  /** Base do link (por omissão `shareBaseUrl()`; na beta inclui `/beta/`). */
  baseUrl?: string;
  nav?: Pick<Navigator, 'share' | 'clipboard'>;
};

export const TOO_LONG = 'Link demasiado grande — use o ficheiro .ledcalc';

function icon(d: string): SVGElement {
  return svg(
    'svg',
    { 'aria-hidden': 'true', class: 'icon sh-opt__icon', width: '22', height: '22', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    svg('path', { d }),
  );
}

const LINK = 'M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1';
const QR = 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2';
const FILE = 'M12 4v11M7 10l5 5 5-5M5 20h14';

/** Descarrega o `.ledcalc` (mesmo mecanismo do PDF: `<a download>`; o URL do blob é revogado a seguir). */
export function downloadLedcalc(p: Project): void {
  const url = URL.createObjectURL(toLedcalc(p));
  const a = el('a', { href: url, download: ledcalcFileName(p), class: 'sh-dl' });
  document.body.append(a);
  a.click();
  a.remove();
  // Dá tempo ao browser de começar o download antes de libertar o blob.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Folha "Partilhar projeto": copiar link, mostrar QR e guardar `.ledcalc`. */
export function openShareSheet(p: Project, deps: ShareSheetDeps = {}): { ready: Promise<void> } {
  const baseUrl = deps.baseUrl ?? shareBaseUrl();
  const nav = deps.nav ?? navigator;
  const link = encodeShareLink(p, baseUrl);
  const warnSlot = el('div', { class: 'sh-warnslot', 'aria-live': 'polite' });
  const qrSlot = el('div', { class: 'sh-qr' });
  qrSlot.hidden = true;

  const opt = (id: string, d: string, title: string, hint: string, onClick: () => void): HTMLButtonElement =>
    el(
      'button',
      { type: 'button', class: 'sh-opt', id, onClick },
      icon(d),
      el('span', { class: 'sh-opt__txt' }, el('span', { class: 'sh-opt__title' }, title), el('span', { class: 'sh-opt__hint' }, hint)),
    );

  const body = el(
    'div',
    { class: 'sh' },
    warnSlot,
    opt('sh-copy', LINK, 'Copiar link', 'Para enviar por mensagem ou email', () => void onCopy()),
    opt('sh-qr', QR, 'Mostrar QR', 'Para abrir noutro telemóvel', () => void onQr()),
    opt('sh-file', FILE, 'Guardar .ledcalc', 'Ficheiro com a lista e o que já está separado', () => downloadLedcalc(p)),
    qrSlot,
  );

  const sheet = openSheet({ title: 'Partilhar projeto', body, actions: [{ label: 'Fechar', id: 'sh-close', onClick: () => sheet.close() }] });

  async function onCopy(): Promise<void> {
    let enc: Awaited<typeof link>;
    try {
      enc = await link;
    } catch {
      toast('Não foi possível criar o link');
      return;
    }
    // Review Focus 2: nunca truncar nem copiar um link acima do limite.
    if (!enc.ok) {
      toast(TOO_LONG);
      return;
    }
    const r = await shareSummary(enc.url, nav);
    if (r === 'copied') toast('Link copiado');
    else if (r === 'failed') toast('Não foi possível copiar o link');
  }

  async function onQr(): Promise<void> {
    let enc: Awaited<typeof link>;
    try {
      enc = await link;
    } catch {
      toast('Não foi possível criar o link');
      return;
    }
    if (!enc.ok) {
      toast(TOO_LONG);
      return;
    }
    if (qrSlot.querySelector('img')) return;
    try {
      const src = await qrDataUrl(enc.url);
      qrSlot.replaceChildren(
        el('img', { class: 'sh-qr__img', src, alt: 'QR do link', width: '256', height: '256' }),
        el('p', { class: 'sh-qr__hint' }, 'Aponta a câmara do outro telemóvel para este código.'),
      );
      qrSlot.hidden = false;
      qrSlot.scrollIntoView?.({ block: 'nearest' });
    } catch {
      toast('Não foi possível criar o QR');
    }
  }

  const ready = link.then(
    (enc) => {
      if (enc.ok) return;
      warnSlot.replaceChildren(
        el(
          'p',
          { class: 'sh-warn', role: 'note' },
          `Este projeto é grande demais para link (${fmtInt(enc.length)} caracteres, limite de ${fmtInt(LINK_LIMIT)}). Use o ficheiro .ledcalc.`,
        ),
      );
    },
    () => undefined,
  );
  return { ready };
}
