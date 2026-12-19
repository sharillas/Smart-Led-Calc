import { normalizeLayout } from '../../core/layout';
import { LAYOUT_COLS, LAYOUT_ROWS } from '../../core/types';
import type { Catalog, Layout } from '../../core/types';
import { brandById } from '../../data/catalog';
import type { Project } from '../../storage/projects';
import { el } from '../shared/dom';
import { fmtInt, plural } from '../shared/format';
import { watchBreakpoint } from '../shared/breakpoint';
import { isCoarsePointer } from '../shared/platform';
import { openSheet } from '../shared/sheet';
import { toast } from '../shared/toast';
import { mountDrawPanel } from './panel';
import { createDrawStore, type DrawState, type DrawStore, type DrawView } from './store';
import { createTable } from './table';
import { createToolbar } from './toolbar';

const LEGEND: Record<DrawView, string> = {
  plano: 'branco = tile em stock · vermelho = acima do stock',
  sinal: 'cor + número = circuito de sinal · coluna a coluna, serpentina',
  power: 'L1 âmbar · L2 azul · L3 verde · CE1+2 = L1, CE3+4 = L2, CE5+6 = L3',
};

/** Dica única (só em toque), na 1.ª escolha de Pintar/Apagar/Ligar. */
const HINT_KEY = 'slc.draw.hint';
const HINT_TEXT = 'Um dedo pinta · dois dedos deslizam e fazem zoom';
/** Mesma largura que o CSS do Draw usa para "ecrã estreito". */
const NARROW_QUERY = '(max-width: 899.98px)';
/** Fator dos botões − e + (a roda do rato usa 1,1). */
const ZOOM_STEP = 1.5;

const LEGEND_MANUAL = 'cor + número = circuito de sinal · anel = onde entra o cabo · cinzento = por ligar';

/** Mesma mesa (células, N por porta, pack) e mesma marca: abrir o projeto não perde nada. */
function sameTable(a: DrawState, l: Layout, brandId: string): boolean {
  const x = a.layout;
  return (
    x.maxPort === l.maxPort &&
    x.pack === l.pack &&
    a.brandId === brandId &&
    x.cells.length === l.cells.length &&
    x.cells.every((c, i) => c === l.cells[i]) &&
    JSON.stringify(x.manual ?? null) === JSON.stringify(l.manual ?? null)
  );
}

/**
 * Draw: mesa 24 × 12 onde se pintam tiles + painel lateral (totais, pixel map, ecrãs detetados).
 * `projectId` (`#draw/<id>`): carrega a mesa de um projeto feito no Draw e passa a "a editar"; o botão
 * principal atualiza esse projeto em vez de criar outro.
 */
export function mountDraw(root: HTMLElement, deps: { catalog: Catalog; store?: DrawStore; projectId?: string | null; coarse?: boolean }): { destroy(): void } {
  const { catalog } = deps;
  // Ponteiro grosso (dedo): abre em Mover, com alvos de 44 px e a dica de gestos.
  const coarse = deps.coarse ?? isCoarsePointer();
  const store = deps.store ?? createDrawStore({}, undefined, catalog, { coarse });
  let alive = true;
  // Projeto em edição: `store.get().editing` (fica no rascunho; `null` = mesa livre).
  let sending = false;
  /** A abrir o projeto de `#draw/<id>`: o botão principal espera (não cria um projeto novo por engano). */
  let loading = Boolean(deps.projectId);

  // ---- Cabeçalho da página: nome, Limpar mesa, Enviar para o Setup
  const name = el('input', {
    id: 'dw-name',
    class: 'inp dw-head__inp',
    type: 'text',
    autocomplete: 'off',
    placeholder: 'ex.: IAPMEI Batalha 2026',
    onInput: () => store.setName(name.value),
  });
  name.value = store.get().name;
  const clearBtn = el('button', { type: 'button', id: 'dw-clear', class: 'btn dw-head__btn', onClick: () => askClear() }, 'Limpar mesa');
  const send = el('button', { type: 'button', id: 'dw-send', class: 'btn btn-primary dw-head__btn', onClick: () => void onSend() }, 'Enviar para o Setup');
  const editTag = el('p', { id: 'dw-editing', class: 'dw-head__edit', 'aria-live': 'polite' });
  editTag.hidden = true;
  const head = el(
    'div',
    { class: 'dw-head' },
    editTag,
    el('label', { for: 'dw-name', class: 'dw-head__lbl' }, 'Projeto'),
    name,
    clearBtn,
    send,
  );

  // Ecrã estreito (< 900 px): marca, tiles por porta e vista saem da barra para um `<details>` depois da mesa.
  const narrowMq = typeof window.matchMedia === 'function' ? window.matchMedia(NARROW_QUERY) : null;
  const makeToolbar = (compact: boolean) =>
    createToolbar(store, catalog, { onResetManual: () => askResetManual(), onTool: (t) => hintOnce(t), compact });
  let toolbar = makeToolbar(Boolean(narrowMq?.matches));
  const table = createTable(store, {
    coarse,
    // Ligar: avisa quando o circuito recomeça por causa do limite por porta ou de um salto.
    onLink: (res, reason) => {
      if (res !== 'started' || !reason) return;
      toast(reason === 'cap' ? `Limite de ${store.get().layout.maxPort} tiles por porta — novo circuito` : 'Tile não adjacente — novo circuito');
    },
  });
  const legend = el('div', { class: 'dw-legend' });
  const zoomBtn = (id: string, aria: string, text: string, onClick: () => void) =>
    el('button', { type: 'button', id, class: 'btn dw-zoom__btn', 'aria-label': aria, title: aria, onClick }, text);
  const undoBtn = zoomBtn('dw-undo', 'Anular o último traço', 'Anular', () => {
    store.undo();
  });
  undoBtn.disabled = true;
  const zoomBar = el(
    'div',
    { class: 'dw-zoom', role: 'group', 'aria-label': 'Zoom e anular' },
    zoomBtn('dw-zoom-out', 'Reduzir', '−', () => table.zoom(1 / ZOOM_STEP)),
    zoomBtn('dw-fit', 'Ajustar à mesa', 'Ajustar', () => table.fit(true)),
    zoomBtn('dw-zoom-in', 'Ampliar', '+', () => table.zoom(ZOOM_STEP)),
    undoBtn,
  );
  const hint = el('p', { class: 'dw-hint', 'aria-live': 'polite' });

  const board = el(
    'section',
    { class: 'dw-board', 'aria-labelledby': 'dw-board-title' },
    el('div', { class: 'dw-board__top' }, el('h2', { id: 'dw-board-title', class: 'dw-board__title' }, `Mesa · ${LAYOUT_COLS} × ${LAYOUT_ROWS} m`), legend, zoomBar),
    table.node,
    hint,
  );
  const panel = el('aside', { class: 'dw-panel', 'aria-label': 'Resumo' });

  const page = el('div', { class: 'dw' });
  const main = el('div', { class: 'dw-main' });
  /** Ordem: cabeçalho, barra, [mesa, (details), painel]. */
  function place(): void {
    page.replaceChildren(head, toolbar.node, main);
    main.replaceChildren(board, ...(toolbar.more ? [toolbar.more] : []), panel);
  }
  place();
  root.replaceChildren(page);
  const side = mountDrawPanel(panel, store, catalog);

  /** Em toque, a 1.ª vez que se escolhe uma ferramenta de desenho explica os gestos (uma vez, `localStorage`). */
  function hintOnce(tool: DrawState['tool']): void {
    if (!coarse || tool === 'move') return;
    try {
      if (localStorage.getItem(HINT_KEY)) return;
      localStorage.setItem(HINT_KEY, '1');
    } catch {
      // Sem armazenamento: a dica pode repetir-se, nada de grave.
    }
    toast(HINT_TEXT, 4000);
  }

  function askClear(): void {
    const n = store.get().layout.cells.length;
    if (n === 0) return;
    const sheet = openSheet({
      title: 'Limpar a mesa?',
      body: el('p', { class: 'sheet__text' }, n === 1 ? 'O tile pintado é apagado.' : `Os ${fmtInt(n)} tiles pintados são apagados.`),
      actions: [
        { label: 'Cancelar', id: 'dw-clear-cancel', onClick: () => sheet.close() },
        {
          label: 'Limpar',
          id: 'dw-clear-go',
          danger: true,
          onClick: () => {
            sheet.close();
            store.clear();
          },
        },
      ],
    });
  }

  function askResetManual(): void {
    if (!store.get().layout.manual) return;
    const sheet = openSheet({
      title: 'Repor as ligações automáticas?',
      body: el('p', { class: 'sheet__text' }, 'O desenho manual dos circuitos perde-se.'),
      actions: [
        { label: 'Cancelar', id: 'dw-reset-cancel', onClick: () => sheet.close() },
        {
          label: 'Repor',
          id: 'dw-reset-go',
          danger: true,
          onClick: () => {
            sheet.close();
            store.resetManual();
            toast('Ligações automáticas repostas');
          },
        },
      ],
    });
  }

  // A mesa só depende do resultado (mesa + marca), da vista e do stock: escrever o nome ou trocar de ferramenta não a refaz.
  let drawn: { r: unknown; view: DrawView; stock: number } | null = null;

  function render(s: DrawState): void {
    const r = store.result();
    const brand = brandById(catalog, s.brandId);
    toolbar.update(s);
    table.setTool(s.tool);
    if (!drawn || drawn.r !== r || drawn.view !== s.view || drawn.stock !== brand.stock) {
      table.render(s, r, brand.stock);
      drawn = { r, view: s.view, stock: brand.stock };
    }
    legend.textContent = s.layout.manual && s.view === 'sinal' ? LEGEND_MANUAL : LEGEND[s.view];
    const tt = r.tt;
    if (tt === 0) hint.textContent = `Mesa vazia — escolhe Pintar e ${coarse ? 'toca' : 'clica'} nos quadrados.`;
    else {
      const base = `${plural(r.screens.length, 'ecrã', 'ecrãs')} · ${plural(r.circuits.length, 'circuito', 'circuitos')} · ${fmtInt(r.controller.unitsNeeded)}× ${r.controller.ctrl.name} · cada ecrã é um conjunto de tiles ligados entre si`;
      // Com ligações manuais: aviso do que falta ligar (continua a poder enviar para o Setup).
      hint.replaceChildren(
        base + (r.manualScreens.length ? ` · ligações manuais em ${r.manualScreens.map((i) => `E${i + 1}`).join(', ')}` : ''),
        ...(r.unlinked > 0 ? [el('span', { class: 'is-warn' }, ` · ${plural(r.unlinked, 'tile', 'tiles')} por ligar`)] : []),
      );
    }
    const editing = s.editing;
    send.disabled = tt === 0 || loading;
    send.textContent = editing ? 'Atualizar no Setup' : 'Enviar para o Setup';
    editTag.hidden = !editing;
    editTag.textContent = editing ? `Projeto ${editing.name || 'Sem nome'} · a editar` : '';
    clearBtn.disabled = tt === 0;
    undoBtn.disabled = !store.canUndo();
    if (document.activeElement !== name && name.value !== s.name) name.value = s.name;
  }

  /** "Enviar para o Setup" (cria) ou "Atualizar no Setup" (projeto em edição). Guarda contra duplo toque. */
  async function onSend(): Promise<void> {
    if (sending || loading || store.result().tt === 0) return;
    sending = true;
    try {
      const [{ getProject, saveProject }, { openSendToSetup }] = await Promise.all([import('../../storage/projects'), import('./send-sheet')]);
      // Estado atual do projeto (o picking pode ter mudado no Setup desde que a mesa foi aberta).
      let existing: Project | null = null;
      const editing = store.get().editing;
      if (editing) {
        existing = (await getProject(editing.id)) ?? null;
        if (!existing) {
          toast('Este projeto já não existe; vai ser criado um novo');
          store.setEditing(null);
        }
      }
      if (!alive) return;
      const out = await openSendToSetup(store.get(), existing);
      if (!out) return;
      const saved = await saveProject(out);
      toast(existing ? 'Projeto atualizado' : 'Projeto criado');
      // Criar limpa o rascunho; atualizar mantém a mesa e o projeto em edição (com o nome que ficou gravado).
      if (existing) {
        store.setEditing({ id: saved.id, name: saved.name });
        store.flush();
      } else {
        store.discardDraft();
        table.fit();
      }
      window.location.hash = '#setup/' + saved.id;
    } catch {
      toast('Não foi possível guardar o projeto');
    } finally {
      sending = false;
    }
  }

  /** Pergunta antes de trocar um rascunho com tiles por outra mesa. */
  function askReplace(n: number): Promise<boolean> {
    return new Promise((resolve) => {
      const sheet = openSheet({
        title: 'Substituir a mesa atual?',
        body: el(
          'p',
          { class: 'sheet__text' },
          n === 1 ? 'A mesa tem 1 tile pintado que não foi enviado.' : `A mesa tem ${fmtInt(n)} tiles pintados que não foram enviados.`,
        ),
        actions: [
          {
            label: 'Cancelar',
            id: 'dw-replace-cancel',
            onClick: () => {
              sheet.close();
              resolve(false);
            },
          },
          {
            label: 'Substituir',
            id: 'dw-replace-go',
            danger: true,
            onClick: () => {
              sheet.close();
              resolve(true);
            },
          },
        ],
        onClose: () => resolve(false),
      });
    });
  }

  /** `#draw/<id>`: só projetos feitos no Draw; os outros voltam para `#draw` com um aviso. */
  async function loadProject(id: string): Promise<void> {
    try {
      await openProject(id);
    } catch (err) {
      console.error(err);
      if (alive) toast('Não foi possível abrir o projeto');
    } finally {
      loading = false;
      if (alive) render(store.get());
    }
  }

  /**
   * Projeto em edição vindo do rascunho: confirma-o uma vez ao abrir. Apagado no Setup → a mesa fica,
   * sem o contexto de edição; nome mudado → mostra o nome atual.
   */
  async function refreshEditing(): Promise<void> {
    const e = store.get().editing;
    if (!e) return;
    let p: Project | undefined;
    try {
      const { getProject } = await import('../../storage/projects');
      p = await getProject(e.id);
    } catch {
      // Sem acesso à base de dados: fica o que está (Enviar volta a confirmar).
      return;
    }
    const cur = store.get().editing;
    if (!alive || !cur || cur.id !== e.id) return;
    if (!p) {
      store.setEditing(null);
      store.flush();
      toast('O projeto deixou de existir');
    } else if (p.name !== cur.name) {
      store.setEditing({ id: p.id, name: p.name });
      store.flush();
    }
  }

  async function openProject(id: string): Promise<void> {
    let p: Project | undefined;
    let layout: Layout | null = null;
    try {
      const { getProject } = await import('../../storage/projects');
      p = await getProject(id);
    } catch (err) {
      // Base de dados indisponível: não é "projeto não encontrado".
      console.error(err);
      if (!alive) return;
      toast('Não foi possível abrir o projeto');
      window.location.hash = '#draw';
      return;
    }
    if (!alive) return;
    if (!p) {
      toast('Projeto não encontrado');
      window.location.hash = '#draw';
      return;
    }
    if (p.layout) {
      try {
        layout = normalizeLayout(p.layout);
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
        // Feito no Draw, mas com a mesa danificada: mensagem própria (não "não foi feito no Draw").
        toast('O projeto tem um desenho inválido');
        window.location.hash = '#draw';
        return;
      }
    }
    if (!layout) {
      toast('Este projeto não foi feito no Draw');
      window.location.hash = '#draw';
      return;
    }
    const cur = store.get();
    // Pergunta se a mesa tem tiles e é outra (ou é de outro projeto em edição no rascunho).
    const other = !sameTable(cur, layout, p.brandId) || (cur.editing !== null && cur.editing.id !== p.id);
    if (cur.layout.cells.length > 0 && other) {
      const ok = await askReplace(cur.layout.cells.length);
      if (!alive) return;
      if (!ok) {
        // Cancelar: fica a mesa que estava, com o contexto de edição do rascunho (se havia).
        window.location.hash = '#draw';
        return;
      }
    }
    store.set({ layout, brandId: p.brandId, name: p.name, editing: { id: p.id, name: p.name } });
    store.flush();
    render(store.get());
    table.fit();
  }

  render(store.get());
  // Já está no DOM (medida real): enquadra o rascunho; depois o ResizeObserver da mesa mantém o enquadramento.
  table.fit(false);
  const unsub = store.subscribe(render);
  // Ao cruzar os 900 px a barra refaz-se (as folhas abertas adiam a troca, como no resto da app).
  const stopMq = narrowMq
    ? watchBreakpoint(narrowMq, () => {
        toolbar = makeToolbar(narrowMq.matches);
        place();
        render(store.get());
      })
    : () => {};
  // Com `#draw/<id>` o projeto aberto passa a ser o editado; se o utilizador cancelar, confirma-se o do rascunho.
  if (deps.projectId) void loadProject(deps.projectId).then(refreshEditing);
  else void refreshEditing();
  // Recarregar/fechar logo a seguir a pintar não perde o último traço (a gravação é adiada 150 ms).
  const onHide = (): void => store.flush();
  window.addEventListener('pagehide', onHide);

  return {
    destroy(): void {
      alive = false;
      unsub();
      stopMq();
      table.destroy();
      side.destroy();
      window.removeEventListener('pagehide', onHide);
      store.flush();
    },
  };
}
