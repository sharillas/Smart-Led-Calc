import type { Brand, Catalog, Controller } from '../core/types';
import raw from './catalog.json';

// JSON infere `number[]` para os pares de ratio; o cast é seguro porque o schema (testado) exige 2 números.
const catalog: Catalog = raw as unknown as Catalog;

export function getCatalog(): Catalog {
  return catalog;
}

export function brandById(c: Catalog, id: string): Brand {
  const b = c.brands.find((x) => x.id === id);
  if (!b) throw new Error('marca desconhecida: ' + id);
  return b;
}

export function controllerById(c: Catalog, id: string): Controller {
  const x = c.controllers.find((k) => k.id === id);
  if (!x) throw new Error('controladora desconhecida: ' + id);
  return x;
}

export function defaultController(c: Catalog): Controller {
  const d = c.controllers.find((k) => k.default) ?? c.controllers[0];
  if (!d) throw new Error('catálogo sem controladoras');
  return d;
}
