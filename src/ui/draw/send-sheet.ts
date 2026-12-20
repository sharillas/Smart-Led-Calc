import { detectScreens, layoutToScreens } from '../../core/layout';
import type { Layout, Mount, PickingItem, Redundancy } from '../../core/types';
import { defaultController, getCatalog } from '../../data/catalog';
import { revalidatePicking, upgradeRouting } from '../../storage/picking-state';
import { projectItems } from '../../storage/project-input';
import { newProject, schemaFor, type Project } from '../../storage/projects';
import { cls, el } from '../shared/dom';
import { fmtInt, plural } from '../shared/format';
import { openSheet } from '../shared/sheet';
import { toast } from '../shared/toast';
import { MOUNTS, errorText, field, group, segmented, textInput } from '../setup/form';
import type { DrawState } from './store';

/** Lista de picking de um projeto já gravado; um registo danificado conta como lista vazia (tudo volta a "por separar"). */
function itemsOf(p: Project): PickingItem[] {
  try {
    return projectItems(p);
  } catch {
    return [];
  }
}

/**
 * Folha "Enviar para o Setup" do Draw. Sem `existing` cria um projeto novo com a mesa; com `existing`
 * atualiza esse projeto (mesmo id) e revalida o picking: quantidades iguais mantêm o ✓, as que mudam
 * voltam a "por separar" (`changed`). `layout` e `screens` (derivados) vão sempre juntos.
 * Devolve o projeto por gravar, ou `null` se for cancelada.
 */
export function openSendToSetup(state: DrawState, existing: Project | null): Promise<Project | null> {
  const catalog = getCatalog();
  const layout: Layout = { ...state.layout, cells: [...state.layout.cells] };
  if (state.layout.manual) layout.manual = state.layout.manual.map((c) => [...c]);
  if (state.layout.manualPorts) layout.manualPorts = [...state.layout.manualPorts];
  const screens = detectScreens(layout);
  const brand = catalog.brands.find((b) => b.id === state.brandId);
  let mount: Mount = existing?.mount ?? 'chao';
  // A controladora e a redundância escolhidas na Cablagem do Draw seguem para o projeto (a folha já não as pergunta).
  const controllerId = catalog.controllers.some((k) => k.id === layout.controllerId) ? (layout.controllerId as string) : (existing?.controllerId ?? defaultController(catalog).id);
  const redundancy: Redundancy = layout.redundancy ?? existing?.redundancy ?? 'none';
  layout.controllerId = controllerId;
  layout.redundancy = redundancy;

  return new Promise((resolve) => {
    let done = false;
    const summary = el(
      'p',
      { id: 'sd-summary', class: 'ss-summary' },
      [plural(screens.length, 'ecrã', 'ecrãs'), `${fmtInt(layout.cells.length)} tiles`, brand?.short ?? state.brandId].join(' · '),
    );

    const nameErr = errorText('sd-name-err', 'Indica um nome');
    const name = textInput('sd-name', { required: '', 'aria-required': 'true', 'aria-describedby': nameErr.id, maxlength: '120' });
    name.value = state.name.trim() || existing?.name || '';
    const client = textInput('sd-client', { maxlength: '120' });
    client.value = existing?.client ?? '';
    const date = el('input', { id: 'sd-date', class: 'inp', type: 'date' });
    date.value = existing?.eventDate ?? '';
    const setNameError = (on: boolean): void => {
      nameErr.hidden = !on;
      name.setAttribute('aria-invalid', String(on));
      cls(name, 'inp--err', on);
    };
    name.addEventListener('input', () => {
      if (name.value.trim()) setNameError(false);
    });

    const mountSeg = segmented('mount', MOUNTS, mount, (v) => (mount = v));
    const note = existing
      ? [el('p', { id: 'sd-note', class: 'sd-note' }, "Mantém o que já está separado; os itens cuja quantidade mudar voltam a 'por separar'.")]
      : [];

    function build(): Project {
      const fields = {
        name: name.value.trim(),
        client: client.value.trim(),
        eventDate: date.value,
        mount,
        redundancy,
        controllerId,
        brandId: state.brandId,
        layout,
        screens: layoutToScreens(layout),
      };
      if (!existing) {
        return newProject({
          ...fields,
          controllerId,
          createdBy: 'draw',
          routing: 4,
          source: { kind: 'draw', at: new Date().toISOString() },
        });
      }
      // Projeto da 2.1.0 ainda por abrir no Setup: primeiro o picking é validado pela regra antiga → atual.
      const base = upgradeRouting(existing) ?? existing;
      const updated: Project = { ...base, ...fields, schema: schemaFor(fields), routing: 4 };
      return revalidatePicking(updated, itemsOf(base), itemsOf(updated));
    }

    function submit(): void {
      if (done) return;
      if (!name.value.trim()) {
        setNameError(true);
        name.focus();
        return;
      }
      let out: Project;
      try {
        out = build();
      } catch (err) {
        // A folha fica aberta (Cancelar continua possível); o erro nunca passa em silêncio.
        console.error(err);
        toast('Não foi possível guardar o projeto');
        return;
      }
      done = true;
      sheet.close();
      resolve(out);
    }

    const form = el(
      'form',
      { class: 'form', novalidate: true },
      summary,
      ...note,
      field('sd-name', 'Nome do projeto', name, nameErr),
      el('div', { class: 'form__row' }, field('sd-client', 'Cliente', client), field('sd-date', 'Data do evento', date)),
      group('sd-mount', 'Montagem', mountSeg.node),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submit();
    });

    const sheet = openSheet({
      title: existing ? 'Atualizar no Setup' : 'Enviar para o Setup',
      body: form,
      actions: [
        {
          label: 'Cancelar',
          id: 'sd-cancel',
          onClick: () => {
            if (done) return;
            done = true;
            sheet.close();
            resolve(null);
          },
        },
        { label: existing ? 'Atualizar projeto' : 'Criar projeto', id: 'sd-go', primary: true, onClick: submit },
      ],
      onClose: () => {
        done = true;
        resolve(null);
      },
    });
  });
}
