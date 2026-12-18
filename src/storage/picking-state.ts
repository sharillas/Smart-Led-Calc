import type { PickingItem } from '../core/types';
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

/** Marca o projeto como conferido; só se há linhas, todas `done` (sem avisos) e zero `falta`. */
export function checkProject(p: Project, name: string, items: PickingItem[]): Project {
  const { done, total, faltas } = projectProgress(p, items);
  if (total === 0 || faltas > 0 || done !== total) throw new Error('Projeto incompleto');
  return { ...p, picking: { ...p.picking, checkedBy: name, checkedAt: new Date().toISOString() } };
}
