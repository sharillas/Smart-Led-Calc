import { compute } from '../core/compute';
import { pickingItems } from '../core/picking';
import type { Catalog, PickingItem } from '../core/types';
import { getCatalog } from '../data/catalog';
import { projectInput } from './project-input';
import { pickingRows, projectProgress, type ItemStatus, type PickingEntry, type Project } from './projects';

function withItems(p: Project, items: Record<string, PickingEntry>): Project {
  return { ...p, picking: { ...p.picking, items } };
}

function sameItems(a: Record<string, PickingEntry>, b: Record<string, PickingEntry>): boolean {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => {
    const x = a[k];
    const y = b[k];
    return !!y && !!x && x.status === y.status && x.missing === y.missing && x.changed === y.changed;
  });
}
export function uncheckProject(p: Project): Project {
  return { ...p, picking: { ...p.picking, checkedBy: null, checkedAt: null } };
}

/** Qualquer alteração de item num projeto Pronto retira o estado Pronto. */
function touched(before: Project, after: Project): Project {
  return before.picking.checkedBy ? uncheckProject(after) : after;
}

export function setItemStatus(p: Project, key: string, status: ItemStatus): Project {
  // `falta` sem quantidade definida conta pelo menos 1; um `missing` ja definido (setMissing) mantem-se.
  const prev = p.picking.items[key]?.missing;
  const entry: PickingEntry = status === 'falta' ? { status, missing: prev !== undefined && prev > 0 ? prev : 1 } : { status };
  return touched(p, withItems(p, { ...p.picking.items, [key]: entry }));
}

/** `n` clampado a 0..qty; `n > 0` ⇒ `falta`, `n === 0` ⇒ `todo`. */
export function setMissing(p: Project, key: string, n: number, qty: number): Project {
  const m = Math.min(Math.max(0, Number.isFinite(n) ? Math.floor(n) : 0), Math.max(0, qty));
  const entry: PickingEntry = m > 0 ? { status: 'falta', missing: m } : { status: 'todo' };
  return touched(p, withItems(p, { ...p.picking.items, [key]: entry }));
}

/**
 * Revalida o picking depois de a lista mudar (formulário, reimportação).
 * Mesma qty mantém o estado; qty diferente: `done` → `todo` + `changed`, `falta` fica com missing ≤ nova qty.
 * Um projeto Pronto só mantém `checkedBy` se o picking ficar exatamente igual e todas as linhas `done`.
 */
export function revalidatePicking(p: Project, prevItems: PickingItem[], nextItems: PickingItem[]): Project {
  const prev = new Map(pickingRows(prevItems).map((i) => [i.key, i.qty]));
  const next = pickingRows(nextItems);
  const items: Record<string, PickingEntry> = {};

  for (const n of next) {
    const cur = p.picking.items[n.key];
    if (!cur) {
      items[n.key] = { status: 'todo' };
      continue;
    }
    const prevQty = prev.get(n.key);
    const qtyChanged = prevQty !== undefined && prevQty !== n.qty;
    if (cur.status === 'done') {
      items[n.key] = qtyChanged ? { status: 'todo', changed: true } : { ...cur };
    } else if (cur.status === 'falta') {
      const missing = Math.min(cur.missing ?? 0, n.qty);
      items[n.key] = missing > 0 ? { ...cur, status: 'falta', missing } : { status: 'todo' };
    } else {
      items[n.key] = { ...cur };
    }
  }
  const out = withItems(p, items);
  if (!p.picking.checkedBy) return out;
  const unchanged = sameItems(items, p.picking.items);
  const allDone = Object.values(items).every((e) => e.status === 'done');
  return unchanged && allDone && next.length > 0 ? out : uncheckProject(out);
}

/**
 * Projeto do Draw guardado pela 2.1.0 (sem `routing`): os circuitos de agora podem ser menos do que quando o picking
 * foi marcado (sentido de cada coluna). Compara as quantidades pela regra antiga com as atuais e revalida o picking
 * (`done` com qty diferente → por separar + `changed`; Pronto perde o conferido). Devolve o projeto com `routing: 4`,
 * ou `null` quando não há nada a fazer (já marcado, ou sem desenho e sem redundância "Portas"). Com `layout.manual` (ou
 * `routing: 2`) compara pela semântica 2.1.1 (`legacyRouting: 2`: ecrã sem circuitos manuais = por ligar); a 2.1.2
 * devolve esses ecrãs à serpentina. Com `routing: 3` (2.1.2) ou sem desenho compara com `legacyRouting: 3` (backup sempre
 * em unidade própria): a regra da 2.2 muda a contagem de controladoras com "Portas".
 */
export function upgradeRouting(p: Project, c: Catalog = getCatalog()): Project | null {
  if (p.routing === 4) return null;
  const input = projectInput(p);
  const ports = input.redundancy === 'ports';
  // 2.2 (`routing: 4`): a redundância "Portas" passou a usar as portas livres da mesma unidade, o que muda a contagem de
  // controladoras (e traz o splitter). Projetos sem desenho (Calculator/Setup) só são afetados com "Portas".
  if (!p.layout && (!ports || p.screens.length === 0)) return null;
  // Projeto da 2.1.2 (`routing: 3`) sem "Portas": nada mudou, só ganha a marca.
  if (p.layout && p.routing === 3 && !ports) return { ...p, routing: 4 };
  const legacy = !p.layout || p.routing === 3 ? 3 : p.layout.manual || p.routing === 2 ? 2 : 1;
  // O splitter não existia antes da 2.2: a lista antiga nunca o teve.
  const prev = pickingItems(compute({ ...input, legacyRouting: legacy }, c), c).filter((i) => i.key !== 'ctrl:splitter');
  const next = pickingItems(compute(input, c), c);
  const a = pickingRows(prev);
  const b = pickingRows(next);
  const same = a.length === b.length && a.every((x, i) => x.key === b[i]?.key && x.qty === b[i]?.qty);
  return { ...(same ? p : revalidatePicking(p, prev, next)), routing: 4 };
}

/** Marca o projeto como conferido; só se há linhas, todas `done` (sem avisos) e zero `falta`. */
export function checkProject(p: Project, name: string, items: PickingItem[]): Project {
  const { done, total, faltas } = projectProgress(p, items);
  if (total === 0 || faltas > 0 || done !== total) throw new Error('Projeto incompleto');
  return { ...p, picking: { ...p.picking, checkedBy: name, checkedAt: new Date().toISOString() } };
}
