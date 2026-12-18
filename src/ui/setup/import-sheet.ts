import { getCatalog } from '../../data/catalog';
import type { Project } from '../../storage/projects';
import { decodeShareLink, fromLedcalc, upsertImported } from '../../storage/share';
import { el } from '../shared/dom';
import { emitProjectImported } from '../shared/events';
import { canScanQr, scanQr } from '../shared/qr';
import { openSheet } from '../shared/sheet';
import { toast } from '../shared/toast';

const UNSUPPORTED = 'Versão de projeto não suportada';

/** Grava o projeto importado, avisa e abre-o. */
async function finish(incoming: Project): Promise<void> {
  // `upsertImported` valida e revalida o picking antes de gravar (uma só escrita).
  const { project, action, warnings } = await upsertImported(incoming);
  // Se o projeto já está aberto (painel largo, mesmo `#setup/<id>`), o painel recarrega-o do IndexedDB.
  emitProjectImported(project.id);
  if (warnings.includes('marca')) {
    // Marca que este catálogo não conhece: o aviso substitui o toast de sucesso (mostra a marca usada).
    const brand = getCatalog().brands.find((b) => b.id === project.brandId);
    toast(`Marca desconhecida — usada ${brand?.name ?? project.brandId}`, 4000);
  } else toast(action === 'created' ? 'Projeto importado' : 'Projeto atualizado');
  window.location.hash = '#setup/' + project.id;
}

async function importWith(parse: () => Project | Promise<Project>, invalid: string): Promise<boolean> {
  let incoming: Project;
  try {
    incoming = await parse();
  } catch (e) {
    toast(e instanceof Error && e.message === UNSUPPORTED ? UNSUPPORTED : invalid);
    return false;
  }
  try {
    await finish(incoming);
    return true;
  } catch {
    toast('Não foi possível importar o projeto');
    return false;
  }
}

/** Texto de um `.ledcalc`; `true` se importou (e navegou para o projeto). */
export function importLedcalcText(text: string): Promise<boolean> {
  return importWith(() => fromLedcalc(text), 'Ficheiro inválido');
}

/** Link colado (URL, `#p=…` ou payload); `true` se importou. */
export function importLinkText(text: string): Promise<boolean> {
  return importWith(() => decodeShareLink(text.trim()), 'Link inválido');
}

type Tab = { id: string; label: string; panel: HTMLElement; ready(): boolean; run(): Promise<boolean> };

export type ImportDeps = {
  /** Mostrar "Ler QR" (por omissão: só com `BarcodeDetector` e câmara). */
  qr?: boolean;
  scan?: typeof scanQr;
};

/** Folha "Importar projeto": separadores Ficheiro, Colar link e (se houver leitor nativo) Ler QR. */
export function openImport(deps: ImportDeps = {}): Promise<void> {
  return new Promise((resolve) => {
    let busy = false;

    const file = el('input', { id: 'imp-file', class: 'imp-file', type: 'file', accept: '.ledcalc,application/json' });
    const fileName = el('p', { class: 'imp-hint', 'aria-live': 'polite' }, 'Escolhe o ficheiro .ledcalc que recebeste.');
    const fileTab: Tab = {
      id: 'file',
      label: 'Ficheiro',
      panel: el('div', { class: 'fld' }, el('label', { class: 'label', for: 'imp-file' }, 'Ficheiro do projeto'), file, fileName),
      ready: () => !!file.files?.length,
      run: async () => {
        const f = file.files?.[0];
        if (!f) return false;
        let text: string;
        try {
          text = await f.text();
        } catch {
          toast('Ficheiro inválido');
          return false;
        }
        return importLedcalcText(text);
      },
    };

    const link = el('textarea', { id: 'imp-link', class: 'inp imp-link', rows: '4', spellcheck: 'false', autocomplete: 'off', placeholder: 'https://led.smartvideo.tech/#p=…' });
    const linkTab: Tab = {
      id: 'link',
      label: 'Colar link',
      panel: el('div', { class: 'fld' }, el('label', { class: 'label', for: 'imp-link' }, 'Link do projeto'), link, el('p', { class: 'imp-hint' }, 'Cola aqui o link que o comercial te enviou.')),
      ready: () => link.value.trim() !== '',
      run: () => importLinkText(link.value),
    };

    // "Ler QR": só com leitor nativo (BarcodeDetector) e câmara; o resultado segue o mesmo caminho do link colado.
    const qrOn = deps.qr ?? canScanQr();
    const scan = deps.scan ?? scanQr;
    let scanner: { stop(): void } | null = null;
    const video = el('video', { class: 'imp-video', muted: true, playsinline: true, 'aria-label': 'Imagem da câmara' });
    video.hidden = true;
    const qrHint = el('p', { class: 'imp-hint', 'aria-live': 'polite' }, 'Aponta a câmara para o QR do projeto.');
    const qrBtn = el('button', { type: 'button', class: 'btn imp-qr__btn', id: 'imp-qr-toggle', onClick: () => (scanner ? stopScan() : startScan()) }, 'Ligar câmara');

    function stopScan(): void {
      scanner?.stop();
      scanner = null;
      video.hidden = true;
      qrBtn.textContent = 'Ligar câmara';
    }

    function startScan(): void {
      if (scanner) return;
      video.hidden = false;
      qrBtn.textContent = 'Parar';
      qrHint.textContent = 'Aponta a câmara para o QR do projeto.';
      scanner = scan(
        video,
        (text) => {
          // O detetor continua a ler o mesmo QR várias vezes por segundo: com uma importação a decorrer, avisa.
          if (busy) {
            toast('Importação em curso');
            return;
          }
          scanner = null;
          stopScan();
          void (async () => {
            busy = true;
            sync();
            try {
              if (await importLinkText(text)) done();
            } finally {
              busy = false;
              sync();
            }
          })();
        },
        () => {
          stopScan();
          qrHint.textContent = 'Não foi possível ligar a câmara. Cola o link no separador "Colar link".';
        },
      );
    }

    const qrTab: Tab = {
      id: 'qr',
      label: 'Ler QR',
      panel: el('div', { class: 'imp-qr' }, video, qrHint, qrBtn),
      ready: () => false,
      run: async () => false,
    };

    const tabs: Tab[] = qrOn ? [fileTab, linkTab, qrTab] : [fileTab, linkTab];
    let current: Tab = fileTab;

    const tabBtns = tabs.map((t) =>
      el('button', { type: 'button', role: 'tab', id: `imp-tab-${t.id}`, class: 'seg__btn', 'data-tab': t.id, 'aria-controls': `imp-panel-${t.id}`, onClick: () => select(t) }, t.label),
    );
    const panels = tabs.map((t) => el('div', { id: `imp-panel-${t.id}`, role: 'tabpanel', 'aria-labelledby': `imp-tab-${t.id}`, class: 'imp-panel' }, t.panel));
    const body = el('div', { class: 'form' }, el('div', { class: 'seg', role: 'tablist', 'aria-label': 'Origem do projeto' }, ...tabBtns), ...panels);

    const sheet = openSheet({
      title: 'Importar projeto',
      body,
      actions: [
        { label: 'Cancelar', id: 'imp-cancel', onClick: () => done() },
        { label: 'Importar', id: 'imp-go', primary: true, onClick: () => void go() },
      ],
      onClose: () => {
        stopScan();
        resolve();
      },
    });
    const goBtn = sheet.buttons[1];

    function sync(): void {
      if (goBtn) goBtn.disabled = busy || !current.ready();
    }

    function select(t: Tab): void {
      if (t !== qrTab) stopScan();
      current = t;
      tabs.forEach((x, i) => {
        const on = x === t;
        tabBtns[i]?.setAttribute('aria-selected', String(on));
        tabBtns[i]?.classList.toggle('seg__btn--on', on);
        tabBtns[i]?.setAttribute('tabindex', on ? '0' : '-1');
        if (panels[i]) panels[i].hidden = !on;
      });
      sync();
    }

    function done(): void {
      stopScan();
      sheet.close();
      resolve();
    }

    async function go(): Promise<void> {
      if (busy || !current.ready()) return;
      busy = true;
      sync();
      try {
        if (await current.run()) done();
      } finally {
        busy = false;
        sync();
      }
    }

    file.addEventListener('change', () => {
      const f = file.files?.[0];
      fileName.textContent = f ? f.name : 'Escolhe o ficheiro .ledcalc que recebeste.';
      sync();
    });
    link.addEventListener('input', sync);
    // Separadores: setas esquerda/direita mudam de separador (padrão ARIA tabs).
    body.firstElementChild?.addEventListener('keydown', (e) => {
      const k = (e as KeyboardEvent).key;
      if (k !== 'ArrowLeft' && k !== 'ArrowRight') return;
      e.preventDefault();
      const i = (tabs.indexOf(current) + (k === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
      const t = tabs[i];
      if (!t) return;
      select(t);
      tabBtns[i]?.focus();
    });
    select(fileTab);
  });
}
