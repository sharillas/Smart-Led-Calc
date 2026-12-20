import { del, get, getMany, keys, set } from 'idb-keyval';
import type { Layout, Mount, PickingItem, Redundancy, ScreenInput } from '../core/types';
import { defaultController, getCatalog } from '../data/catalog';
import { projectStore } from './db';

export type ItemStatus = 'todo' | 'done' | 'falta';
export type PickingEntry = { status: ItemStatus; missing?: number; changed?: boolean };

/**
 * Versão do formato: `2` quando o projeto tem desenho do Draw (`layout`), `1` nos restantes. Assim a 2.0
 * (que só conhece o 1) recusa um projeto do Draw com "Versão de projeto não suportada" em vez de contar a
 * caixa envolvente, e continua a abrir os projetos retangulares.
 */
export type ProjectSchema = 1 | 2;

export type Project = {
  schema: ProjectSchema;
  id: string;
  name: string;
  client: string;
  eventDate: string;
  createdAt: string;
  updatedAt: string;
  createdBy: 'comercial' | 'armazem' | 'draw' | 'importado';
  brandId: string;
  controllerId: string;
  mount: Mount;
  redundancy: Redundancy;
  gapM: number;
  screens: ScreenInput[];
  layout: Layout | null;
  picking: {
    items: Record<string, PickingEntry>;
    checkedBy: string | null;
    checkedAt: string | null;
  };
  source?: { kind: 'link' | 'file' | 'calculator' | 'manual' | 'draw'; at: string };
  /**
   * Só projetos do Draw: `3` = picking validado com o Ligar híbrido por ecrã (2.1.2); `2` = só com a escolha de sentido
   * por coluna (2.1.1); `4` = 2.2 (redundância "Portas" na metade superior das portas da mesma unidade, controladora do Draw). Ausente = 2.1.0.
   * Ao abrir, o Setup revalida o picking (`upgradeRouting`) e grava `4` (também em projetos sem desenho com "Portas").
   */
  routing?: 2 | 3 | 4;
};

export type ProjectState = 'por-separar' | 'em-curso' | 'pronto';

export async function listProjects(): Promise<Project[]> {
  const ids = await keys(projectStore);
  const all = (await getMany<Project>(ids, projectStore)).filter((p): p is Project => !!p);
  // Mais recente primeiro; com `updatedAt` igual, por `id` (ordem determinista).
  return all.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function getProject(id: string): Promise<Project | undefined> {
  return get<Project>(id, projectStore);
}

/** Schema certo para o projeto: 2 com desenho do Draw, 1 sem. */
export function schemaFor(p: Pick<Project, 'layout'>): ProjectSchema {
  return p.layout ? 2 : 1;
}

/** Grava com `updatedAt` novo (e o `schema` certo para o `layout`) e devolve o projeto gravado. */
export async function saveProject(p: Project): Promise<Project> {
  const saved: Project = { ...p, schema: schemaFor(p), updatedAt: new Date().toISOString() };
  await set(saved.id, saved, projectStore);
  return saved;
}

export function deleteProject(id: string): Promise<void> {
  return del(id, projectStore);
}

export function newProject(partial: Partial<Project> = {}): Project {
  const catalog = getCatalog();
  const now = new Date().toISOString();
  const base: Project = {
    schema: 1,
    id: crypto.randomUUID(),
    name: '',
    client: '',
    eventDate: '',
    createdAt: now,
    updatedAt: now,
    createdBy: 'comercial',
    brandId: catalog.brands[0]?.id ?? '',
    controllerId: defaultController(catalog).id,
    mount: 'chao',
    redundancy: 'ports',
    gapM: 0.5,
    screens: [],
    layout: null,
    picking: { items: {}, checkedBy: null, checkedAt: null },
  };
  // `picking` faz merge (um `picking` parcial nao perde `checkedBy`/`checkedAt`).
  const p = { ...base, ...partial, picking: { ...base.picking, ...partial.picking } };
  return { ...p, schema: schemaFor(p) };
}

/** Itens `warn` são avisos, não linhas de picking: ficam fora de totais e estado. */
export function pickingRows(items: PickingItem[]): PickingItem[] {
  return items.filter((i) => !i.warn);
}

function statusOf(p: Project, key: string): ItemStatus {
  return p.picking.items[key]?.status ?? 'todo';
}

export function projectProgress(p: Project, items: PickingItem[]): { done: number; total: number; faltas: number } {
  const r = pickingRows(items);
  return {
    done: r.filter((i) => statusOf(p, i.key) === 'done').length,
    total: r.length,
    faltas: r.filter((i) => statusOf(p, i.key) === 'falta').length,
  };
}

/** Pronto = `checkedBy` preenchido E tudo separado sem faltas (um `checkedBy` antigo/importado sozinho não chega). */
export function projectState(p: Project, items: PickingItem[]): ProjectState {
  const { done, total, faltas } = projectProgress(p, items);
  if (p.picking.checkedBy && total > 0 && done === total && faltas === 0) return 'pronto';
  return pickingRows(items).some((i) => statusOf(p, i.key) !== 'todo') ? 'em-curso' : 'por-separar';
}
