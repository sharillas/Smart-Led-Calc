import { getCatalog } from '../../data/catalog';
import { revalidatePicking } from '../../storage/picking-state';
import { saveProject, type Project } from '../../storage/projects';
import { decodeShareLink, fromLedcalc, upsertImported } from '../../storage/share';
import { el } from '../shared/dom';
import { openSheet } from '../shared/sheet';
import { toast } from '../shared/toast';
import { projectItems } from './cards';

const UNSUPPORTED = 'Versão de projeto não suportada';

/** Grava o projeto importado, avisa e abre-o. */
async function finish(incoming: Project): Promise<void> {
  const { project, action } = await upsertImported(incoming);
  let saved = project;
  // Um projeto novo vindo de .ledcalc traz o picking tal como estava: tira chaves que já não existem e prende `missing`.
  if (action === 'created' && Object.keys(project.picking.items).length > 0) {
    const { items } = projectItems(project, getCatalog());
    saved = await saveProject(revalidatePicking(project, items, items));
  }
  toast(action === 'created' ? 'Projeto importado' : 'Projeto atualizado');
  window.location.hash = '#setup/' + saved.id;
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

/**
 * Folha "Importar projeto": separadores Ficheiro e Colar link.
 * Task 7 acrescenta "Ler QR" (só com `BarcodeDetector`) como mais um `Tab` nesta lista.
 */
export function openImport(): Promise<void> {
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

    const tabs: Tab[] = [fileTab, linkTab];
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
      onClose: () => resolve(),
    });
    const goBtn = sheet.buttons[1];

    function sync(): void {
      if (goBtn) goBtn.disabled = busy || !current.ready();
    }

    function select(t: Tab): void {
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
