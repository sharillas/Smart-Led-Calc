import { getCatalog } from '../../data/catalog';
import { getProject, type Project } from '../../storage/projects';
import { decodeShareLink, upsertImported } from '../../storage/share';
import { el } from '../shared/dom';
import { fmt, plural } from '../shared/format';
import { openSheet } from '../shared/sheet';
import { toast } from '../shared/toast';
import { fmtDate } from './cards';

const m = (n: number): string => (Number.isInteger(n) ? String(n) : fmt(n, 1));

function row(label: string, value: string): HTMLElement[] {
  return [el('dt', { class: 'ol-sum__k' }, label), el('dd', { class: 'ol-sum__v' }, value)];
}

function summary(p: Project): HTMLElement {
  const brand = getCatalog().brands.find((b) => b.id === p.brandId)?.name ?? '';
  const screens = p.screens.length ? `${plural(p.screens.length, 'ecrã', 'ecrãs')} · ${p.screens.map((s) => `${m(s.wM)} × ${m(s.hM)} m`).join(', ')}` : 'Sem ecrãs';
  return el(
    'dl',
    { class: 'ol-sum' },
    ...row('Projeto', p.name || 'Sem nome'),
    ...(p.client ? row('Cliente', p.client) : []),
    ...(p.eventDate ? row('Data', fmtDate(p.eventDate)) : []),
    ...row('Ecrãs', screens),
    ...row('Marca', brand),
    ...row('Montagem', p.mount === 'suspenso' ? 'Suspenso' : 'Chão'),
  );
}

/**
 * Abrir um link `#p=…` recebido: folha "Guardar nos meus projetos" → `upsertImported` → `#setup/<id>`.
 * Cancelar (ou Esc) volta a `#setup`; um link inválido avisa e volta a `#setup`. Resolve quando a folha fecha.
 */
export async function openReceivedLink(hash: string): Promise<void> {
  let incoming: Project;
  try {
    incoming = await decodeShareLink(hash);
  } catch (e) {
    toast(e instanceof Error && e.message === 'Versão de projeto não suportada' ? e.message : 'Link inválido');
    window.location.hash = '#setup';
    return;
  }
  const existing = await getProject(incoming.id).catch(() => undefined);
  const intro = existing
    ? `Atualizar o projeto ${existing.name || 'sem nome'} (mantém o que já está separado)`
    : 'Recebeste este projeto por link. Guarda-o para preparar a lista neste dispositivo.';

  return new Promise((resolve) => {
    let busy = false;
    const leave = (): void => {
      window.location.hash = '#setup';
      resolve();
    };
    const sheet = openSheet({
      title: 'Guardar nos meus projetos',
      body: el('div', { class: 'ol' }, el('p', { class: `ol-intro${existing ? ' ol-intro--upd' : ''}` }, intro), summary(incoming)),
      actions: [
        {
          label: 'Cancelar',
          id: 'ol-cancel',
          onClick: () => {
            sheet.close();
            leave();
          },
        },
        { label: existing ? 'Atualizar' : 'Guardar', id: 'ol-go', primary: true, onClick: () => void save() },
      ],
      onClose: leave,
    });

    async function save(): Promise<void> {
      if (busy) return;
      busy = true;
      sheet.buttons.forEach((b) => (b.disabled = true));
      try {
        const { project, action } = await upsertImported(incoming);
        sheet.close();
        toast(action === 'created' ? 'Projeto guardado' : 'Projeto atualizado');
        window.location.hash = '#setup/' + project.id;
        resolve();
      } catch {
        sheet.close();
        toast('Não foi possível guardar o projeto');
        leave();
      }
    }
  });
}
